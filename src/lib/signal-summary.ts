import { parseMaybeJson } from "./format";

export type SignalRow = {
  id: number;
  listing_id: string | null;
  event_type: string;
  payload: unknown;
  dwell_ms: number | null;
  created_at: string;
};

export function summarizeSignals(rows: SignalRow[]) {
  const homes = new Map<string, {
    visits: Set<string>; sessions: Set<string>; days: Set<string>; snapshots: Set<string>;
    active_ms: number; legacy_views: number; watched: boolean | null; exposed: boolean;
    photos: Map<string, { active_ms: number; opens: number; snapshot_id?: string }>;
    sections: Set<string>;
  }>();
  const home = (id: string) => {
    let item = homes.get(id);
    if (!item) {
      item = { visits: new Set(), sessions: new Set(), days: new Set(), snapshots: new Set(),
        active_ms: 0, legacy_views: 0, watched: null, exposed: false, photos: new Map(), sections: new Set() };
      homes.set(id, item);
    }
    return item;
  };
  for (const row of rows) {
    const p = parseMaybeJson<Record<string, unknown>>(row.payload, {});
    if (row.event_type === "listing_exposure" && Array.isArray(p.listing_ids))
      for (const id of p.listing_ids) if (typeof id === "string") home(id).exposed = true;
    if (!row.listing_id) continue;
    const item = home(row.listing_id);
    if (typeof p.snapshot_id === "string") item.snapshots.add(p.snapshot_id);
    if (row.event_type === "listing_view") {
      if (typeof p.visit_id !== "string") item.legacy_views++;
      else {
        item.visits.add(p.visit_id);
        item.days.add(new Date(row.created_at).toISOString().slice(0, 10));
        if (typeof p.session_id === "string") item.sessions.add(p.session_id);
      }
    }
    if (row.event_type === "listing_dwell" && p.measurement === "active_visible") item.active_ms += row.dwell_ms ?? 0;
    if (row.event_type === "favourite") {
      if (typeof p.saved === "boolean") item.watched = p.saved;
      else if (p.action === "save" || p.action === "remove") item.watched = p.action === "save";
    }
    if (row.event_type === "listing_section" && typeof p.section === "string") item.sections.add(p.section);
    if (row.event_type === "photo_view" && p.surface === "enlarged" && typeof p.photo_id === "string") {
      const photo = item.photos.get(p.photo_id) ?? { active_ms: 0, opens: 0 };
      if (p.action === "dwell") photo.active_ms += row.dwell_ms ?? 0;
      if (p.action === "open") photo.opens++;
      if (typeof p.snapshot_id === "string") photo.snapshot_id = p.snapshot_id;
      item.photos.set(p.photo_id, photo);
    }
  }
  return [...homes.entries()].map(([listing_id, h]) => ({
    listing_id,
    visits: h.visits.size,
    repeats: Math.max(0, h.visits.size - 1),
    sessions: h.sessions.size,
    days: h.days.size,
    legacy_views: h.legacy_views,
    active_ms: h.active_ms,
    watched: h.watched,
    exposed: h.exposed,
    snapshot_ids: [...h.snapshots],
    sections: [...h.sections],
    photos: [...h.photos].map(([id, photo]) => ({ id, ...photo }))
      .sort((a, b) => b.active_ms - a.active_ms),
  })).sort((a, b) => Number(b.watched === true) - Number(a.watched === true) ||
    b.visits - a.visits || b.active_ms - a.active_ms || b.legacy_views - a.legacy_views);
}
