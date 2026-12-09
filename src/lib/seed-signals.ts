import { readFile } from "node:fs/promises";
import { VISION_CACHE_FILE } from "./real-listings";
import { BUYERS, monthlyPayment, scoreListing, type ScoredListing } from "./buyers";
import { sql } from "./db";
import { captureListing, type SignalPhoto } from "./listing-snapshot";
import type { BuyerReportContent } from "./types";
import { money } from "./format";

export const PLANS: Record<string, {
  areas: string[]; section: string; homes: number; shortlist: number; photos: number;
  questions: string[]; tendency: string; preference: string; calculator: boolean;
}> = {
  ankit: { areas: ["Kitchen", "Living Room", "Dining Room"], section: "Community", homes: 18, shortlist: 4, photos: 4, calculator: true,
    tendency: "Revisits a small shortlist and checks payment scenarios before booking.", preference: "Layout and a practical GO commute.",
    questions: ["What is the actual door-to-platform commute?", "How does the kitchen connect to the main living area?"] },
  victor: { areas: ["Bathroom", "Hallway", "Primary Bedroom"], section: "Key Facts", homes: 16, shortlist: 3, photos: 4, calculator: true,
    tendency: "Returns repeatedly to the same units and inspects interior circulation.", preference: "Single-level living and bathroom accessibility.",
    questions: ["Is there step-free access from parking to the unit?", "How wide are the bathroom doorway and shower entry?"] },
  koel: { areas: ["Primary Bedroom", "Bathroom", "Backyard"], section: "Description", homes: 20, shortlist: 3, photos: 5, calculator: false,
    tendency: "Makes fewer returns but spends longer considering the details.", preference: "Primary-suite layout, storage, and backyard privacy.",
    questions: ["Can we check the primary closet and ensuite dimensions?", "How private is the yard in winter?"] },
  john: { areas: ["Basement", "Exterior", "Utility Room"], section: "Listing History", homes: 17, shortlist: 2, photos: 4, calculator: true,
    tendency: "Screens several homes quickly before checking the carrying cost of a candidate.", preference: "Basement suite potential and manageable carrying costs.",
    questions: ["Is the basement separately accessible and legally rentable?", "Which carrying costs are verified?"] },
  alex: { areas: ["Kitchen", "Dining Room", "Living Room"], section: "Key Facts", homes: 15, shortlist: 3, photos: 4, calculator: true,
    tendency: "Compares kitchen layouts and comes back to a narrow price band.", preference: "A functional kitchen with enough usable storage.",
    questions: ["How much usable pantry and counter space is there?", "What does the condo fee cover?"] },
  greg: { areas: ["Lobby", "Gym", "Pool", "Balcony", "Exterior"], section: "Community", homes: 19, shortlist: 5, photos: 4, calculator: true,
    tendency: "Builds a broad watchlist and makes several return trips before booking.", preference: "Building amenities and predictable monthly fees.",
    questions: ["Which amenities are included in the condo fee?", "Are there planned fee increases or assessments?"] },
  carly: { areas: ["Bedroom", "Primary Bedroom", "Living Room", "Kitchen"], section: "Description", homes: 16, shortlist: 3, photos: 5, calculator: false,
    tendency: "Uses the gallery to screen homes and spends little time on financing tools.", preference: "Four bedrooms is an explicit requirement.",
    questions: ["Are all four bedrooms above grade?", "Can we check the size and layout of the smallest bedroom?"] },
  samantha: { areas: ["Backyard", "Bedroom", "Primary Bedroom"], section: "Schools", homes: 18, shortlist: 4, photos: 5, calculator: false,
    tendency: "Checks school information and outdoor space before requesting a viewing.", preference: "Bedroom layout, usable backyard, and school catchment.",
    questions: ["Which schools currently serve this exact address?", "Is the backyard directly accessible from the main living floor?"] },
};

const PHOTO_GROUPS = [/^kitchen$/i, /^(?:primary bedroom|bedroom|bathroom|ensuite)$/i, /^(?:exterior|backyard|balcony|garage)$/i];

function chooseHomes(buyer: (typeof BUYERS)[number], listings: (ScoredListing & Record<string, unknown>)[], focus: ScoredListing & Record<string, unknown>, count: number) {
  const ranked = [...listings].sort((a, b) => scoreListing(buyer, b) - scoreListing(buyer, a) || String(a.id).localeCompare(String(b.id)));
  const picked: typeof listings = [];
  const seen = new Set<string>();
  for (const listing of [focus, ...ranked]) {
    if (seen.has(String(listing.id)) || picked.length >= count) continue;
    seen.add(String(listing.id));
    picked.push(listing);
  }
  return picked;
}

function photoIndex(photo: SignalPhoto) {
  return Number(/\/(\d+)\.jpe?g$/i.exec(photo.url)?.[1] ?? -1);
}

function choosePhotos(photos: SignalPhoto[], areas: string[], annotated: Set<number>, limit: number) {
  const chosen: SignalPhoto[] = [];
  const seen = new Set<string>();
  const add = (photo: SignalPhoto | undefined) => {
    if (!photo || seen.has(photo.id) || chosen.length >= limit) return;
    seen.add(photo.id);
    chosen.push(photo);
  };
  const best = (pattern: RegExp) => photos.filter((photo) => pattern.test(photo.area))
    .sort((a, b) => Number(annotated.has(photoIndex(a)) === false) - Number(annotated.has(photoIndex(b)) === false) || a.position - b.position)[0];
  for (const pattern of PHOTO_GROUPS) add(best(pattern));
  for (const area of areas) add(best(new RegExp(`^${area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")));
  for (const photo of photos.filter((item) => annotated.has(photoIndex(item)))) add(photo);
  add(photos[0]);
  return chosen;
}

async function annotatedPhotoIndexes() {
  const file = VISION_CACHE_FILE;
  const parsed = await readFile(file, "utf8").then(JSON.parse).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return { version: 0, listings: {} };
  }) as { version: number; listings: Record<string, { photos?: Record<string, { cues?: string[]; garageBays?: number | null }> }> };
  const result = new Map<string, Set<number>>();
  if (parsed.version !== 1) return result;
  for (const [id, listing] of Object.entries(parsed.listings)) {
    const indexes = new Set<number>();
    for (const [index, photo] of Object.entries(listing.photos ?? {})) {
      if (photo.cues?.length || photo.garageBays) indexes.add(Number(index));
    }
    result.set(id, indexes);
  }
  return result;
}

export async function insertEvents(rows: unknown[][]) {
  for (let start = 0; start < rows.length; start += 40) {
    const chunk = rows.slice(start, start + 40);
    const values = chunk.map((_, index) => {
      const base = index * 7;
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4}::jsonb,$${base + 5},$${base + 6},$${base + 7})`;
    });
    await sql(
      `insert into activity_events(user_id, listing_id, event_type, payload, dwell_ms, created_at, event_key)
       values ${values.join(",")}
       on conflict (user_id, event_key) do nothing`,
      chunk.flat(),
    );
  }
}

export async function seedSignals() {
  const key = "buyer_signals_v2";
  if ((await sql("select 1 from app_meta where key = $1", [key])).length) return;
  const listings = await sql<ScoredListing & Record<string, unknown>>("select * from listings order by id");
  if (!listings.length) return;
  await sql("delete from activity_events where event_key like 'seed-signals-v%'");
  const annotations = await annotatedPhotoIndexes();
  const photoContexts = new Map<string, Awaited<ReturnType<typeof captureListing>>>();
  for (const buyer of BUYERS) {
    const plan = PLANS[buyer.id];
    const appointments = await sql<{ id: string; listing_id: string; created_at: string }>(
      "select id, listing_id, created_at from appointments where id = $1 and user_id = $2",
      [`appt-seed-${buyer.id}`, buyer.id],
    );
    const existing = appointments[0];
    const focus = listings.find((listing) => listing.id === existing?.listing_id) ?? listings[0];
    if (!focus) continue;
    const picked = chooseHomes(buyer, listings, focus, plan.homes);
    const appointmentId = `appt-seed-${buyer.id}`;
    const now = existing ? new Date(existing.created_at).getTime() : Date.now();
    const before = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
    const rows: unknown[][] = [];
    let serial = 0;
    const event = (type: string, listing: string | null, payload: object, hours: number, ms: number | null = null) => {
      rows.push([buyer.id, listing, type, JSON.stringify({ ...payload, synthetic: true }), ms, before(hours), `seed-signals-v2-${buyer.id}-${++serial}`]);
    };
    const { query } = buyer.search;
    for (const [index, day] of [60, 40, 22, 7].entries()) {
      const city = index === 1 && buyer.cities[1] ? buyer.cities[1] : buyer.cities[0];
      event("search", null, { query, filters: { status: "active", type: buyer.search.type, city, beds: buyer.search.beds,
        minPrice: String(buyer.budgetLow), maxPrice: String(buyer.search.maxPrice || buyer.budgetHigh) } }, day * 24);
    }
    const evidence = new Map<string, { homes: Set<string>; ms: number }>();
    const visit = async (listing: typeof focus, visitNo: number, hours: number, session: number) => {
      let ctx = photoContexts.get(String(listing.id));
      if (!ctx) {
        ctx = await captureListing(listing);
        photoContexts.set(String(listing.id), ctx);
      }
      const payload = { snapshot_id: ctx.snapshotId, visit_id: `seed-${buyer.id}-${listing.id}-${visitNo}`,
        session_id: `seed-${buyer.id}-week-${session}`, entry_source: visitNo === 1 ? "search" : "watched" };
      event("listing_view", String(listing.id), payload, hours);
      const chosen = choosePhotos(ctx.photos, plan.areas, annotations.get(String(listing.id)) ?? new Set(), Math.max(3, plan.photos));
      const photoMs = Math.min(20_000, Math.max(1_500, Math.floor(buyer.dwellMs / (chosen.length + 1))));
      for (const [index, photo] of chosen.entries()) {
        const offset = hours - (index + 1) * (photoMs + 500) / 3_600_000;
        event("photo_view", String(listing.id), { ...payload, photo_id: photo.id, photo_index: photo.position, surface: "enlarged", action: "open" }, offset + photoMs / 3_600_000);
        event("photo_view", String(listing.id), { ...payload, photo_id: photo.id, photo_index: photo.position, surface: "enlarged", action: "dwell" }, offset, photoMs);
        const area = evidence.get(photo.area) ?? { homes: new Set<string>(), ms: 0 };
        area.homes.add(String(listing.id));
        area.ms += photoMs;
        evidence.set(photo.area, area);
      }
      event("listing_section", String(listing.id), { ...payload, section: plan.section }, hours - 0.04);
      event("listing_dwell", String(listing.id), { ...payload, measurement: "active_visible" }, hours - 0.05, buyer.dwellMs);
    };
    for (const [index, listing] of picked.entries()) {
      const day = 58 - (index / Math.max(1, picked.length - 1)) * 55;
      await visit(listing, 1, day * 24, Math.ceil(day / 7));
      if (index < plan.shortlist) event("favourite", String(listing.id), { saved: true }, day * 24 - 0.2);
    }
    await visit(focus, 2, 24 * 12, 2);
    await visit(focus, 3, 24 * 2, 1);
    if (picked[1]) await visit(picked[1], 2, 24 * 6, 1);
    const payment = monthlyPayment(Number(focus.list_price), buyer.downPaymentPct, buyer.mortgageRate);
    if (plan.calculator) event("mortgage_calc", String(focus.id), { estimated_payment: payment,
      down_payment_pct: buyer.downPaymentPct, rate: buyer.mortgageRate, amortization: 25 }, 10);
    if (!existing) {
      await sql(`insert into appointments (id,user_id,listing_id,preferred_times,notes,contact_email,status,created_at)
        values ($1,$2,$3,$4,$5,$6,'requested',$7) on conflict (id) do nothing`,
        [appointmentId, buyer.id, focus.id, buyer.preferredTimes, buyer.appointmentNotes, `${buyer.id}@demo.sigmaiq.test`, before(0)]);
    }
    event("appointment_request", String(focus.id), { appointment_id: appointmentId }, 0);
    await insertEvents(rows);
    const rankedAreas = [...evidence].sort((a, b) => b[1].ms - a[1].ms);
    const roomEvidence = rankedAreas.slice(0, 3).map(([area, e]) =>
      `${area}: ${Math.round(e.ms / 1000)}s enlarged across ${e.homes.size} ${e.homes.size === 1 ? "home" : "homes"}.`);
    const repeatEvidence = `${focus.address}: opened during the two-month history and revisited twice before booking.`;
    const report: BuyerReportContent = {
      summary: `${buyer.name} requested a viewing of ${focus.address} in ${focus.city} after opening ${picked.length} homes over about two months. ${plan.tendency} At the viewing, confirm: ${plan.preference}`,
      buyer_profile: `${buyer.headline}. The seeded history spans 60 days, with enlarged photos on every opened home.`,
      inferred_budget: { low: buyer.budgetLow, high: buyer.budgetHigh,
        evidence: [`Seeded search range ${buyer.budgetLabel}; not a verified financing limit.`,
          ...(plan.calculator ? [`Estimated principal and interest of ${money(payment)}/month in one calculator scenario.`] : [])] },
      preferences: [{ item: plan.preference, evidence: [`Buyer’s viewing note: ${buyer.appointmentNotes}`, ...roomEvidence] }],
      buyer_tendencies: [{ tendency: plan.tendency, evidence: [repeatEvidence, `Opened ${plan.section} on shortlist visits.`, ...roomEvidence] }],
      neighbourhoods_of_interest: buyer.cities.map((name) => ({ name, evidence: [
        `Area in the demo search criteria; ${picked.filter((l) => l.city === name).length} of the selected demo listings were in this city.`,
      ] })),
      property_types_of_interest: [...new Set(picked.map((l) => l.property_type))].map((type) => ({
        type, evidence: [`${picked.filter((l) => l.property_type === type).length} opened in this demo set.`],
      })),
      urgency: { level: "unknown", rationale: "The viewing request indicates intent for this home; purchase timing is unconfirmed.", evidence: [repeatEvidence] },
      engagement_signals: [{ signal: "Return visits to viewing property", evidence: [repeatEvidence] },
        ...(roomEvidence.length ? [{ signal: "Deliberate gallery inspection", evidence: roomEvidence }] : [])],
      objections_or_concerns: [{ concern: "Items to verify in person, not confirmed objections", evidence: [buyer.appointmentNotes] }],
      activity_timeline: [
        { when: before(60 * 24), what: `Started searching for ${query}.` },
        { when: before(58 * 24), what: `Opened the first of ${picked.length} homes and enlarged its photos.` },
        { when: before(48), what: `Returned to ${focus.address}; reviewed ${plan.section.toLowerCase()}.` },
        { when: before(0), what: "Submitted a viewing request." },
      ],
      likely_questions: plan.questions,
      suggested_talking_points: [{ point: plan.questions[0], evidence: [buyer.appointmentNotes, ...roomEvidence] }],
    };
    await sql(`insert into buyer_reports(id,appointment_id,user_id,listing_id,report_json,model,created_at)
      values ($1,$2,$3,$4,$5::jsonb,'synthetic-seed', $6)
      on conflict (id) do update set report_json = excluded.report_json, model = 'synthetic-seed', created_at = excluded.created_at
      where buyer_reports.model is null or buyer_reports.model = 'synthetic-seed'`,
      [`br-${appointmentId}`, appointmentId, buyer.id, focus.id, JSON.stringify(report), before(0)]);
  }
  await sql("insert into app_meta(key,value) values ($1,'1') on conflict (key) do nothing", [key]);
}

const EXTRA_NOTES: Record<string, [string, string]> = {
  ankit: ["Compare the kitchen connection with the home already booked.", "Checking whether the GO commute is shorter from this address."],
  victor: ["Want a second look at bathroom access before deciding.", "This one may have a simpler path from parking to the unit."],
  koel: ["Comparing primary-suite storage with the Oakville appointment.", "The yard privacy looks different from the street photo."],
  john: ["Want to compare basement access and carrying cost.", "Checking whether this one has a separate entrance."],
  alex: ["The kitchen storage looks tighter than the other condo.", "Comparing the fee and layout with the booked unit."],
  greg: ["Want to see which amenities the fee actually includes.", "This building looked different on a return pass."],
  carly: ["Need to confirm all four bedrooms are above grade.", "Comparing the smallest bedroom with the Ajax home."],
  samantha: ["Want the backyard and bedrooms checked with the kids in mind.", "Comparing the school area with the booked townhouse."],
};

export async function seedAdditionalAppointments() {
  const key = "buyer_appointments_v1";
  if ((await sql("select 1 from app_meta where key = $1", [key])).length) return;
  for (const buyer of BUYERS) {
    const [primary] = await sql<{ id: string; listing_id: string; created_at: string }>(
      "select id, listing_id, created_at from appointments where id = $1 and user_id = $2",
      [`appt-seed-${buyer.id}`, buyer.id],
    );
    if (!primary) continue;
    const others = await sql<{ listing_id: string }>(
      `select listing_id from activity_events
       where user_id = $1 and event_type = 'listing_view' and listing_id is not null and listing_id <> $2
       group by listing_id order by min(created_at), listing_id limit 2`,
      [buyer.id, primary.listing_id],
    );
    const notes = EXTRA_NOTES[buyer.id] ?? ["Second viewing request.", "Third viewing request."];
    for (const [index, listing] of others.entries()) {
      const id = `appt-seed-${buyer.id}-${index + 2}`;
      const createdAt = new Date(new Date(primary.created_at).getTime() - (18 - index * 11) * 86_400_000).toISOString();
      await sql(
        `insert into appointments (id,user_id,listing_id,preferred_times,notes,contact_email,status,created_at)
         values ($1,$2,$3,$4,$5,$6,'requested',$7) on conflict (id) do nothing`,
        [id, buyer.id, listing.listing_id, buyer.preferredTimes, notes[index], `${buyer.id}@demo.sigmaiq.test`, createdAt],
      );
      await sql(
        `insert into activity_events(user_id, listing_id, event_type, payload, created_at, event_key)
         values ($1,$2,'appointment_request',$3::jsonb,$4,$5)
         on conflict (user_id, event_key) do nothing`,
        [buyer.id, listing.listing_id, JSON.stringify({ appointment_id: id, synthetic: true }), createdAt, `seed-appt-${id}`],
      );
    }
  }
  await sql("insert into app_meta(key,value) values ($1,'1') on conflict (key) do nothing", [key]);
}
