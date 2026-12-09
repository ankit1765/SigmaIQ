import { BUYER_SIGNAL_CATALOG, type MeasuredSignals } from "./buyer-signal-catalog";
import { normalizeLocation, summarizeAmenity, type ListingAmenities } from "./amenity-signals";
import { money, parseMaybeJson } from "./format";
import type { SignalRow } from "./signal-summary";

type Listing = Record<string, unknown>;
export type ObservedPhoto = { id: string; area: string };
export type PhotoCue = { cues: string[]; garageBays: number | null; description?: string; confirmed?: string[] };
export type SnapshotFact = { id: string; listing_id: string; content: Listing };

export const PHOTO_CUE_LABELS: Record<string, string> = {
  kitchen_island: "kitchen island", open_plan: "open layout", finished_basement: "finished lower level",
  home_office: "home-office setup", pantry_or_tall_storage: "pantry/tall storage",
  generous_counter_space: "usable counter space", walk_in_shower: "walk-in shower",
  double_vanity: "double vanity", step_free_shower: "low/step-free shower entry",
  bedroom_storage: "bedroom storage", fenced_yard: "fenced yard", deck_or_patio: "deck/patio",
  covered_balcony: "covered balcony", outdoor_privacy_screen: "privacy screen", garage_visible: "visible garage",
};

const num = (value: unknown) => {
  if (typeof value !== "number" && typeof value !== "string" || typeof value === "string" && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const positive = (value: unknown) => num(value) || null;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const format = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });
const duration = (ms: number) => ms >= 60_000 ? `${format(ms / 60_000)} min` : `${format(ms / 1_000)} s`;

function describeVisitRhythm(events: SignalRow[]) {
  type Bucket = { ms: number; listings: Set<string>; days: Set<string>; at: number };
  const sessions = new Map<string, Bucket>();
  const loose = new Map<string, Bucket>();
  const visits = new Map<string, Set<string>>();
  let first = Infinity;
  let last = 0;
  const bucketFor = (map: Map<string, Bucket>, key: string, day: string, at: number) => {
    const bucket = map.get(key) ?? { ms: 0, listings: new Set<string>(), days: new Set<string>(), at };
    bucket.at = Math.min(bucket.at, at);
    bucket.days.add(day);
    map.set(key, bucket);
    return bucket;
  };
  for (const event of events) {
    const at = new Date(event.created_at).getTime();
    if (!Number.isFinite(at)) continue;
    const payload = parseMaybeJson<Record<string, unknown>>(event.payload, {});
    const counted = ["search", "listing_view", "listing_dwell", "photo_view", "favourite", "appointment_request"].includes(event.event_type);
    if (!counted) continue;
    const day = new Date(at).toISOString().slice(0, 10);
    const sessionId = typeof payload.session_id === "string" ? payload.session_id : "";
    const bucket = sessionId ? bucketFor(sessions, sessionId, day, at) : bucketFor(loose, day, day, at);
    if (event.event_type !== "listing_dwell") {
      first = Math.min(first, at);
      last = Math.max(last, at);
    }
    if (event.event_type === "listing_view" && event.listing_id) {
      bucket.listings.add(event.listing_id);
      const visitId = typeof payload.visit_id === "string" && payload.visit_id ? payload.visit_id : `${day}:${event.listing_id}`;
      const seen = visits.get(event.listing_id) ?? new Set<string>();
      seen.add(visitId);
      visits.set(event.listing_id, seen);
    }
    if (event.event_type === "listing_dwell" && payload.measurement === "active_visible" && (event.dwell_ms ?? 0) > 0) {
      bucket.ms += event.dwell_ms ?? 0;
    }
  }
  const covered = new Set([...sessions.values()].flatMap((bucket) => [...bucket.days]));
  for (const [day, bucket] of loose) if (!covered.has(day)) sessions.set(`day:${day}`, bucket);
  if (!sessions.size || !Number.isFinite(first)) return null;
  const spanDays = Math.max(0, (last - first) / 86_400_000);
  const brief = spanDays < 6;
  const weeks = brief ? 1 : Math.max(1, spanDays / 7);
  const perWeek = sessions.size / weeks;
  const showUp = brief
    ? sessions.size === 1
      ? "They have come to the Existing Application once so far."
      : `They have come to the Existing Application ${sessions.size === 2 ? "twice" : `${sessions.size} times`} over the past few days.`
    : perWeek >= 4
      ? "They come to the Existing Application several times a week."
      : perWeek >= 1.6
        ? "They come to the Existing Application a couple of times a week."
        : perWeek >= 0.75
          ? "They come to the Existing Application about once a week."
          : perWeek >= 0.35
            ? "They come to the Existing Application every couple of weeks."
            : "They come to the Existing Application every few weeks.";
  // Compare the last three weeks with everything before, so a buyer who is speeding up or fading out is visible.
  const recentFrom = last - 21 * 86_400_000;
  const recentSessions = [...sessions.values()].filter((bucket) => bucket.at >= recentFrom).length;
  const earlierSessions = sessions.size - recentSessions;
  const recentRate = recentSessions / 3;
  const earlierRate = earlierSessions / Math.max(1, (spanDays - 21) / 7);
  const trend = brief || spanDays < 35 ? ""
    : recentSessions >= 3 && recentRate >= earlierRate * 2 ? "Their visits have picked up over the last three weeks."
      : earlierSessions >= 4 && recentRate <= earlierRate * 0.5 ? "Their visits have slowed over the last three weeks."
        : "";
  const lengths = [...sessions.values()].map((bucket) => bucket.ms).filter((ms) => ms > 0).sort((a, b) => a - b);
  const typical = lengths.length ? lengths[Math.floor((lengths.length - 1) / 2)] : 0;
  const length = typical <= 0 ? ""
    : typical < 45_000 ? "under a minute"
      : typical < 90_000 ? "about a minute"
        : typical < 150_000 ? "a couple of minutes"
          : `about ${Math.max(2, Math.round(typical / 60_000))} minutes`;
  const homes = visits.size;
  const homesPerWeek = homes / weeks;
  const rounded = Math.max(1, Math.round(homesPerWeek));
  const looking = !homes ? ""
    : brief ? `They have opened ${homes === 1 ? "one home" : `${homes} homes`} so far.`
      : homesPerWeek < 0.75 ? "They look at a home every couple of weeks."
        : rounded === 1 ? "They look at about one home a week."
          : rounded === 2 ? "They look at about two homes a week."
            : rounded < 6 ? `They look at about ${rounded} homes a week.`
              : "They look at several homes a week.";
  const repeats = [...visits.values()].map((seen) => seen.size).filter((count) => count > 1);
  const share = homes ? repeats.length / homes : 0;
  const average = repeats.length ? repeats.reduce((sum, count) => sum + count, 0) / repeats.length : 0;
  const returning = !repeats.length || share < 0.1 ? "They rarely come back to the same home."
    : repeats.length === 1 ? "They come back to one home for another look."
      : `They come back to ${share < 0.25 ? "a few of the homes" : share < 0.5 ? "many of the homes" : "most of the homes"} they open${average >= 4.5 ? ", often four or more times each" : average >= 2.75 ? ", usually a few times each" : ""}.`;
  return [showUp, trend, length ? `A session usually lasts ${length}.` : "", looking, returning].filter(Boolean).join(" ");
}

/** A return visit, a minute on the listing, or a long look at its photos. A single short visit does not qualify. */
export function attentionEarned(visits: number, listingMs: number, photoTotalMs: number, longestPhotoMs: number) {
  return visits >= 2 || listingMs >= 60_000 || photoTotalMs >= 45_000 || longestPhotoMs >= 15_000;
}
const coverage = (n: number, noun = "listing") => `${n} ${n === 1 ? noun : noun === "search" ? "searches" : `${noun}s`} with data`;

function orderedCounts(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function distribution(values: (string | null)[], noun = "listing") {
  const known = values.filter((v): v is string => !!v);
  const counts = orderedCounts(known);
  if (!counts.length) return null;
  return `${counts.slice(0, 3).map(([label, count]) => `${label} (${count})`).join(" · ")}${counts.length > 3 ? ` · ${counts.length - 3} more` : ""} — ${coverage(known.length, noun)}`;
}

function median(values: (number | null)[], print: (value: number) => string, noun = "listing", range = false) {
  const v = values.filter((n): n is number => n != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const middle = (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2;
  return `${print(middle)} median${range && v[0] !== v.at(-1) ? ` (${print(v[0])}–${print(v.at(-1)!)})` : ""} — ${coverage(v.length, noun)}`;
}

function weightedDistribution(rows: { label: string | null; weight: number }[]) {
  const groups = new Map<string, { homes: number; weight: number }>();
  for (const row of rows) {
    if (!row.label) continue;
    const group = groups.get(row.label) ?? { homes: 0, weight: 0 };
    group.homes += 1;
    group.weight += row.weight;
    groups.set(row.label, group);
  }
  const ranked = [...groups].sort((a, b) => b[1].weight - a[1].weight || b[1].homes - a[1].homes || a[0].localeCompare(b[0]));
  if (!ranked.length) return null;
  const shown = ranked.slice(0, 3).map(([label, group]) => `${label}, weight ${group.weight} from ${group.homes} ${group.homes === 1 ? "home" : "homes"}`);
  const more = ranked.length > 3 ? ` · ${ranked.length - 3} more` : "";
  const homes = ranked.reduce((sum, [, group]) => sum + group.homes, 0);
  return `${shown.join(" · ")}${more} — ${coverage(homes)}`;
}

function weightedMedian(rows: { value: number | null; weight: number }[], print: (value: number) => string, noun = "listing", range = false) {
  const ranked = rows.filter((row): row is { value: number; weight: number } => row.value != null && row.weight > 0).sort((a, b) => a.value - b.value);
  if (!ranked.length) return null;
  const total = ranked.reduce((sum, row) => sum + row.weight, 0);
  let seen = 0;
  let pick = ranked[0].value;
  for (const row of ranked) {
    seen += row.weight;
    if (seen >= total / 2) { pick = row.value; break; }
  }
  const low = ranked[0].value;
  const high = ranked.at(-1)!.value;
  return `${print(pick)} median${range && low !== high ? ` (${print(low)}–${print(high)})` : ""} — ${coverage(ranked.length, noun)}`;
}

const capacityWords: Record<string, number> = { single: 1, one: 1, double: 2, two: 2, triple: 3, three: 3, four: 4, five: 5, six: 6 };
function statedGarageCapacity(description: string) {
  const all = [...description.matchAll(/\b([1-6]|single|one|double|two|triple|three|four|five|six)[ -]*(?:(?:cars?|bays?)[ -]+)?(?:(?:attached|detached|built-in)[ -]+)?garages?\b|\bgarages?\s+(?:fits?|for|with (?:space for|room for))\s+([1-6]|one|two|three|four|five|six)[ -]+(?:cars?|vehicles?)\b/gi)];
  const found = all.map((m) => { const n = (m[1] || m[2]).toLowerCase(); return capacityWords[n] ?? Number(n); });
  return found.length ? Math.max(...found) : null;
}

function describesMainFloorLaundry(description: string) {
  const text = description.replace(/\s+/g, " ");
  if (/\bmain(?:\s*|-|\.)?(?:floor|flr|level)\.?\s+laundry\b/i.test(text)) return true;
  if (/\blaundry\b[^.]{0,80}\b(?:on|at)\s+(?:the\s+)?main(?:\s+|-)(?:floor|flr|level)\b/i.test(text)) return true;
  if (/\bmain(?:\s+|-)(?:floor|flr|level)\b[^.]{0,80}\blaundry\b/i.test(text)) return true;
  return /\blaundry(?:\s*\/\s*mudroom|\s+room|\s+area)?\b[^.]*\bcomplete(?:s|d)?\s+the\s+level\b\.?\s+upstairs\b/i.test(text);
}

const featureRules: Record<string, { check: RegExp; cue?: string }> = {
  finished_basement: { check: /\bfinished\s+(?:basement|lower level)\b|\b(?:basement|lower level)\s+(?:is\s+)?(?:fully\s+)?finished\b/i, cue: "finished_basement" },
  separate_entry: { check: /\b(?:separate|private|independent|side)\s+(?:entrance|entry)\b/i },
  second_kitchen: { check: /\b(?:second|additional|2nd)\s+kitchen\b|\b(?:two|2)\s+kitchens\b/i },
  updated_kitchen: { check: /\b(?:renovated|updated|remodeled|remodelled|upgraded)\s+kitchen\b|\bkitchen\s+(?:was\s+|is\s+)?(?:renovated|updated|remodeled|remodelled|upgraded)\b/i },
  island: { check: /\b(?:kitchen|centre|center|quartz|granite|marble|waterfall)\s+island\b|\bkitchen\b[^.!?;]{0,75}\bwith (?:a |an |[\w-]+ ){0,4}island\b/i, cue: "kitchen_island" },
  open_plan: { check: /\bopen[ -](?:concept|plan|floor plan)\b/i, cue: "open_plan" },
  main_laundry: { check: /\b(?:main|ground)[ -](?:floor|level)\s+laundry\b|\blaundry\s+(?:on|at)\s+(?:the\s+)?(?:main|ground)\s+(?:floor|level)\b/i },
  ensuite: { check: /\ben[ -]?suite\b(?!\s+laundry)|\b(?:bathroom|bath)\s+en[ -]?suite\b/i },
  outdoor: { check: /\b(?:back[ -]?yard|fenced yard|private\s+(?:balcony|terrace|patio|garden))\b/i, cue: "fenced_yard" },
  office: { check: /\b(?:home office|office space|dedicated office|den|study room|private study)\b/i, cue: "home_office" },
};

const FEATURE_PHRASE: Record<string, string> = {
  island: "an island",
  updated_kitchen: "an updated kitchen",
  open_plan: "an open layout",
  ensuite: "an en suite",
  outdoor: "private outdoor space",
  finished_basement: "a finished lower level",
  office: "a home office",
  second_kitchen: "a second kitchen",
  separate_entry: "a separate entrance",
  garage_capacity: "a garage",
};
const FEATURE_ROOM: Record<string, RegExp> = {
  finished_basement: /basement/i,
  separate_entry: /exterior|entry|backyard/i,
  second_kitchen: /kitchen/i,
  updated_kitchen: /kitchen/i,
  island: /kitchen/i,
  open_plan: /kitchen|living|dining/i,
  ensuite: /ensuite|bathroom|primary bedroom/i,
  outdoor: /backyard|balcony|patio|yard|exterior/i,
  office: /office|den|study|bedroom/i,
};

function photoRoom(area: string) {
  if (/kitchen/i.test(area)) return "kitchen";
  if (/bed|bath|ensuite/i.test(area)) return "bedroom and bathroom";
  if (/exterior|garage|backyard|balcony|patio|yard/i.test(area)) return "exterior and outdoor";
  if (/living|dining/i.test(area)) return "living";
  if (/basement/i.test(area)) return "basement";
  if (/office|den|study/i.test(area)) return "office";
  return "";
}

function photoHabit(homes: Home[], visuals: ReadonlyMap<string, PhotoCue>) {
  type Look = { room: string; ms: number; features: Set<string> };
  const looks: Look[] = [];
  for (const home of homes) {
    for (const [photoId, activity] of home.photoActivity) {
      if (activity.ms < 8_000) continue;
      const area = home.inventory.get(photoId)?.area || "";
      const room = photoRoom(area);
      if (!room) continue;
      const read = visuals.get(photoId);
      const description = read?.description?.replace(/\s+/g, " ").trim() ?? "";
      const confirmed = new Set(read?.confirmed ?? []);
      const features = new Set<string>();
      for (const [id, rule] of Object.entries(featureRules)) {
        if (id === "main_laundry" || !FEATURE_ROOM[id]?.test(area)) continue;
        if (confirmed.has(id) || (description && (rule.check.test(description) || (id === "island" && /\bisland\b/i.test(description))))) features.add(id);
      }
      if (/garage|exterior/i.test(area) && [...confirmed].some((id) => id === "garage_capacity" || id === "garage_type" || id === "parking")) features.add("garage_capacity");
      if (features.size) looks.push({ room, ms: activity.ms, features });
    }
  }
  const byRoom = new Map<string, Look[]>();
  for (const look of looks) {
    const group = byRoom.get(look.room) ?? [];
    group.push(look);
    byRoom.set(look.room, group);
  }
  const ranked: { label: string; ms: number; photos: number }[] = [];
  for (const [room, roomLooks] of byRoom) {
    for (const feature of new Set(roomLooks.flatMap((look) => [...look.features]))) {
      const shown = roomLooks.filter((look) => look.features.has(feature));
      const shownMs = shown.reduce((sum, look) => sum + look.ms, 0);
      const otherMs = roomLooks.filter((look) => !look.features.has(feature)).reduce((sum, look) => sum + look.ms, 0);
      const phrase = FEATURE_PHRASE[feature];
      if (!phrase || shownMs < 12_000 || shownMs <= otherMs) continue;
      ranked.push({ label: `${room} photos that show ${phrase}`, ms: shownMs, photos: shown.length });
    }
  }
  ranked.sort((a, b) => b.ms - a.ms || a.label.localeCompare(b.label));
  if (!ranked.length) return null;
  return ranked.slice(0, 3).map((item) => `${item.label} (${format(item.ms / 1000)} s, ${item.photos} ${item.photos === 1 ? "photo" : "photos"})`).join(" · ");
}

type Home = {
  first: Listing | undefined;
  latest: Listing | undefined;
  cap: number | null;
  visits: Set<string>;
  sessions: Set<string>;
  prices: number[];
  active: number | null;
  watch: boolean;
  inventory: Map<string, ObservedPhoto>;
  photoActivity: Map<string, { opens: number; ms: number }>;
};

export function measureBuyerSignals(
  events: SignalRow[], snapshots: SnapshotFact[], visuals: ReadonlyMap<string, PhotoCue>,
  amenities: ReadonlyMap<string, ListingAmenities> = new Map(),
): MeasuredSignals {
  const snapshotById = new Map(snapshots.map((s) => [s.id, s]));
  const homes = new Map<string, Home>();
  const requests = new Set<string>();
  const calculators: { id: string | null; payment: number | null }[] = [];
  let ceiling: number | null = null;
  let latestPositiveCeiling: number | null = null;
  let latestPositiveFloor: number | null = null;
  const recordedCeilings = new Set<number>();
  const recordedFloors = new Set<number>();
  const searchedTypes: string[] = [];
  const searchedBeds: string[] = [];
  let searchCount = 0;

  const inventory = (row: Listing | undefined) => parseMaybeJson<ObservedPhoto[]>(row?.photos, []);
  for (const event of events) {
    const p = parseMaybeJson<Record<string, unknown>>(event.payload, {});
    const id = event.listing_id;
    if (event.event_type === "search") {
      searchCount++;
      const filters = parseMaybeJson<Record<string, unknown>>(p.filters, {});
      const chosen = (value: unknown) => {
        const label = text(value);
        return !label || /^(?:all|any)$/i.test(label) ? "" : label.replace(/(^|[-\s])\w/g, (char) => char.toUpperCase());
      };
      const type = chosen(filters.type);
      const beds = positive(filters.beds);
      if (type) searchedTypes.push(type);
      if (beds) searchedBeds.push(`${beds}+`);
      ceiling = positive(filters.maxPrice);
      const floor = positive(filters.minPrice);
      if (ceiling) recordedCeilings.add(ceiling);
      if (floor) recordedFloors.add(floor);
      // The range is whatever the most recent price-filtered search set; never mix a floor and a ceiling from different searches.
      if (ceiling || floor) {
        // A floor above its own ceiling is contradictory, so only the ceiling is kept.
        const contradictory = ceiling != null && floor != null && floor > ceiling;
        latestPositiveCeiling = ceiling;
        latestPositiveFloor = contradictory ? null : floor;
      }
    }
    if (event.event_type === "appointment_request") requests.add(text(p.appointment_id) || String(event.id));
    if (event.event_type === "mortgage_calc") calculators.push({ id, payment: positive(p.estimated_payment) });
    if (!id) continue;

    const snapshot = snapshotById.get(text(p.snapshot_id));
    const fact = snapshot?.listing_id === id ? snapshot.content : undefined;
    let home = homes.get(id);
    if (event.event_type === "listing_view") {
      if (!home) {
        home = { first: fact, latest: fact, cap: ceiling, visits: new Set(), sessions: new Set(), prices: [], active: null,
          watch: false, inventory: new Map(), photoActivity: new Map() };
        homes.set(id, home);
      }
      const visit = text(p.visit_id);
      if (visit && !home.visits.has(visit)) {
        home.visits.add(visit);
        const price = positive(fact?.list_price);
        if (price != null) home.prices.push(price);
        if (text(p.session_id)) home.sessions.add(text(p.session_id));
      }
      if (fact) home.latest = fact;
    }
    if (!home) continue;
    // Dwell on a refreshed version can expose new photos without creating a new visit.
    for (const photo of inventory(fact)) home.inventory.set(photo.id, photo);
    if (event.event_type === "listing_dwell" && p.measurement === "active_visible" && num(event.dwell_ms) != null) {
      home.active = (home.active ?? 0) + num(event.dwell_ms)!;
    }
    if (event.event_type === "favourite") {
      if (typeof p.saved === "boolean") home.watch = p.saved;
      else if (p.action === "save" || p.action === "remove") home.watch = p.action === "save";
    }
    if (event.event_type === "photo_view" && p.surface === "enlarged" && fact && home.inventory.has(text(p.photo_id))) {
      const photo = text(p.photo_id);
      const activity = home.photoActivity.get(photo) ?? { opens: 0, ms: 0 };
      if (p.action === "open") activity.opens++;
      if (p.action === "dwell") activity.ms += num(event.dwell_ms) ?? 0;
      home.photoActivity.set(photo, activity);
    }
  }

  const all = [...homes.values()];
  const photoTime = (home: Home) => {
    let total = 0;
    let longest = 0;
    for (const activity of home.photoActivity.values()) {
      total += activity.ms;
      if (activity.ms > longest) longest = activity.ms;
    }
    return { total, longest };
  };
  // Every opened home counts. A return visit multiplies its weight by 4, a third visit doubles that again, and a long look multiplies by 3.
  const listingWeight = (home: Home) => {
    const photos = photoTime(home);
    let score = 1;
    if (home.visits.size >= 2) score *= 4;
    if (home.visits.size >= 3) score *= 2;
    if ((home.active ?? 0) >= 60_000 || photos.total >= 45_000 || photos.longest >= 15_000) score *= 3;
    return score;
  };
  const studiedPhoto = (activity: { ms: number }) => activity.ms >= 8_000;
  const lookups = [...homes].flatMap(([id, home]) => {
    const lookup = amenities.get(id);
    if (!lookup) return [];
    // Legacy events may lack snapshots; use the known address for that dataset ID.
    if (home.latest && (normalizeLocation(home.latest.address) !== normalizeLocation(lookup.address)
      || normalizeLocation(home.latest.city) !== normalizeLocation(lookup.city))) return [];
    return [{ lookup, weight: listingWeight(home) }];
  });
  const nearby = (kind: Parameters<typeof summarizeAmenity>[0]) => summarizeAmenity(kind, lookups.map((row) => row.lookup), all.length, lookups.map((row) => row.weight));
  const known = all.filter((h): h is Home & { latest: Listing } => !!h.latest);
  const descriptions = known.map((h) => ({
    home: h,
    description: [text(h.latest.description), ...parseMaybeJson<string[]>(h.latest.features, [])].join(". ").trim(),
    visuals: [...h.photoActivity].flatMap(([photoId, activity]) => {
      if (!studiedPhoto(activity)) return [];
      const cue = visuals.get(photoId);
      return cue ? [cue] : [];
    }),
  }));
  const houses = descriptions.filter(({ home }) => /^(?:detached|semi-detached|townhouse|house|duplex|triplex|row house|freehold)$/i.test(text(home.latest.property_type)));
  const garage = houses.flatMap((h) => {
    const stated = statedGarageCapacity([text(h.home.latest.parking), h.description].join(". "));
    if (stated) return [{ home: h.home, bays: stated }];
    const inferred = new Set(h.visuals.map((p) => p.garageBays).filter((n): n is number => n != null));
    return inferred.size === 1 ? [{ home: h.home, bays: [...inferred][0] }] : [];
  });
  const garages = weightedDistribution(garage.map(({ home, bays }) => ({ label: `${bays} ${bays === 1 ? "bay" : "bays"}`, weight: listingWeight(home) })));
  const garageConfig = houses.map(({ home, description }) => {
    const words = `${text(home.latest.parking)} ${description}`;
    const label = /\bdetached garage\b/i.test(words) ? "Detached"
      : /\battached garage\b/i.test(words) ? "Attached"
        : /\bbuilt[ -]in garage\b/i.test(words) ? "Built-in" : null;
    return { label, weight: listingWeight(home) };
  });
  const parking = descriptions.map(({ home, description }) => {
    const words = typeof home.latest.parking === "string" ? text(home.latest.parking) : description;
    const label = /\bunderground\b/i.test(words) ? "Underground"
      : /\bgarage\b/i.test(words) ? "Garage"
        : /\bcarport\b/i.test(words) ? "Carport"
          : /\bdriveway\b/i.test(words) ? "Driveway"
            : /\b(?:surface parking|open parking)\b|^open$/i.test(words) ? "Surface"
              : /\b(?:no parking|parking (?:not included|none))\b/i.test(words) ? "None stated" : null;
    return { label, weight: listingWeight(home) };
  });
  const lots = known.map((home) => {
    const lot = text(home.latest.lot_size);
    const match = /(?:\bfrontage[:\s]+|\b)(\d+(?:\.\d+)?)\s*(?:ft\.?|feet|')?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:ft\.?|feet|')(?=\W|$)|\bfrontage[:\s]+(\d+(?:\.\d+)?)\s*(?:ft\.?|feet|')(?=\W|$)/i.exec(lot);
    return { value: positive(match?.[1] ?? match?.[2]), weight: listingWeight(home) };
  });
  const evidenceText = descriptions.filter(({ description }) => /\w/.test(description) && description !== "No description provided.");
  const modern = all.filter((h) => h.visits.size);
  const galleries = all.filter((h) => h.inventory.size);
  const comparableCap = all.filter((h) => h.cap != null && positive(h.first?.list_price) != null);
  const comparablePrices = modern.filter((h) => h.prices.length > 1);
  const share = (matched: number, total: number, phrase: string) => total ? `${matched} of ${total} ${phrase}` : null;

  function attention(areas: RegExp) {
    const eligible = galleries.filter((h) => [...h.inventory.values()].some((p) => areas.test(p.area)));
    if (!eligible.length) return null;
    let ms = 0;
    const cueHomes = new Map<string, number>();
    let opened = 0;
    for (const home of eligible) {
      const cues = new Set<string>();
      let inspected = false;
      for (const [photoId, activity] of home.photoActivity) {
        if (!areas.test(home.inventory.get(photoId)?.area ?? "") || !studiedPhoto(activity)) continue;
        inspected = true;
        ms += activity.ms;
        for (const cue of visuals.get(photoId)?.cues ?? []) if (PHOTO_CUE_LABELS[cue]) cues.add(cue);
      }
      if (inspected) opened++;
      for (const cue of cues) cueHomes.set(cue, (cueHomes.get(cue) ?? 0) + 1);
    }
    const cues = [...cueHomes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3).map(([cue, count]) => `${PHOTO_CUE_LABELS[cue]} (${count})`);
    return `${opened} of ${eligible.length} eligible listings · ${duration(ms)} active${cues.length ? ` · visible in opened images: ${cues.join(", ")}` : ""}`;
  }

  const sessionCount = new Set(all.flatMap((home) => [...home.sessions])).size;
  const weightedText = (field: string, present: (value: string) => string = (value) => value) => weightedDistribution(known.map((home) => ({
    label: present(text(home.latest[field])) || null,
    weight: listingWeight(home),
  })));
  const weightedNumber = (pick: (home: Home & { latest: Listing }) => number | null, print: (value: number) => string, range = false) =>
    weightedMedian(known.map((home) => ({ value: pick(home), weight: listingWeight(home) })), print, "listing", range);
  const values: Record<string, string | null> = {
    type: weightedText("property_type", (value) => value.replace(/(^|[-\s])\w/g, (c) => c.toUpperCase())),
    searched_type: distribution(searchedTypes, "search"),
    searched_beds: distribution(searchedBeds, "search"),
    beds: weightedNumber((home) => num(home.latest.beds), (n) => `${format(n)} bedrooms`),
    baths: weightedNumber((home) => num(home.latest.baths), (n) => `${format(n)} bathrooms`),
    size: weightedNumber((home) => positive(home.latest.sqft), (n) => `${format(n)} sq ft`),
    storeys: weightedMedian(houses.map(({ description, home }) => ({ value: positive(text(home.latest.storeys) || description.match(/\b(\d+(?:\.\d+)?)\s*[ -]?(?:storeys?|stories|story)\b/i)?.[1]), weight: listingWeight(home) })), (n) => `${format(n)} storeys`),
    lot: weightedMedian(lots, (n) => `${format(n)} ft`),
    age: weightedNumber((home) => { const n = positive(home.latest.year_built); return n && n >= 1600 && n < 2200 ? n : null; }, (n) => String(Math.round(n))),
    garage_capacity: garages,
    garage_type: weightedDistribution(garageConfig),
    parking: weightedDistribution(parking),
    city: weightedText("city"),
    neighbourhood: weightedDistribution(known.map((home) => ({ label: keyPlace(home.latest.city) === keyPlace(home.latest.neighbourhood) ? null : text(home.latest.neighbourhood), weight: listingWeight(home) }))),
    highway: nearby("highway"),
    big_box: nearby("big_box"),
    go: nearby("go"),
    transit: nearby("transit"),
    schools: nearby("schools"),
    parks: lookups.length ? `Parks/trails: ${nearby("parks")}; recreation centres: ${nearby("recreation")}` : null,
    grocery: nearby("grocery"),
    health: nearby("health"),
    asking: weightedNumber((home) => positive(home.latest.list_price), money, true),
    price_sqft: weightedNumber((home) => { const price = positive(home.latest.list_price); const area = positive(home.latest.sqft); return price && area ? price / area : null; }, (n) => `${money(Math.round(n))}/sq ft`),
    tax: weightedNumber((home) => num(home.latest.taxes), (n) => `${money(n)}/yr`),
    fees: weightedNumber((home) => num(home.latest.maintenance_fee), (n) => `${money(n)}/mo`),
    market_days: weightedNumber((home) => num(home.latest.days_on_market), (n) => `${format(n)} days`),
    price_cap: latestPositiveCeiling ? `${money(latestPositiveCeiling)} latest entered · ${recordedCeilings.size} distinct ${recordedCeilings.size === 1 ? "ceiling" : "ceilings"}` : null,
    price_floor: latestPositiveFloor ? `${money(latestPositiveFloor)} latest entered · ${recordedFloors.size} distinct ${recordedFloors.size === 1 ? "floor" : "floors"}` : null,
    over_cap: share(comparableCap.filter((h) => positive(h.first?.list_price)! > h.cap!).length, comparableCap.length, "comparable listings above the preceding filter"),
    payment: median(calculators.map((c) => c.payment), (n) => `${money(Math.round(n))}/mo`, "calculator run"),
    calculator: `${calculators.length} ${calculators.length === 1 ? "run" : "runs"} recorded across ${new Set(calculators.flatMap((c) => c.id ? [c.id] : [])).size} properties`,
    price_changes: share(comparablePrices.filter((h) => new Set(h.prices).size > 1).length, comparablePrices.length, "comparable revisited listings changed price"),
    opened: `${all.length} distinct ${all.length === 1 ? "listing" : "listings"}`,
    searches: `${searchCount} ${searchCount === 1 ? "search" : "searches"} recorded`,
    returns: share(modern.filter((h) => h.visits.size > 1).length, modern.length, "visit-tracked listings revisited"),
    active: median(all.map((h) => h.active), duration),
    sessions: sessionCount ? `${sessionCount} distinct ${sessionCount === 1 ? "session" : "sessions"}` : null,
    watched: share(all.filter((h) => h.watch).length, all.length, "opened listings watched"),
    requests: `${requests.size} submitted ${requests.size === 1 ? "request" : "requests"} recorded`,
    galleries: share(galleries.filter((h) => [...h.photoActivity.values()].some(studiedPhoto)).length, galleries.length, "opened listings with photos had a photo they studied"),
    kitchen_photos: attention(/^kitchen$/i),
    bed_bath_photos: attention(/^(?:primary bedroom|bedroom|bathroom|ensuite)$/i),
    outdoor_photos: attention(/^(?:exterior|backyard|balcony|garage)$/i),
  };
  const photoConfirms = (home: Home, signalId: string) => signalId !== "main_laundry" && [...home.photoActivity].some(([photoId, activity]) =>
    studiedPhoto(activity) && visuals.get(photoId)?.confirmed?.includes(signalId));
  for (const [id, rule] of Object.entries(featureRules)) {
    const relevant = descriptions.filter((h) => evidenceText.includes(h) || (rule.cue && h.visuals.length) || photoConfirms(h.home, id));
    const cue = rule.cue;
    const mentioned = relevant.filter((h) => id === "main_laundry" ? describesMainFloorLaundry(h.description) : rule.check.test(h.description));
    const pictured = relevant.filter((h) => !mentioned.includes(h) && (
      (cue != null && h.visuals.some((v) => v.cues.includes(cue))) || photoConfirms(h.home, id)
    ));
    const found = relevant.filter((h) => mentioned.includes(h) || pictured.includes(h));
    const foundWeight = found.reduce((sum, row) => sum + listingWeight(row.home), 0);
    const totalWeight = relevant.reduce((sum, row) => sum + listingWeight(row.home), 0);
    values[id] = relevant.length ? `${found.length} of ${relevant.length} homes · weight ${foundWeight} of ${totalWeight}` : null;
  }
  values.photo_habit = photoHabit(all, visuals);
  return {
    version: 2,
    opened: all.length,
    cadence: describeVisitRhythm(events),
    results: BUYER_SIGNAL_CATALOG.flatMap((c) => c.signals.map(({ id }) => ({ id, value: values[id] ?? null }))),
  };
}

const keyPlace = (value: unknown) => text(value).toLowerCase();
