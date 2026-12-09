import { describeActivity } from "./activity-timeline";
import { describePhoto, facts, filterText } from "./buyer-fingerprint";
import { sql } from "./db";
import { money, parseMaybeJson } from "./format";
import type { SnapshotFact } from "./measure-buyer-signals";
import { loadPhotoCues } from "./report-measurements";

/**
 * The full, structured activity record for one buyer, newest first. It is what the agent sees in the
 * collapsible "Activity timeline" under the report: every visit with how long it lasted, every photo
 * enlarged with what it shows and for how long, and every search and action.
 */
export type LogListing = {
  id: string;
  address: string;
  city: string;
  neighbourhood: string;
  price: number | null;
  facts: string;
  features: string[];
  description: string;
};
export type LogPhoto = {
  id: string;
  area: string;
  position: number | null;
  url: string | null;
  description: string;
  visible: string[];
  opens: number;
  ms: number;
};
export type LogEntry =
  | { kind: "search"; at: string; text: string; filters: string; results: number | null }
  | {
      kind: "visit"; at: string; listingId: string; visitNumber: number; visitCount: number; entry: string;
      activeMs: number; photoMs: number; photos: LogPhoto[]; sections: string[];
    }
  | { kind: "action"; at: string; action: string; text: string; listingId: string | null; detail: string };
export type BuyerActivityLog = {
  buyer: string;
  totals: { events: number; visits: number; homes: number; searches: number; photos: number; activeMs: number; photoMs: number };
  listings: Record<string, LogListing>;
  entries: LogEntry[];
};

type Payload = Record<string, unknown>;
type Row = { id: number; listing_id: string | null; event_type: string; payload: unknown; dwell_ms: number | null; created_at: string };
type Visit = {
  key: string; listingId: string; at: number; entry: string; snapshot: string; activeMs: number;
  photos: Map<string, { opens: number; ms: number }>; sections: Set<string>;
};
type GalleryPhoto = { id: string; area?: string; position?: number; url?: string };

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const num = (value: unknown) => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
// Some scraped descriptions carry structured-data fields after the prose; keep only the prose.
const prose = (value: unknown) => text(value).split(/"\s*,\s*"(?:sku|category|offers|url|image|@type)"/)[0];
const STANDALONE = new Set(["favourite", "mortgage_calc", "appointment_request", "sold_price_lookup", "compare"]);
const VISIT_EVENTS = new Set(["listing_view", "listing_dwell", "photo_view", "listing_section"]);

export async function getBuyerActivityLog(buyerId: string): Promise<BuyerActivityLog | null> {
  const [user] = await sql<{ id: string; name: string }>("select id, name from users where id = $1", [buyerId]);
  if (!user) return null;
  const events = await sql<Row>(
    `select id, listing_id, event_type, payload, dwell_ms, created_at
     from activity_events where user_id = $1 order by created_at asc, id asc`,
    [buyerId],
  );

  const visits = new Map<string, Visit>();
  const standalone: { event: Row; payload: Payload }[] = [];
  const searches: { event: Row; payload: Payload }[] = [];
  const listingIds = new Set<string>();
  const snapshotIds = new Set<string>();

  for (const event of events) {
    const payload = parseMaybeJson<Payload>(event.payload, {});
    const time = new Date(event.created_at).getTime();
    if (event.event_type === "search") { searches.push({ event, payload }); continue; }
    if (!event.listing_id) continue;
    if (STANDALONE.has(event.event_type)) {
      standalone.push({ event, payload });
      listingIds.add(event.listing_id);
      continue;
    }
    if (!VISIT_EVENTS.has(event.event_type)) continue;
    listingIds.add(event.listing_id);
    // Older events have no visit id; they are grouped per home per day instead.
    const key = `${event.listing_id}|${text(payload.visit_id) || `day-${new Date(time).toISOString().slice(0, 10)}`}`;
    let visit = visits.get(key);
    if (!visit) {
      visits.set(key, visit = {
        key, listingId: event.listing_id, at: time, entry: text(payload.entry_source), snapshot: text(payload.snapshot_id),
        activeMs: 0, photos: new Map(), sections: new Set(),
      });
    }
    visit.at = Math.min(visit.at, time);
    if (!visit.snapshot) visit.snapshot = text(payload.snapshot_id);
    if (!visit.entry) visit.entry = text(payload.entry_source);
    if (visit.snapshot) snapshotIds.add(visit.snapshot);

    if (event.event_type === "listing_dwell" && payload.measurement === "active_visible") visit.activeMs += event.dwell_ms ?? 0;
    if (event.event_type === "listing_section" && text(payload.section)) visit.sections.add(text(payload.section));
    if (event.event_type === "photo_view" && payload.surface === "enlarged" && text(payload.photo_id)) {
      const photoId = text(payload.photo_id);
      const stat = visit.photos.get(photoId) ?? { opens: 0, ms: 0 };
      if (payload.action === "open") stat.opens++;
      if (payload.action === "dwell") stat.ms += event.dwell_ms ?? 0;
      visit.photos.set(photoId, stat);
    }
  }

  const rows = listingIds.size ? await sql<Payload>(
    `select id, status, address, city, neighbourhood, property_type, list_price, beds, baths, parking, sqft,
            lot_size, taxes, maintenance_fee, days_on_market, year_built, style, basement, heating, description, features
     from listings where id = any($1::text[])`,
    [[...listingIds]],
  ) : [];
  const rowById = new Map(rows.map((row) => [String(row.id), row]));
  const snapshots = snapshotIds.size ? await sql<SnapshotFact>(
    "select id, listing_id, content from listing_snapshots where id = any($1::text[])",
    [[...snapshotIds]],
  ) : [];
  const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, parseMaybeJson<Payload>(snapshot.content, {})]));
  const cues = await loadPhotoCues();

  // Describe each listing once, as the buyer saw it on their latest visit.
  const listings: Record<string, LogListing> = {};
  const latestSnapshot = new Map<string, string>();
  for (const visit of [...visits.values()].sort((a, b) => a.at - b.at)) if (visit.snapshot) latestSnapshot.set(visit.listingId, visit.snapshot);
  for (const id of listingIds) {
    const row = rowById.get(id);
    const snapshot = snapshotById.get(latestSnapshot.get(id) ?? "");
    const pick = (key: string) => snapshot?.[key] ?? row?.[key];
    const features = pick("features");
    listings[id] = {
      id,
      address: text(pick("address")) || "Unknown listing",
      city: text(pick("city")),
      neighbourhood: text(pick("neighbourhood")),
      price: num(pick("list_price")),
      facts: facts(row, snapshot),
      features: (Array.isArray(features) ? features : parseMaybeJson<unknown[]>(features, [])).filter((f): f is string => typeof f === "string").slice(0, 25),
      description: prose(pick("description")),
    };
  }

  const order = new Map<string, Visit[]>();
  for (const visit of [...visits.values()].sort((a, b) => a.at - b.at)) order.set(visit.listingId, [...(order.get(visit.listingId) ?? []), visit]);

  const entries: (LogEntry & { time: number })[] = [];
  let photoTotal = 0;
  let activeTotal = 0;
  const distinctPhotos = new Set<string>();
  for (const [listingId, list] of order) {
    list.forEach((visit, index) => {
      const gallery = parseMaybeJson<GalleryPhoto[]>(snapshotById.get(visit.snapshot)?.photos, []);
      const photos: LogPhoto[] = [...visit.photos].map(([id, stat]) => {
        const info = gallery.find((photo) => photo.id === id);
        const { description, visible } = describePhoto(cues.get(id));
        distinctPhotos.add(id);
        return {
          id, area: info?.area && info.area !== "Unknown" ? info.area : "Unlabeled photo",
          position: typeof info?.position === "number" ? info.position + 1 : null,
          url: info?.url ?? null, description, visible, opens: stat.opens, ms: stat.ms,
        };
      }).sort((a, b) => b.ms - a.ms || b.opens - a.opens);
      const photoMs = photos.reduce((sum, photo) => sum + photo.ms, 0);
      photoTotal += photoMs;
      activeTotal += visit.activeMs;
      entries.push({
        kind: "visit", at: new Date(visit.at).toISOString(), time: visit.at, listingId, visitNumber: index + 1, visitCount: list.length,
        entry: visit.entry, activeMs: visit.activeMs, photoMs, photos, sections: [...visit.sections],
      });
    });
  }

  for (const { event, payload } of searches) {
    const time = new Date(event.created_at).getTime();
    entries.push({
      kind: "search", at: new Date(time).toISOString(), time,
      text: describeActivity({ event_type: "search", payload }) ?? "Searched", filters: filterText(payload), results: num(payload.result_count),
    });
  }
  for (const { event, payload } of standalone) {
    const listing = listings[event.listing_id!];
    const line = describeActivity({ event_type: event.event_type, payload, address: listing?.address, city: listing?.city });
    if (!line) continue;
    const time = new Date(event.created_at).getTime();
    const detail = event.event_type === "mortgage_calc"
      ? [
          num(payload.price) ? `price ${money(num(payload.price))}` : "",
          num(payload.down_payment_pct) != null ? `${num(payload.down_payment_pct)}% down` : "",
          num(payload.rate) != null ? `${num(payload.rate)}% rate` : "",
          num(payload.amortization) ? `${num(payload.amortization)}-year amortization` : "",
          num(payload.estimated_payment) ? `${money(num(payload.estimated_payment))}/mo` : "",
        ].filter(Boolean).join(" · ")
      : event.event_type === "appointment_request" ? text(payload.notes) : "";
    entries.push({ kind: "action", at: new Date(time).toISOString(), time, action: event.event_type, text: line, listingId: event.listing_id, detail });
  }

  entries.sort((a, b) => b.time - a.time);
  return {
    buyer: user.name,
    totals: {
      events: events.length, visits: visits.size, homes: order.size, searches: searches.length,
      photos: distinctPhotos.size, activeMs: activeTotal, photoMs: photoTotal,
    },
    listings,
    entries: entries.map((entry) => {
      const { time, ...rest } = entry;
      void time;
      return rest as LogEntry;
    }),
  };
}
