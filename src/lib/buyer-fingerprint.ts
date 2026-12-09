import { AMENITY_RADII, type AmenityKind, type ListingAmenities } from "./amenity-signals";
import { describeActivity } from "./activity-timeline";
import { ALIGNMENT_LABELS } from "./appointment-alignment";
import { BUYER_SIGNAL_CATALOG } from "./buyer-signal-catalog";
import { sql } from "./db";
import { money, parseMaybeJson } from "./format";
import { PHOTO_CUE_LABELS, type PhotoCue, type SnapshotFact } from "./measure-buyer-signals";
import { loadNearbyPlaces, loadPhotoCues, measureBuyerAppointments } from "./report-measurements";
import { readSignal } from "./signal-reading";
import type { SignalRow } from "./signal-summary";
import type { BuyerReportContent } from "./types";

/**
 * The buyer "fingerprint": everything SigmaIQ knows about one buyer, written as a plain-text
 * dossier that is placed in front of the chat model. Contact details are left out on purpose,
 * matching how reports are generated.
 */
export type BuyerFingerprint = {
  buyerId: string;
  buyerName: string;
  text: string;
  stats: {
    homes: number;
    returned: number;
    photos: number;
    described: number;
    searches: number;
    sessions: number;
    events: number;
  };
};

type Payload = Record<string, unknown>;
type Visit = { id: string; at: number; session: string; entry: string; snapshot?: string; activeMs: number };
type PhotoStat = { id: string; opens: number; ms: number; visits: Set<string> };
type Home = {
  id: string;
  visits: Map<string, Visit>;
  legacyViews: number;
  firstAt: number;
  lastAt: number;
  activeMs: number;
  snapshots: string[];
  photos: Map<string, PhotoStat>;
  sections: Map<string, number>;
  saves: { at: number; saved: boolean }[];
  calculators: Payload[];
  requested: number[];
  other: Map<string, number>;
};
type Session = { id: string; first: number; last: number; homes: Set<string>; activeMs: number };

const TIME_ZONE = "America/Toronto";
const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

const at = (value: unknown) => new Date(value as string).getTime();
const when = (ms: number) => Number.isFinite(ms) && ms > 0 ? clock.format(new Date(ms)).replace(",", "") : "unknown time";
const day = (ms: number) => when(ms).slice(0, 10);
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const num = (value: unknown) => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clip = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
function dur(ms: number) {
  if (ms < 1000) return ms > 0 ? "under 1 s" : "0 s";
  if (ms < 90_000) return `${Math.round(ms / 1000)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}
function listing(value: Payload | undefined) {
  if (!value) return "an unknown listing";
  const line = [text(value.address), text(value.city)].filter(Boolean).join(", ");
  return line || "an unknown listing";
}

const signalLabels = new Map(BUYER_SIGNAL_CATALOG.flatMap((category) => category.signals.map((signal) => [signal.id, signal.label] as const)));
const nearbyLabels: Record<string, string> = {
  highway: "highway access", big_box: "big-box store", go: "GO station", transit: "transit stop", schools: "school",
  parks: "park", recreation: "recreation centre", grocery: "grocery store", health: "health service",
};

function newHome(id: string, time: number): Home {
  return {
    id, visits: new Map(), legacyViews: 0, firstAt: time, lastAt: time, activeMs: 0, snapshots: [], photos: new Map(),
    sections: new Map(), saves: [], calculators: [], requested: [], other: new Map(),
  };
}

// Legacy raw events from earlier tracking. Reports do not measure from them, so they are left out here too.
const NOISE = new Set(["photo_dwell"]);
const LONG_LISTING_MS = 60_000;
const LONG_PHOTO_TOTAL_MS = 45_000;
const LONG_PHOTO_MS = 15_000;
function photoTotals(home: Home) {
  let total = 0;
  let longest = 0;
  for (const photo of home.photos.values()) {
    total += photo.ms;
    longest = Math.max(longest, photo.ms);
  }
  return { total, longest, count: home.photos.size };
}
/** Same weighting the report uses: a return visit and a long look count for much more than one short visit. */
function attentionWeight(home: Home) {
  const photos = photoTotals(home);
  let weight = 1;
  if (home.visits.size >= 2) weight *= 4;
  if (home.visits.size >= 3) weight *= 2;
  if (home.activeMs >= LONG_LISTING_MS || photos.total >= LONG_PHOTO_TOTAL_MS || photos.longest >= LONG_PHOTO_MS) weight *= 3;
  return weight;
}
function attentionLabel(home: Home) {
  const photos = photoTotals(home);
  const parts: string[] = [];
  if (home.visits.size >= 2) parts.push(`came back (${home.visits.size} separate visits)`);
  if (home.activeMs >= LONG_LISTING_MS) parts.push("spent a minute or more on the page");
  if (photos.total >= LONG_PHOTO_TOTAL_MS || photos.longest >= LONG_PHOTO_MS) parts.push("looked at photos for a long time");
  return parts.length ? parts.join("; ") : "a single short look";
}

export function facts(row: Payload | undefined, snapshot: Payload | undefined) {
  const get = (key: string) => snapshot?.[key] ?? row?.[key] ?? null;
  const parts: string[] = [];
  const type = text(get("property_type"));
  if (type) parts.push(`type ${type}`);
  const price = num(get("list_price"));
  if (price) parts.push(`list price ${money(price)}`);
  const beds = num(get("beds"));
  const baths = num(get("baths"));
  if (beds != null) parts.push(`${beds} bed`);
  if (baths != null) parts.push(`${baths} bath`);
  const sqft = num(get("sqft"));
  if (sqft) parts.push(`${sqft.toLocaleString("en-CA")} sq ft`);
  const lot = text(get("lot_size"));
  if (lot) parts.push(`lot ${lot}`);
  const parking = num(get("parking"));
  if (parking != null) parts.push(`parking ${parking}`);
  const taxes = num(get("taxes"));
  if (taxes) parts.push(`taxes ${money(taxes)}/yr`);
  const fee = num(get("maintenance_fee"));
  if (fee) parts.push(`maintenance fee ${money(fee)}/mo`);
  const built = num(get("year_built"));
  if (built) parts.push(`built ${built}`);
  for (const [key, label] of [["style", "style"], ["basement", "basement"], ["heating", "heating"]] as const) {
    const value = text(get(key));
    if (value) parts.push(`${label} ${value}`);
  }
  const dom = num(get("days_on_market"));
  if (dom != null) parts.push(`${dom} days on market`);
  const status = text(get("status"));
  if (status && status !== "active") parts.push(`status ${status}`);
  return parts.join(" · ");
}

function nearbyLine(lookup: ListingAmenities | undefined) {
  if (!lookup) return "";
  const parts = (Object.keys(AMENITY_RADII) as AmenityKind[]).flatMap((kind) => {
    const match = lookup.nearest[kind];
    if (!match || match.distanceMetres > AMENITY_RADII[kind]) return [];
    const distance = match.distanceMetres < 1000 ? `~${Math.max(10, Math.round(match.distanceMetres / 10) * 10)} m` : `~${(match.distanceMetres / 1000).toFixed(1)} km`;
    return [`${nearbyLabels[kind] ?? kind}: ${match.name} (${distance})`];
  });
  return parts.join("; ");
}

export function describePhoto(cue: PhotoCue | undefined) {
  const visible = [...new Set([
    ...(cue?.cues ?? []).map((id) => PHOTO_CUE_LABELS[id]).filter(Boolean),
    ...(cue?.confirmed ?? []).map((id) => signalLabels.get(id)).filter((label): label is string => !!label),
  ].map((label) => label.toLowerCase()))];
  return { description: cue?.description?.trim() ?? "", visible };
}

export function filterText(payload: Payload) {
  const filters = parseMaybeJson<Payload>(payload.filters, {});
  const parts = Object.entries(filters).flatMap(([key, value]) => {
    const label = text(value) || (typeof value === "number" ? String(value) : "");
    return label && !/^(?:all|any)$/i.test(label) && !(key === "status" && label === "active") ? [`${key}=${label}`] : [];
  });
  const query = text(payload.query);
  if (query) parts.unshift(`text “${query}”`);
  const results = num(payload.result_count);
  return `${parts.length ? parts.join(", ") : "no narrowing filters"}${results != null ? ` → ${results} results` : ""}`;
}

function narrativeLines(report: BuyerReportContent | null, model: string | null) {
  if (!report) return ["No written report has been generated for this buyer yet."];
  const out: string[] = [
    model === "synthetic-seed"
      ? "Demo report written from seeded history. It is an interpretation, not raw observation."
      : "Written by an AI model from the activity log. It is an interpretation, not raw observation; the observations above take priority.",
  ];
  const evidence = (items?: string[]) => (items ?? []).slice(0, 4).map((item) => `    - evidence: ${clip(item, 300)}`);
  if (report.summary) out.push(`Summary: ${clip(report.summary, 900)}`);
  if (report.buyer_profile) out.push(`Profile: ${clip(report.buyer_profile, 600)}`);
  for (const item of report.preferences ?? []) out.push(`- Preference: ${clip(item.item, 300)}`, ...evidence(item.evidence));
  for (const item of report.buyer_tendencies ?? []) out.push(`- Tendency: ${clip(item.tendency, 300)}`, ...evidence(item.evidence));
  for (const item of report.neighbourhoods_of_interest ?? []) out.push(`- Area of interest: ${clip(item.name, 120)}`, ...evidence(item.evidence));
  for (const item of report.property_types_of_interest ?? []) out.push(`- Property type of interest: ${clip(item.type, 120)}`, ...evidence(item.evidence));
  if (report.inferred_budget && (report.inferred_budget.low || report.inferred_budget.high)) {
    out.push(`- Search price range: ${money(report.inferred_budget.low)} to ${money(report.inferred_budget.high)} (from search filters; not a verified financing limit)`, ...evidence(report.inferred_budget.evidence));
  }
  if (report.urgency?.rationale) out.push(`- Urgency (${report.urgency.level}): ${clip(report.urgency.rationale, 400)}`, ...evidence(report.urgency.evidence));
  for (const item of report.engagement_signals ?? []) out.push(`- Engagement: ${clip(item.signal, 300)}`, ...evidence(item.evidence));
  for (const item of report.objections_or_concerns ?? []) out.push(`- Possible concern: ${clip(item.concern, 300)}`, ...evidence(item.evidence));
  for (const item of report.suggested_talking_points ?? []) out.push(`- Suggested talking point: ${clip(item.point, 300)}`, ...evidence(item.evidence));
  if (report.likely_questions?.length) out.push(`Likely buyer questions: ${report.likely_questions.map((q) => clip(q, 200)).join(" | ")}`);
  return out;
}

async function loadReport(buyerId: string) {
  const [row] = await sql<{ report_json: unknown; model: string | null }>(
    `select report_json, model from buyer_reports where user_id = $1
     order by (model is distinct from 'synthetic-seed') desc, created_at desc limit 1`,
    [buyerId],
  );
  return { report: row ? parseMaybeJson<BuyerReportContent | null>(row.report_json, null) : null, model: row?.model ?? null };
}

async function build(buyerId: string, fullHomes: number): Promise<BuyerFingerprint | null> {
  const [user] = await sql<{ id: string; name: string }>("select id, name from users where id = $1", [buyerId]);
  if (!user) return null;

  const events = await sql<SignalRow & { dwell_ms: number | null }>(
    `select id, listing_id, event_type, payload, dwell_ms, created_at
     from activity_events where user_id = $1 order by created_at asc, id asc`,
    [buyerId],
  );
  const appointments = await sql<{ id: string; listing_id: string; preferred_times: string; notes: string | null; created_at: string }>(
    `select id, listing_id, preferred_times, notes, created_at from appointments where user_id = $1 order by created_at asc, id asc`,
    [buyerId],
  );
  const favourites = await sql<{ listing_id: string; created_at: string }>(
    "select listing_id, created_at from favourites where user_id = $1 order by created_at asc",
    [buyerId],
  );

  const homes = new Map<string, Home>();
  const sessions = new Map<string, Session>();
  const shown = new Map<string, number>();
  const searches: { at: number; payload: Payload }[] = [];
  const tally = new Map<string, number>();
  const snapshotIds = new Set<string>();
  const home = (id: string, time: number) => {
    let item = homes.get(id);
    if (!item) homes.set(id, item = newHome(id, time));
    item.firstAt = Math.min(item.firstAt, time);
    item.lastAt = Math.max(item.lastAt, time);
    return item;
  };

  for (const event of events) {
    const time = at(event.created_at);
    const payload = parseMaybeJson<Payload>(event.payload, {});
    tally.set(event.event_type, (tally.get(event.event_type) ?? 0) + 1);
    if (event.event_type === "search") searches.push({ at: time, payload });
    if (event.event_type === "listing_exposure" && Array.isArray(payload.listing_ids)) {
      for (const id of payload.listing_ids) if (typeof id === "string") shown.set(id, (shown.get(id) ?? 0) + 1);
    }
    if (typeof payload.snapshot_id === "string") snapshotIds.add(payload.snapshot_id);
    if (!event.listing_id || event.event_type === "listing_exposure") continue;

    const item = home(event.listing_id, time);
    const sessionId = text(payload.session_id);
    const visitId = text(payload.visit_id);
    const snapshot = text(payload.snapshot_id);
    if (snapshot && !item.snapshots.includes(snapshot)) item.snapshots.push(snapshot);
    const visit = () => {
      if (!visitId) return undefined;
      let current = item.visits.get(visitId);
      if (!current) item.visits.set(visitId, current = { id: visitId, at: time, session: sessionId, entry: text(payload.entry_source) || "unspecified", snapshot: snapshot || undefined, activeMs: 0 });
      return current;
    };
    const active = event.event_type === "listing_dwell" && payload.measurement === "active_visible" ? event.dwell_ms ?? 0 : 0;

    switch (event.event_type) {
      case "listing_view":
        if (visitId) visit();
        else item.legacyViews++;
        break;
      case "listing_dwell":
        if (active) {
          item.activeMs += active;
          const current = visit();
          if (current) current.activeMs += active;
        }
        break;
      case "photo_view": {
        const photoId = text(payload.photo_id);
        if (photoId && payload.surface === "enlarged") {
          const stat = item.photos.get(photoId) ?? { id: photoId, opens: 0, ms: 0, visits: new Set<string>() };
          if (payload.action === "open") stat.opens++;
          if (payload.action === "dwell") stat.ms += event.dwell_ms ?? 0;
          if (visitId) stat.visits.add(visitId);
          item.photos.set(photoId, stat);
        }
        break;
      }
      case "listing_section": {
        const section = text(payload.section);
        if (section) item.sections.set(section, (item.sections.get(section) ?? 0) + 1);
        break;
      }
      case "favourite":
        item.saves.push({ at: time, saved: typeof payload.saved === "boolean" ? payload.saved : payload.action !== "remove" });
        break;
      case "mortgage_calc":
        item.calculators.push({ ...payload, at: time });
        break;
      case "appointment_request":
        item.requested.push(time);
        break;
      default:
        item.other.set(event.event_type, (item.other.get(event.event_type) ?? 0) + 1);
    }

    if (sessionId && ["listing_view", "listing_dwell", "photo_view", "listing_section"].includes(event.event_type)) {
      const session = sessions.get(sessionId) ?? { id: sessionId, first: time, last: time, homes: new Set<string>(), activeMs: 0 };
      session.first = Math.min(session.first, time);
      session.last = Math.max(session.last, time);
      session.homes.add(event.listing_id);
      session.activeMs += active;
      sessions.set(sessionId, session);
    }
  }
  for (const item of homes.values()) for (const visit of item.visits.values()) if (visit.snapshot) snapshotIds.add(visit.snapshot);

  const listingIds = new Set<string>([...homes.keys(), ...shown.keys(), ...appointments.map((a) => a.listing_id), ...favourites.map((f) => f.listing_id)]);
  const rows = listingIds.size ? await sql<Payload>(
    `select id, mls_number, status, address, city, neighbourhood, property_type, list_price, beds, baths, parking, sqft,
            lot_size, taxes, maintenance_fee, days_on_market, listed_at, year_built, style, basement, heating, description, features
     from listings where id = any($1::text[])`,
    [[...listingIds]],
  ) : [];
  const rowById = new Map(rows.map((row) => [String(row.id), row]));
  const snapshots = snapshotIds.size ? await sql<SnapshotFact>(
    "select id, listing_id, content from listing_snapshots where id = any($1::text[])",
    [[...snapshotIds]],
  ) : [];
  const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, parseMaybeJson<Payload>(snapshot.content, {})]));
  const [cues, places, { report, model }] = await Promise.all([loadPhotoCues(), loadNearbyPlaces(), loadReport(buyerId)]);
  const measured = appointments.length
    ? await measureBuyerAppointments(buyerId, appointments.map((a) => ({ id: a.id, listingId: a.listing_id }))).catch(() => undefined)
    : undefined;

  const sessionOrder = [...sessions.values()].sort((a, b) => a.first - b.first);
  const sessionLabel = new Map(sessionOrder.map((session, index) => [session.id, `S${index + 1}`]));
  const engaged = [...homes.values()].filter((item) => item.visits.size || item.legacyViews || item.activeMs || item.photos.size || item.saves.length || item.calculators.length || item.requested.length);
  const ranked = [...engaged].sort((a, b) => attentionWeight(b) - attentionWeight(a) || photoTotals(b).total - photoTotals(a).total || b.activeMs - a.activeMs || b.lastAt - a.lastAt);
  const savedNow = new Set(favourites.map((f) => f.listing_id));
  const label = (id: string) => listing(rowById.get(id));

  const first = events.length ? at(events[0].created_at) : 0;
  const last = events.length ? at(events.at(-1)!.created_at) : 0;
  const totalActive = engaged.reduce((sum, item) => sum + item.activeMs, 0);
  const allPhotos = new Set(engaged.flatMap((item) => [...item.photos.keys()]));
  const enlargedMs = engaged.reduce((sum, item) => sum + photoTotals(item).total, 0);
  const returned = engaged.filter((item) => item.visits.size >= 2).length;
  const describedPhotos = [...allPhotos].filter((id) => cues.get(id)?.description?.trim()).length;

  const out: string[] = [];
  out.push(
    `# BUYER FINGERPRINT: ${user.name}`,
    `Source: SigmaIQ activity log. Times are ${TIME_ZONE}. Contact details are intentionally not included.`,
    "Legend: a *visit* is one separate trip to a listing page (page refreshes are not counted). *Active time* is time the page was in front of the buyer, paused when the tab is hidden or idle. *Enlarged photo time* is time the buyer had one photo open large.",
    "",
    "## 1. Coverage",
    `- Activity window: ${when(first)} to ${when(last)} (${events.length} logged events)`,
    `- Homes opened: ${engaged.length}; homes returned to (2+ visits): ${returned}; browsing sessions: ${sessionOrder.length}`,
    `- Searches: ${searches.length}; calculator runs: ${engaged.reduce((n, item) => n + item.calculators.length, 0)}; homes currently saved: ${savedNow.size}; viewing requests: ${appointments.length}`,
    `- Total active time on listing pages: ${dur(totalActive)}; distinct photos enlarged: ${allPhotos.size} (${dur(enlargedMs)} in total, ${describedPhotos} with a stored description)`,
    `- Other logged actions: ${[...tally].filter(([type]) => !NOISE.has(type) && !["listing_view", "listing_dwell", "photo_view", "listing_exposure", "search", "favourite", "mortgage_calc", "appointment_request", "listing_section"].includes(type)).map(([type, n]) => `${type.replace(/_/g, " ")} ×${n}`).join(", ") || "none"}`,
    `- Result pages that showed homes: ${tally.get("listing_exposure") ?? 0}; homes shown in results but never opened: ${[...shown.keys()].filter((id) => !homes.get(id)).length}`,
  );
  if (measured?.measured_signals.cadence) out.push(`- Visit rhythm (measured): ${measured.measured_signals.cadence}`);

  out.push("", "## 2. Viewing requests");
  if (!appointments.length) out.push("- None.");
  appointments.forEach((appointment, index) => {
    const alignment = measured?.alignments[appointment.id];
    out.push(
      `- Request ${index + 1}: ${label(appointment.listing_id)}${rowById.get(appointment.listing_id) ? ` (list price ${money(num(rowById.get(appointment.listing_id)!.list_price))})` : ""}`
      + ` · requested ${when(at(appointment.created_at))} · preferred times: ${text(appointment.preferred_times) || "not given"}`
      + ` · buyer's note: ${text(appointment.notes) ? `“${clip(text(appointment.notes), 500)}”` : "none"}`
      + (homes.get(appointment.listing_id) && ranked.includes(homes.get(appointment.listing_id)!) ? " · full dossier below" : ""),
    );
    if (alignment) {
      out.push(`    - Fit with the buyer's search habits: ${ALIGNMENT_LABELS[alignment.status] ?? alignment.status}`);
      for (const item of alignment.evidence ?? []) out.push(`    - ${item.label} ${item.matches ? "matches" : "differs"}: ${clip(item.detail, 300)}`);
      if (alignment.photoOverlap) out.push(`    - ${clip(alignment.photoOverlap, 300)}`);
    }
  });

  out.push("", "## 3. Search history (oldest first)");
  const shownSearches = searches.slice(-120);
  if (searches.length > shownSearches.length) out.push(`(${searches.length - shownSearches.length} older searches omitted)`);
  if (!searches.length) out.push("- None recorded.");
  shownSearches.forEach((search, index) => out.push(`- ${when(search.at)}: ${filterText(search.payload)}${index === shownSearches.length - 1 ? " (latest)" : ""}`));

  const calcs = engaged.flatMap((item) => item.calculators.map((c) => ({ item, c }))).sort((a, b) => Number(a.c.at) - Number(b.c.at));
  out.push("", "## 4. Mortgage calculator runs");
  if (!calcs.length) out.push("- None.");
  for (const { item, c } of calcs) {
    const parts = [
      num(c.price) ? `price ${money(num(c.price))}` : "",
      num(c.down_payment_pct) != null ? `down payment ${num(c.down_payment_pct)}%` : "",
      num(c.rate) != null ? `rate ${num(c.rate)}%` : "",
      num(c.amortization) ? `${num(c.amortization)}-year amortization` : "",
      num(c.estimated_payment) ? `estimated payment ${money(num(c.estimated_payment))}/mo` : "",
    ].filter(Boolean);
    out.push(`- ${when(Number(c.at))} on ${label(item.id)}: ${parts.join(", ") || "no details"}`);
  }

  out.push("", "## 5. Saved (watched) homes");
  if (!favourites.length) out.push("- None currently saved.");
  for (const favourite of favourites) out.push(`- ${label(favourite.listing_id)} (saved ${when(at(favourite.created_at))})`);

  out.push("", "## 6. Browsing sessions");
  if (!sessionOrder.length) out.push("- No session-tracked activity.");
  for (const session of sessionOrder) {
    out.push(`- ${sessionLabel.get(session.id)}: ${when(session.first)}, ${plural(session.homes.size, "home")} opened, ${dur(session.activeMs)} active on listing pages`);
  }

  // Rankings are added up here so the model reads totals instead of doing arithmetic across dossiers.
  const photoRows = ranked.flatMap((item) => {
    const gallery = item.snapshots.flatMap((id) => parseMaybeJson<{ id: string; area: string; position: number }[]>(snapshotById.get(id)?.photos, []));
    return [...item.photos.values()].map((stat) => {
      const info = gallery.find((photo) => photo.id === stat.id);
      return { item, stat, area: info?.area && info.area !== "Unknown" ? info.area : "Unlabeled", position: info?.position };
    });
  });
  const name = (item: Home) => listing(snapshotById.get(item.snapshots.at(-1) ?? "") ?? rowById.get(item.id));
  out.push("", "## 7. Quick rankings (totals calculated from the dossiers below)");
  const repeaters = ranked.filter((item) => item.visits.size >= 2).sort((a, b) => b.visits.size - a.visits.size || b.activeMs - a.activeMs);
  out.push(`Homes visited more than once (${repeaters.length}):`);
  if (!repeaters.length) out.push("- None.");
  for (const item of repeaters) {
    const times = [...item.visits.values()].sort((a, b) => a.at - b.at);
    out.push(`- ${name(item)}: ${item.visits.size} visits (${times.map((visit) => day(visit.at)).join(", ")}); ${dur(item.activeMs)} active on the page in total; ${plural(photoTotals(item).count, "photo")} enlarged for ${dur(photoTotals(item).total)}`);
  }
  const byPage = [...engaged].filter((item) => item.activeMs).sort((a, b) => b.activeMs - a.activeMs).slice(0, 8);
  out.push("Longest total active time on the listing page:");
  for (const item of byPage) out.push(`- ${name(item)}: ${dur(item.activeMs)} across ${plural(Math.max(1, item.visits.size), "visit")}`);
  const byPhotos = [...engaged].filter((item) => photoTotals(item).total).sort((a, b) => photoTotals(b).total - photoTotals(a).total).slice(0, 8);
  out.push("Most total time with photos enlarged:");
  for (const item of byPhotos) out.push(`- ${name(item)}: ${dur(photoTotals(item).total)} across ${plural(photoTotals(item).count, "photo")}`);
  const topPhotos = [...photoRows].sort((a, b) => b.stat.ms - a.stat.ms || b.stat.opens - a.stat.opens).slice(0, 15);
  out.push("Individual photos with the longest enlarged time:");
  for (const row of topPhotos) {
    const { description, visible } = describePhoto(cues.get(row.stat.id));
    out.push(`- ${name(row.item)} · ${row.area}: ${dur(row.stat.ms)} over ${plural(row.stat.opens, "open")}${visible.length ? ` · features visible: ${visible.join(", ")}` : ""}${description ? ` · shows: “${clip(description, 200)}”` : ""}`);
  }
  const rooms = new Map<string, { ms: number; photos: number; homes: Set<string> }>();
  for (const row of photoRows) {
    const key = row.area.toLowerCase();
    const room = rooms.get(key) ?? { ms: 0, photos: 0, homes: new Set<string>() };
    room.ms += row.stat.ms;
    room.photos++;
    room.homes.add(row.item.id);
    rooms.set(key, room);
  }
  out.push("Rooms and areas by total enlarged-photo time across all homes:");
  if (!rooms.size) out.push("- No photos were enlarged.");
  for (const [area, room] of [...rooms].sort((a, b) => b[1].ms - a[1].ms).slice(0, 12)) {
    out.push(`- ${area.replace(/^./, (c) => c.toUpperCase())}: ${dur(room.ms)} across ${plural(room.photos, "photo")} in ${plural(room.homes.size, "home")}`);
  }

  out.push("", `## 8. Home dossiers (${engaged.length} homes, most attention first; the first ${Math.min(fullHomes, engaged.length)} are in full detail)`);
  out.push("Attention ranking weighs return visits and long looks far above a single short visit.");
  ranked.forEach((item, index) => {
    const row = rowById.get(item.id);
    const snapshotList = item.snapshots.map((id) => snapshotById.get(id)).filter((s): s is Payload => !!s);
    const latest = snapshotList.at(-1);
    const photos = photoTotals(item);
    const visits = [...item.visits.values()].sort((a, b) => a.at - b.at);
    const heading = `${listing(latest ?? row)}${text(latest?.neighbourhood ?? row?.neighbourhood) ? ` (${text(latest?.neighbourhood ?? row?.neighbourhood)})` : ""}`;
    if (index >= fullHomes) {
      out.push(`- ${heading} · ${facts(row, latest)} · ${plural(Math.max(item.visits.size, item.legacyViews ? 1 : 0), "visit")}, ${dur(item.activeMs)} on page, ${plural(photos.count, "photo")} enlarged (${dur(photos.total)})${savedNow.has(item.id) ? " · saved" : ""}`);
      return;
    }
    out.push("", `### ${heading}`);
    out.push(`Attention #${index + 1} of ${engaged.length}: ${attentionLabel(item)}.`);
    const factLine = facts(row, latest);
    if (factLine) out.push(`Listing facts (as the buyer saw them): ${factLine}`);
    const prices = [...new Set(snapshotList.map((s) => num(s.list_price)).filter((p): p is number => !!p))];
    if (prices.length > 1) out.push(`Asking price differed between visits: ${prices.map((p) => money(p)).join(" → ")}`);
    const features = (Array.isArray(latest?.features) ? latest.features : Array.isArray(row?.features) ? row.features as unknown[] : []).filter((f): f is string => typeof f === "string");
    if (features.length) out.push(`Listed features: ${features.slice(0, 25).join(", ")}`);
    const nearby = nearbyLine(places.get(item.id));
    if (nearby) out.push(`Mapped nearby places (straight-line, OpenStreetMap): ${nearby}`);

    out.push(
      `Engagement: ${item.visits.size ? plural(item.visits.size, "separate visit") : `${plural(item.legacyViews, "older view")} (no visit detail)`}`
      + `${item.visits.size ? ` between ${day(visits[0].at)} and ${day(visits.at(-1)!.at)}` : ""}; ${dur(item.activeMs)} active on the page in total`
      + `; ${plural(photos.count, "photo")} enlarged for ${dur(photos.total)} in total`
      + `${savedNow.has(item.id) ? "; currently saved" : item.saves.length ? "; was saved then removed" : "; not saved"}`
      + `${item.requested.length ? `; viewing requested ${when(item.requested[0])}` : ""}.`,
    );
    visits.forEach((visit, visitIndex) => {
      const gap = visitIndex ? Math.round((visit.at - visits[visitIndex - 1].at) / 86_400_000) : null;
      out.push(`- Visit ${visitIndex + 1}: ${when(visit.at)}${gap != null ? ` (${gap === 0 ? "same day as" : `${plural(gap, "day")} after`} the previous visit)` : ""} · session ${sessionLabel.get(visit.session) ?? "unknown"} · came from ${visit.entry} · ${dur(visit.activeMs)} active`);
    });
    if (item.sections.size) out.push(`Sections reviewed: ${[...item.sections].map(([name, n]) => `${name}${n > 1 ? ` ×${n}` : ""}`).join(", ")}`);
    for (const c of item.calculators) out.push(`Calculator run: ${when(Number(c.at))}, ${num(c.price) ? `price ${money(num(c.price))}, ` : ""}${num(c.down_payment_pct) != null ? `${num(c.down_payment_pct)}% down, ` : ""}${num(c.rate) != null ? `${num(c.rate)}% rate, ` : ""}${num(c.estimated_payment) ? `${money(num(c.estimated_payment))}/mo` : "payment not recorded"}`);
    const others = [...item.other].filter(([type]) => !NOISE.has(type));
    if (others.length) out.push(`Other actions: ${others.map(([type, n]) => `${type.replace(/_/g, " ")} ×${n}`).join(", ")}`);

    if (item.photos.size) {
      const galleryCount = Math.max(0, ...snapshotList.map((s) => parseMaybeJson<unknown[]>(s.photos, []).length));
      out.push(`Photos the buyer enlarged${galleryCount ? ` (${item.photos.size} of ${galleryCount})` : ""}, longest first:`);
      const ordinal = new Map(visits.map((visit, visitIndex) => [visit.id, visitIndex + 1]));
      for (const stat of [...item.photos.values()].sort((a, b) => b.ms - a.ms || b.opens - a.opens)) {
        const info = snapshotList.flatMap((s) => parseMaybeJson<{ id: string; area: string; position: number }[]>(s.photos, [])).find((p) => p.id === stat.id);
        const { description, visible } = describePhoto(cues.get(stat.id));
        const seenOn = [...stat.visits].map((id) => ordinal.get(id)).filter((n): n is number => !!n).sort((a, b) => a - b);
        out.push(
          `- ${info?.area && info.area !== "Unknown" ? info.area : "Unlabeled photo"}${info ? ` (gallery position ${info.position + 1})` : ""}: ${dur(stat.ms)} over ${plural(stat.opens, "open")}`
          + `${seenOn.length ? `, during ${seenOn.length === 1 ? "visit" : "visits"} ${seenOn.join(", ")}` : ""}`
          + `${visible.length ? ` · features visible: ${visible.join(", ")}` : ""}`
          + ` · what the photo shows: ${description ? `“${clip(description, 600)}”` : "no description stored yet"}`,
        );
      }
    } else {
      out.push("Photos the buyer enlarged: none.");
    }
    // Some scraped descriptions carry structured-data fields after the prose; keep only the prose.
    const description = text(latest?.description ?? row?.description).split(/"\s*,\s*"(?:sku|category|offers|url|image|@type)"/)[0];
    if (description) out.push(`Listing description: “${clip(description, 1100)}”`);
  });

  const unopened = [...shown].filter(([id]) => !homes.get(id)).sort((a, b) => b[1] - a[1]);
  out.push("", "## 9. Shown in search results but never opened");
  if (!unopened.length) out.push("- None.");
  for (const [id, count] of unopened.slice(0, 40)) {
    const row = rowById.get(id);
    out.push(`- ${label(id)}${row ? ` · ${[text(row.property_type), num(row.list_price) ? money(num(row.list_price)) : "", num(row.beds) != null ? `${num(row.beds)} bed` : ""].filter(Boolean).join(" · ")}` : ""} · shown ${plural(count, "time")}`);
  }
  if (unopened.length > 40) out.push(`(${unopened.length - 40} more not listed)`);

  out.push("", "## 10. Measured buyer signals (SigmaIQ's own readings across all opened homes)");
  out.push("Each reading says what the data shows, followed by how it was worked out. A missing reading means there was not enough data, not that the buyer lacks the preference.");
  if (!measured?.measured_signals.results.length) out.push("- Not available.");
  else {
    const values = new Map(measured.measured_signals.results.map((signal) => [signal.id, signal.value]));
    for (const category of BUYER_SIGNAL_CATALOG) {
      out.push(`### ${category.title}`);
      for (const signal of category.signals) {
        const reading = readSignal(signal.id, values.get(signal.id));
        out.push(reading.preference
          ? `- ${signal.label}: ${reading.preference.replace(/\n/g, "; ")}${reading.steps.length ? ` (how: ${reading.steps.join(" ")})` : ""}`
          : `- ${signal.label}: not enough data`);
      }
    }
  }

  out.push("", "## 11. Written report (interpretation)");
  out.push(...narrativeLines(report, model));

  const timeline = events.flatMap((event) => {
    if (["photo_view", "listing_section", "listing_dwell", "listing_exposure", "map_explore"].includes(event.event_type)) return [];
    const row = event.listing_id ? rowById.get(event.listing_id) : undefined;
    const line = describeActivity({ event_type: event.event_type, payload: event.payload, address: row ? text(row.address) : null, city: row ? text(row.city) : null });
    return line ? [`- ${when(at(event.created_at))}: ${line}`] : [];
  });
  out.push("", "## 12. Activity timeline (searches, opens, saves, calculator, requests; oldest first)");
  if (timeline.length > 200) out.push(`(${timeline.length - 200} older entries omitted)`);
  out.push(...timeline.slice(-200));

  return {
    buyerId,
    buyerName: user.name,
    text: out.join("\n"),
    stats: {
      homes: engaged.length, returned, photos: allPhotos.size, described: describedPhotos,
      searches: searches.length, sessions: sessionOrder.length, events: events.length,
    },
  };
}

const cache = new Map<string, BuyerFingerprint>();
const MAX_CHARS = 300_000;

export async function getBuyerFingerprint(buyerId: string) {
  const [stamp] = await sql<Record<string, string | number | null>>(
    `select
       (select coalesce(max(id), 0)::int from activity_events where user_id = $1) as events,
       (select count(*)::int from favourites where user_id = $1) as favourites,
       (select count(*)::int from appointments where user_id = $1) as appointments,
       (select coalesce(max(created_at)::text, '') from buyer_reports where user_id = $1) as reports,
       (select count(*)::int from listing_photo_notes) as notes`,
    [buyerId],
  );
  const key = `${buyerId}:${Object.values(stamp ?? {}).join(":")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let fingerprint = await build(buyerId, 40);
  for (const homes of [25, 15, 8]) {
    if (!fingerprint || fingerprint.text.length <= MAX_CHARS) break;
    fingerprint = await build(buyerId, homes);
  }
  if (!fingerprint) return null;
  for (const existing of cache.keys()) if (existing.startsWith(`${buyerId}:`)) cache.delete(existing);
  if (cache.size >= 24) cache.delete(cache.keys().next().value!);
  cache.set(key, fingerprint);
  return fingerprint;
}
