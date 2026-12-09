import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { VISION_CACHE_FILE } from "./real-listings";
import { BUYERS, monthlyPayment, scoreListing, type ScoredListing } from "./buyers";
import { sql } from "./db";
import { captureListing, type SignalPhoto } from "./listing-snapshot";
import { scheduleReportRefresh } from "./reports";
import { insertEvents, PLANS } from "./seed-signals";

/**
 * Second, much larger pass of synthetic browsing history. It adds about 110 days of
 * sessions per buyer: new homes, return visits, varied searches, gallery dwell,
 * calculator runs, saved homes, and Carly's second viewing request. Every row is
 * keyed `seed-more-v1-*`, so the pass can be rebuilt without touching the first seed.
 */
const MARKER = "buyer_history_v3_8";
const KEY_PREFIX = "seed-more-v1";
const DAY = 86_400_000;
const CARLY_SECOND_APPOINTMENT = "appt-seed-carly-b";

type Listing = ScoredListing & Record<string, unknown>;
type DayRule = "weekday" | "weekend" | "sat" | "sun" | "any";
type Style = {
  sessions: number;
  perSession: [number, number];
  newShare: number;
  revisitCap: number;
  hours: number[];
  days: DayRule;
  photoScale: number;
  calcRuns: number;
  favourites: number;
  queries: string[];
  /** Multiplies the time spent per home. Short for scanners, long for buyers weighing a decision. */
  dwellScale: number;
  /** Below 1 the visits bunch up toward the viewing request, above 1 they fade out. */
  ramp: number;
};

// Each buyer's tempo follows their story, so the measured "Urgency" differs from buyer to buyer.
const STYLES: Record<string, Style> = {
  // Commuter: steady weekday evenings, runs the calculator a lot, looks at a few homes each time.
  ankit: { sessions: 28, perSession: [1, 3], newShare: 0.7, revisitCap: 1, hours: [19, 20, 21, 22], days: "weekday", photoScale: 1, calcRuns: 10, favourites: 6, dwellScale: 1.5, ramp: 1,
    queries: ["Meadowvale Mississauga townhouse", "Vaughan detached near GO", "Major Mackenzie end unit", "Mississauga semi-detached", "Streetsville townhouse", "Vaughan townhouse 3 bed"] },
  // Downsizing: unhurried, rereads the same shortlist, and has been easing off.
  victor: { sessions: 5, perSession: [1, 2], newShare: 0.3, revisitCap: 8, hours: [11, 12, 13, 14], days: "weekday", photoScale: 1, calcRuns: 5, favourites: 4, dwellScale: 2.2, ramp: 2.5,
    queries: ["Burlington condo 2 bed", "Oakville condo main floor", "Burlington condo ground floor", "Oakville condo 1 bed", "Burlington waterfront condo", "condo with accessible shower"] },
  // Luxury: a handful of long Sunday-morning sessions, one or two homes each.
  koel: { sessions: 3, perSession: [1, 2], newShare: 0.8, revisitCap: 1, hours: [10, 11, 12], days: "sun", photoScale: 1.4, calcRuns: 1, favourites: 4, dwellScale: 1.3, ramp: 1,
    queries: ["Oakville detached luxury", "Burlington detached 4 bed", "Oakville detached backyard pool", "Bronte Oakville detached", "Oakville primary suite ensuite", "Burlington lakefront detached"] },
  // Investor: scans constantly, many new homes, quick looks, almost never returns.
  john: { sessions: 70, perSession: [1, 2], newShare: 0.85, revisitCap: 0, hours: [20, 21, 22], days: "weekday", photoScale: 0.6, calcRuns: 12, favourites: 3, dwellScale: 1, ramp: 1,
    queries: ["Brampton duplex investment", "Ajax detached investment", "basement apartment Brampton", "Ajax detached legal basement", "Brampton detached rental income", "Whitby detached basement"] },
  // Condo hunt on a budget: one Saturday-afternoon session a week, returns to the same few condos.
  alex: { sessions: 4, perSession: [1, 2], newShare: 0.35, revisitCap: 6, hours: [13, 14, 15, 16], days: "sat", photoScale: 1, calcRuns: 9, favourites: 5, dwellScale: 2, ramp: 1,
    queries: ["Square One Mississauga condo", "Mississauga 2 bed condo under 500000", "City Centre Mississauga condo", "Mississauga condo balcony", "Mississauga condo parking locker", "Mississauga townhouse 3 bed"] },
  // First-time buyer: long, careful evening sessions, saves a lot, a couple of sessions a week.
  greg: { sessions: 22, perSession: [1, 3], newShare: 0.7, revisitCap: 1, hours: [19, 20, 21, 22], days: "weekday", photoScale: 1.1, calcRuns: 9, favourites: 8, dwellScale: 7, ramp: 2.2,
    queries: ["Toronto condo 2 bed under 600000", "Toronto condo gym pool", "Liberty Village condo", "Downtown Toronto condo 1 bed", "Toronto condo low maintenance fee", "North York condo"] },
  // Urgent: two viewing requests, and her visits and return trips have been climbing toward the booking.
  carly: { sessions: 50, perSession: [1, 3], newShare: 0.3, revisitCap: 6, hours: [18, 19, 20, 21], days: "weekday", photoScale: 1.2, calcRuns: 0, favourites: 5, dwellScale: 4.5, ramp: 0.5,
    queries: ["Northeast Ajax 4 bed detached", "Ajax detached 4 bedroom", "Ajax detached 5 bed", "Northeast Ajax detached backyard", "Ajax family home 4 bed", "Whitby detached 4 bed"] },
  // Family: weekend-morning sessions with the kids' needs in mind, a few homes compared closely.
  samantha: { sessions: 20, perSession: [1, 2], newShare: 0.5, revisitCap: 1, hours: [8, 9, 10, 11], days: "sat", photoScale: 1.2, calcRuns: 2, favourites: 6, dwellScale: 1.6, ramp: 0.9,
    queries: ["Richmond Hill townhouse 3 bed", "Markham detached 3 bed", "Richmond Hill detached 4 bed", "Markham townhouse near schools", "Richmond Hill detached backyard", "Unionville Markham detached"] },
};

const SECTIONS = ["Listing History", "Estimates", "Comparables", "Schools", "Community"];

function makeRandom(seed: string) {
  let a = createHash("sha256").update(seed).digest().readUInt32LE(0);
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number) => low + rand() * (high - low);
  const int = (low: number, high: number) => Math.floor(between(low, high + 1));
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const lognormal = (sigma: number) => Math.exp(gauss() * sigma - (sigma * sigma) / 2);
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)];
  const sample = <T,>(items: T[], weight: (item: T) => number, count: number) => {
    const pool = items.map((item) => ({ item, w: Math.max(0.01, weight(item)) }));
    const out: T[] = [];
    while (out.length < count && pool.length) {
      let r = rand() * pool.reduce((sum, row) => sum + row.w, 0);
      let index = 0;
      for (; index < pool.length - 1; index++) {
        r -= pool[index].w;
        if (r <= 0) break;
      }
      out.push(pool.splice(index, 1)[0].item);
    }
    return out;
  };
  return { rand, between, int, gauss, lognormal, pick, sample };
}

function photoIndex(photo: SignalPhoto) {
  return Number(/\/(\d+)\.jpe?g$/i.exec(photo.url)?.[1] ?? -1);
}

async function describedPhotoIndexes() {
  const file = VISION_CACHE_FILE;
  const parsed = await readFile(file, "utf8").then(JSON.parse).catch(() => null) as
    { version: number; listings: Record<string, { photos?: Record<string, { description?: string }> }> } | null;
  const result = new Map<string, Set<number>>();
  if (parsed?.version !== 1) return result;
  for (const [id, listing] of Object.entries(parsed.listings)) {
    result.set(id, new Set(Object.entries(listing.photos ?? {}).filter(([, photo]) => photo.description?.trim()).map(([index]) => Number(index))));
  }
  return result;
}

const dayAllowed = (date: Date, rule: DayRule) => {
  const day = date.getDay();
  return rule === "any" || (rule === "weekday" ? day >= 1 && day <= 5 : rule === "weekend" ? day === 0 || day === 6 : rule === "sat" ? day === 6 : day === 0);
};

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

export async function seedHistory() {
  if ((await sql("select 1 from app_meta where key = $1", [MARKER])).length) return;
  const listings = await sql<Listing>("select * from listings order by id");
  if (!listings.length) return;
  // Rebuild cleanly: remove what an earlier run of this pass created (saved homes, events, Carly's second request).
  await sql(
    `delete from favourites f using activity_events e
     where e.event_key like '${KEY_PREFIX}-%' and e.user_id = f.user_id and e.listing_id = f.listing_id
       and e.event_type = 'favourite' and e.payload->>'saved' = 'true'`,
  );
  await sql(`delete from activity_events where event_key like '${KEY_PREFIX}-%' or event_key = $1`, [`seed-appt-${CARLY_SECOND_APPOINTMENT}`]);
  await sql("delete from appointments where id = $1", [CARLY_SECOND_APPOINTMENT]);
  const described = await describedPhotoIndexes();
  const captured = new Map<string, Awaited<ReturnType<typeof captureListing>>>();
  const cityNames = [...new Set(listings.map((listing) => String(listing.city)))];
  const refreshTargets: { buyerId: string; appointmentId: string; listingId: string }[] = [];

  for (const buyer of BUYERS) {
    const style = STYLES[buyer.id];
    const plan = PLANS[buyer.id];
    if (!style || !plan) continue;
    const random = makeRandom(`${KEY_PREFIX}:${buyer.id}`);
    const { rand, between, int, lognormal, pick, sample } = random;

    const [primary] = await sql<{ id: string; listing_id: string; created_at: string }>(
      "select id, listing_id, created_at from appointments where id = $1 and user_id = $2",
      [`appt-seed-${buyer.id}`, buyer.id],
    );
    const nowMs = Date.now();
    const anchor = primary ? new Date(primary.created_at).getTime() : nowMs;

    const existingRows = await sql<{ listing_id: string; first: string; visits: number }>(
      `select listing_id, min(created_at) as first, count(*)::int as visits
       from activity_events where user_id = $1 and event_type = 'listing_view' and listing_id is not null
       group by listing_id`,
      [buyer.id],
    );
    const saved = new Set((await sql<{ listing_id: string }>("select listing_id from favourites where user_id = $1", [buyer.id])).map((row) => row.listing_id));

    type Opened = { listing: Listing; firstMs: number; visits: number; mine: number; score: number; photosSeen: Set<string> };
    const opened = new Map<string, Opened>();
    const byId = new Map(listings.map((listing) => [String(listing.id), listing]));
    for (const row of existingRows) {
      const listing = byId.get(row.listing_id);
      if (listing) opened.set(row.listing_id, { listing, firstMs: new Date(row.first).getTime(), visits: row.visits, mine: 0, score: scoreListing(buyer, listing), photosSeen: new Set() });
    }

    // Carly's second viewing: another Northeast Ajax four-bedroom detached home she has not been booked into.
    let secondAppointment: Listing | undefined;
    if (buyer.id === "carly") {
      secondAppointment = listings
        .filter((l) => l.id !== primary?.listing_id && l.city === "Ajax" && l.property_type === "detached" && Number(l.beds) >= 4)
        .sort((a, b) => scoreListing(buyer, b) - scoreListing(buyer, a) || Number(a.list_price) - Number(b.list_price))[0];
    }

    // Queue of homes not yet opened: strong matches first, with enough off-profile browsing to look real.
    const sessionCount = style.sessions;
    const slotsPerSession = (style.perSession[0] + style.perSession[1]) / 2;
    const candidates = listings.filter((listing) => !opened.has(String(listing.id)))
      .map((listing) => ({ listing, rank: scoreListing(buyer, listing) + between(0, 7) }))
      .sort((a, b) => b.rank - a.rank)
      .map((row) => row.listing);
    const newQueue = candidates.slice(0, Math.min(candidates.length, Math.round(sessionCount * slotsPerSession * style.newShare)));
    if (secondAppointment && !opened.has(String(secondAppointment.id))) {
      const without = newQueue.filter((l) => l.id !== secondAppointment!.id);
      newQueue.splice(0, newQueue.length, secondAppointment, ...without);
    }

    const rows: unknown[][] = [];
    let serial = 0;
    const addRow = (type: string, listing: string | null, payload: object, at: number, dwell: number | null = null) => {
      rows.push([buyer.id, listing, type, JSON.stringify({ ...payload, synthetic: true }), dwell, new Date(at).toISOString(), `${KEY_PREFIX}-${buyer.id}-${++serial}`]);
    };

    // Search generation, shaped like real browse events.
    const typeChoices = [...new Set([buyer.search.type, ...buyer.types])];
    let previousFilters: Record<string, string> | undefined;
    const ceilingOptions = [0.8, 0.9, 1, 1.1].map((factor) => String(roundTo(buyer.budgetHigh * factor, buyer.budgetHigh > 1_500_000 ? 100_000 : 50_000)));
    const makeSearch = (at: number) => {
      const query = pick(style.queries);
      const wording = query.toLowerCase();
      const typed = ["detached", "townhouse", "condo"].find((word) => wording.includes(word));
      const type = typed && rand() < 0.9 ? typed : rand() < 0.8 ? buyer.search.type : rand() < 0.5 ? "" : pick(typeChoices);
      let beds = buyer.search.beds;
      const bedsInQuery = /(\d)\s*bed/.exec(wording)?.[1];
      if (bedsInQuery && rand() < 0.9) beds = bedsInQuery;
      else if (beds && rand() < 0.18) beds = String(Math.max(1, Number(beds) + (rand() < 0.5 ? -1 : 1)));
      else if (!beds && rand() < 0.25) beds = String(buyer.minBeds);
      const underInQuery = /under\s+(\d{5,})/.exec(wording)?.[1];
      const maxPrice = underInQuery ?? (buyer.search.maxPrice && rand() < 0.65 ? buyer.search.maxPrice : rand() < 0.3 ? "" : pick(ceilingOptions));
      const minPrice = rand() < 0.35 ? String(roundTo(buyer.budgetLow * between(0.85, 1.05), 50_000)) : "";
      const filters = { status: "active", type, minPrice, maxPrice, beds, baths: "" };
      const mentioned = cityNames.find((city) => query.toLowerCase().includes(city.toLowerCase()));
      const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 4 && !["detached", "townhouse", "bedroom", "condo"].includes(word));
      const matching = listings.filter((listing) => {
        const city = String(listing.city);
        const area = `${listing.neighbourhood ?? ""} ${listing.address ?? ""}`.toLowerCase();
        const place = mentioned ? city === mentioned : words.some((word) => area.includes(word)) || buyer.cities.includes(city);
        const price = Number(listing.list_price);
        return place
          && (!type || listing.property_type === type)
          && (!beds || Number(listing.beds) >= Number(beds))
          && (!maxPrice || price <= Number(maxPrice))
          && (!minPrice || price >= Number(minPrice));
      });
      addRow("search", null, { query, filters, previous_filters: previousFilters, result_count: matching.length }, at);
      previousFilters = filters;
      return matching;
    };

    const exposeIds = (at: number, matching: Listing[], surface: string, include: string[] = []) => {
      const ids = [...new Set([...matching.slice(0, 30).map((listing) => String(listing.id)), ...include])];
      if (ids.length) addRow("listing_exposure", null, { surface, listing_ids: ids }, at);
    };

    const sections = [plan.section, ...SECTIONS.filter((section) => section !== plan.section)];
    let visitCounter = 0;
    const pickedFavouriteWeight = new Map<string, number>();

    // One visit to one home: view, gallery, section reads, dwell. Returns the end time.
    type VisitRecord = { listing: Listing; start: number; end: number; revisit: boolean };
    const visits: VisitRecord[] = [];
    const runVisit = async (listing: Listing, start: number, sessionId: string, source: string, state: Opened, revisit: boolean, extraPhotos = 0) => {
      const id = String(listing.id);
      let ctx = captured.get(id);
      if (!ctx) {
        ctx = await captureListing(listing);
        captured.set(id, ctx);
      }
      const fringe = state.score < 8;
      visitCounter += 1;
      const payload = { snapshot_id: ctx.snapshotId, visit_id: `seedx-${buyer.id}-${id}-${visitCounter}`, session_id: sessionId, entry_source: source };
      addRow("listing_view", id, payload, start);

      const workable = ctx.photos.filter((photo) => !/^(?:floor plan|unknown)$/i.test(photo.area) || rand() < 0.1);
      const knownIndexes = described.get(id) ?? new Set<number>();
      let count = Math.round(plan.photos * style.photoScale * (revisit ? 0.85 : 1) * lognormal(0.5) * (fringe ? 0.5 : 1)) + extraPhotos;
      if (!revisit && rand() < 0.12) count = 0;
      count = Math.max(0, Math.min(11, count));
      const chosen = sample(workable, (photo) => {
        let weight = plan.areas.some((area) => area.toLowerCase() === photo.area.toLowerCase()) ? 5 : 1.2;
        if (knownIndexes.has(photoIndex(photo))) weight *= 2.5;
        if (revisit && state.photosSeen.has(photo.id)) weight *= 2;
        return weight;
      }, count);
      const baseDwell = Math.min(22_000, Math.max(1_500, buyer.dwellMs * 0.14));
      let cursor = start + int(3_000, 9_000);
      let photoTotal = 0;
      const dwellFor = (photo: SignalPhoto) => {
        const preferred = plan.areas.some((area) => area.toLowerCase() === photo.area.toLowerCase());
        return Math.round(Math.min(60_000, Math.max(700, baseDwell * (preferred ? 1.9 : 0.8) * lognormal(0.55))) / 100) * 100;
      };
      const look = (photo: SignalPhoto, ms: number) => {
        addRow("photo_view", String(listing.id), { ...payload, photo_id: photo.id, photo_index: photo.position, surface: "enlarged", action: "open" }, cursor);
        addRow("photo_view", String(listing.id), { ...payload, photo_id: photo.id, photo_index: photo.position, surface: "enlarged", action: "dwell" }, cursor + ms, ms);
        cursor += ms + int(400, 1_500);
        photoTotal += ms;
        state.photosSeen.add(photo.id);
      };
      for (const photo of chosen) look(photo, dwellFor(photo));
      if (chosen.length >= 2 && rand() < 0.15) look(pick(chosen), Math.round(dwellFor(chosen[0]) * 0.5 / 100) * 100 || 700);

      const sectionCount = rand() < 0.35 ? 0 : 1 + (rand() < 0.35 ? 1 : 0) + (revisit && rand() < 0.4 ? 1 : 0);
      const readSections = sample(sections, (section) => (section === plan.section ? 4 : 1), sectionCount);
      for (const section of readSections) {
        addRow("listing_section", id, { ...payload, section }, cursor);
        cursor += int(3_000, 14_000);
      }
      const planned = buyer.dwellMs * style.dwellScale * lognormal(0.6) * (revisit ? between(1.3, 1.9) : 1) * (fringe ? 0.55 : 1);
      const active = Math.round(Math.min(1_500_000, Math.max(planned, cursor - start + int(1_000, 4_000), photoTotal + 3_000)));
      addRow("listing_dwell", id, { ...payload, measurement: "active_visible" }, start + active, active);
      state.mine += 1;
      state.visits += 1;
      visits.push({ listing, start, end: start + active, revisit });
      return start + active;
    };

    // Sessions run oldest to newest, so a home is always opened before anyone revisits it.
    const starts: number[] = [];
    for (let index = 0; index < sessionCount; index++) {
      // The first session always lands at the far end of the window, so the tracked history spans the whole period.
      const position = index === 0 ? 0.01 : Math.pow((index + rand()) / sessionCount, style.ramp);
      const date = new Date(anchor - (2.5 + (1 - position) * 105) * DAY);
      if (rand() < 0.8) for (let tries = 0; tries < 7 && !dayAllowed(date, style.days); tries++) date.setDate(date.getDate() - 1);
      date.setHours(pick(style.hours), int(0, 59), int(0, 59), 0);
      starts.push(Math.min(date.getTime(), anchor - 3 * 3_600_000));
    }
    starts.sort((a, b) => a - b);

    const pickRevisit = (at: number, boost?: string) => {
      const pool = [...opened.values()].filter((state) => state.firstMs < at - 2 * 3_600_000 && state.mine < style.revisitCap);
      return sample(pool, (state) =>
        Math.max(1, state.score + 8) ** 2 * (1 + 0.5 * Math.min(state.visits, 4)) * (boost && String(state.listing.id) === boost ? 6 : 1), 1)[0];
    };

    const runSession = async (index: number, start: number, forced?: { listing: Listing; revisit: boolean }[]) => {
      const sessionId = `seedx-${buyer.id}-s${index + 1}`;
      const draw = rand();
      const mode = forced ? "watched" : draw < 0.5 ? "search" : draw < 0.75 ? "map" : draw < 0.9 ? "watched" : "home";
      let cursor = start;
      if (mode === "search") {
        for (let step = 0, searches = int(1, 3); step < searches; step++) {
          const matching = makeSearch(cursor);
          exposeIds(cursor + 1_500, matching, "list_card");
          cursor += int(15_000, 90_000);
        }
      } else if (mode === "map") {
        for (let step = 0, moves = int(1, 2); step < moves; step++) {
          addRow("map_explore", null, { action: pick(["pin", "cluster"]), listing_count: int(1, 12), zoom: int(11, 15) }, cursor);
          const matching = sample(listings.filter((l) => buyer.cities.includes(String(l.city))), () => 1, int(8, 24));
          exposeIds(cursor + 1_000, matching, "map_pin");
          cursor += int(10_000, 60_000);
        }
      }
      const picks: { listing: Listing; revisit: boolean }[] = forced ?? [];
      if (!forced) {
        for (let slot = 0, total = int(style.perSession[0], style.perSession[1]); slot < total; slot++) {
          const wantNew = newQueue.length > 0 && (rand() < style.newShare || mode === "search");
          if (wantNew && mode !== "watched") {
            const listing = newQueue.shift()!;
            if (!opened.has(String(listing.id))) picks.push({ listing, revisit: false });
          } else {
            const state = pickRevisit(cursor, secondAppointment ? String(secondAppointment.id) : undefined);
            if (state && !picks.some((item) => item.listing.id === state.listing.id)) picks.push({ listing: state.listing, revisit: true });
            else if (newQueue.length) {
              const listing = newQueue.shift()!;
              if (!opened.has(String(listing.id))) picks.push({ listing, revisit: false });
            }
          }
        }
      }
      for (const [position, item] of picks.entries()) {
        const id = String(item.listing.id);
        let state = opened.get(id);
        if (!state) {
          state = { listing: item.listing, firstMs: cursor, visits: 0, mine: 0, score: scoreListing(buyer, item.listing), photosSeen: new Set() };
          opened.set(id, state);
        }
        const source = item.revisit ? (rand() < 0.7 ? "watched" : "search") : position === 0 && mode !== "watched" ? mode : mode === "watched" ? "watched" : rand() < 0.6 ? "search" : "map";
        const isSecond = secondAppointment && id === String(secondAppointment.id);
        cursor = await runVisit(item.listing, cursor, sessionId, source, state, item.revisit, isSecond && item.revisit ? 3 : 0);
        cursor += int(20_000, 150_000);
      }
    };

    for (const [index, start] of starts.entries()) await runSession(index, start);

    if (secondAppointment) {
      // After her first request she keeps studying the next home before booking it.
      const gap = Math.max(nowMs - anchor, 40 * 60_000);
      const target = opened.get(String(secondAppointment.id));
      if (target) {
        await runSession(sessionCount, anchor + gap * 0.3, [{ listing: secondAppointment, revisit: true }]);
        await runSession(sessionCount + 1, anchor + gap * 0.72, [{ listing: secondAppointment, revisit: true }]);
      }
    }

    // Calculator runs: more likely on homes revisited and on closer matches.
    const calcPool = visits.filter((visit) => scoreListing(buyer, visit.listing) >= 8);
    for (const visit of sample(calcPool.length ? calcPool : visits, (item) => (item.revisit ? 3 : 1) * Math.max(1, scoreListing(buyer, item.listing)), style.calcRuns)) {
      const price = Number(visit.listing.list_price);
      const down = Math.max(5, buyer.downPaymentPct + pick([-5, 0, 0, 5, 10]));
      const rate = Math.round((buyer.mortgageRate + pick([-0.3, -0.15, 0, 0, 0.2, 0.4])) * 100) / 100;
      const years = rand() < 0.2 ? 30 : 25;
      addRow("mortgage_calc", String(visit.listing.id), {
        price, down_payment_pct: down, rate, amortization: years, estimated_payment: monthlyPayment(price, down, rate, years),
      }, visit.start + (visit.end - visit.start) * 0.6);
    }

    // Saved homes: ones revisited at least twice, plus one saved-then-removed example.
    const savable = [...opened.values()].filter((state) => state.mine >= 1 && state.visits >= 2 && !saved.has(String(state.listing.id)));
    for (const state of sample(savable, (item) => Math.max(1, item.score + 6) * item.visits, style.favourites)) {
      const id = String(state.listing.id);
      const last = [...visits].reverse().find((visit) => String(visit.listing.id) === id);
      const at = (last?.end ?? anchor - 2 * DAY) + int(2_000, 20_000);
      addRow("favourite", id, { saved: true }, at);
      pickedFavouriteWeight.set(id, at);
    }
    const dropped = sample([...opened.values()].filter((state) => state.mine >= 1 && !pickedFavouriteWeight.has(String(state.listing.id)) && !saved.has(String(state.listing.id))), (item) => item.score + 6, 1)[0];
    if (dropped) {
      const first = visits.find((visit) => String(visit.listing.id) === String(dropped.listing.id));
      const limit = anchor - 3_600_000;
      if (first && first.end + 5_000 < limit) {
        addRow("favourite", String(dropped.listing.id), { saved: true }, first.end + 5_000);
        const removedAt = Math.min(first.end + int(2, 9) * DAY, limit);
        if (removedAt > first.end + 60_000) addRow("favourite", String(dropped.listing.id), { saved: false }, removedAt);
      }
    }

    await insertEvents(rows);
    for (const [id, at] of pickedFavouriteWeight) {
      await sql(
        "insert into favourites (user_id, listing_id, created_at) values ($1,$2,$3) on conflict (user_id, listing_id) do nothing",
        [buyer.id, id, new Date(at).toISOString()],
      );
    }

    if (buyer.id === "carly" && secondAppointment) {
      const createdAt = new Date(nowMs - 4 * 60_000).toISOString();
      await sql(
        `insert into appointments (id,user_id,listing_id,preferred_times,notes,contact_email,status,created_at)
         values ($1,$2,$3,$4,$5,$6,'requested',$7) on conflict (id) do nothing`,
        [CARLY_SECOND_APPOINTMENT, buyer.id, secondAppointment.id, "Saturday morning",
          "Want to compare the bedroom sizes and the basement with the first Ajax home.", `${buyer.id}@demo.sigmaiq.test`, createdAt],
      );
      await sql(
        `insert into activity_events(user_id, listing_id, event_type, payload, created_at, event_key)
         values ($1,$2,'appointment_request',$3::jsonb,$4,$5) on conflict (user_id, event_key) do nothing`,
        [buyer.id, secondAppointment.id, JSON.stringify({ appointment_id: CARLY_SECOND_APPOINTMENT, synthetic: true }), createdAt, `seed-appt-${CARLY_SECOND_APPOINTMENT}`],
      );
    }

    const [report] = await sql<{ appointment_id: string; listing_id: string }>(
      "select appointment_id, listing_id from buyer_reports where user_id = $1 order by created_at desc limit 1",
      [buyer.id],
    );
    if (report) refreshTargets.push({ buyerId: buyer.id, appointmentId: report.appointment_id, listingId: report.listing_id });
  }

  await sql("insert into app_meta(key,value) values ($1,'1') on conflict (key) do nothing", [MARKER]);
  // Rewrite each saved narrative so it describes the larger history. A failed refresh keeps the existing report.
  for (const target of refreshTargets) scheduleReportRefresh({ appointmentId: target.appointmentId, userId: target.buyerId, listingId: target.listingId });
}
