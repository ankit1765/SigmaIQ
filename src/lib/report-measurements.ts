import { readFile, stat } from "node:fs/promises";
import { AMENITY_RADII, normalizeLocation, type AmenityKind, type ListingAmenities } from "./amenity-signals";
import { assessAppointmentAlignment } from "./appointment-alignment";
import { sql } from "./db";
import { parseMaybeJson } from "./format";
import { measureBuyerSignals, type PhotoCue, type SnapshotFact } from "./measure-buyer-signals";
import { loadPhotoNotes, photoKey, savePhotoNote, schedulePhotoDescriptions, visibleSignals } from "./photo-descriptions";
import { AMENITY_CACHE_FILE, VISION_CACHE_FILE, readDataset } from "./real-listings";
import type { SignalRow } from "./signal-summary";

const cacheFile = VISION_CACHE_FILE;
const amenityFile = AMENITY_CACHE_FILE;
type VisionFile = { version: number; listings: Record<string, { photos: Record<string, PhotoCue & { sourceUrl: string; description?: string; confirmed?: string[] }> }> };
type Appointment = { id: string; listingId: string };
type Measurements = Awaited<ReturnType<typeof calculateMeasurements>>;

let visionCache: { revision: string; photos: Promise<Map<string, PhotoCue>> } | undefined;
let amenityCache: { revision: string; listings: Promise<Map<string, ListingAmenities>> } | undefined;
const historic = new Map<string, Promise<Measurements>>();
const buyerCache = new Map<string, Promise<{
  measured_signals: Measurements["measured_signals"];
  alignments: Record<string, Measurements["appointment_alignment"]>;
}>>();

async function vision() {
  const info = await stat(cacheFile).catch(() => null);
  const revision = info ? `${info.mtimeMs}:${info.size}` : "none";
  if (visionCache?.revision !== revision) {
    historic.clear();
    buyerCache.clear();
    visionCache = {
      revision,
      photos: (async () => {
        const result = new Map<string, PhotoCue>();
        if (!info) return result;
        const file = JSON.parse(await readFile(cacheFile, "utf8")) as VisionFile;
        if (file.version !== 1) return result;
        const stored = new Map((await loadPhotoNotes()).map((note) => [note.photo_id, note]));
        const ids = (value: unknown) => {
          try {
            const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
            return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
          } catch {
            return [];
          }
        };
        for (const listing of await readDataset()) {
          for (const photo of listing.photos) {
            const annotation = file.listings[listing.id]?.photos[String(photo.index)];
            if (!photo.sourceUrl || annotation?.sourceUrl && annotation.sourceUrl !== photo.sourceUrl) continue;
            const id = photoKey(listing.id, photo.sourceUrl);
            const note = stored.get(id);
            const fileDescription = typeof annotation?.description === "string" ? annotation.description.trim() : "";
            const description = note?.description?.trim() || fileDescription;
            if (!annotation && !description) continue;
            const confirmed = visibleSignals(note?.area || photo.label, note ? ids(note.confirmed) : ids(annotation?.confirmed));
            result.set(id, {
              cues: Array.isArray(annotation?.cues) ? annotation.cues : [],
              garageBays: annotation?.garageBays ?? null,
              description: description || undefined,
              confirmed,
            });
            if (fileDescription && !note) {
              await savePhotoNote(listing.id, photo, fileDescription, visibleSignals(photo.label, ids(annotation?.confirmed))).catch((error) => {
                console.error("Could not store photo note", error);
              });
            }
          }
        }
        return result;
      })().catch((error) => {
        console.error("Could not read photo notes", error);
        visionCache = undefined;
        return new Map<string, PhotoCue>();
      }),
    };
  }
  return { revision, photos: await visionCache.photos };
}

async function amenities() {
  const info = await stat(amenityFile).catch(() => null);
  const revision = info ? `${info.mtimeMs}:${info.size}` : "none";
  if (amenityCache?.revision !== revision) {
    historic.clear();
    buyerCache.clear();
    amenityCache = {
      revision,
      listings: (async () => {
        const result = new Map<string, ListingAmenities>();
        if (!info) return result;
        const file = JSON.parse(await readFile(amenityFile, "utf8")) as {
          version: number; listings: Record<string, ListingAmenities & { lat: number; lng: number }>;
        };
        if (file.version !== 1) return result;
        for (const listing of await readDataset()) {
          const lookup = file.listings[listing.id];
          if (!lookup?.nearest || lookup.lat !== listing.lat || lookup.lng !== listing.lng ||
            normalizeLocation(lookup.address) !== normalizeLocation(listing.address) ||
            normalizeLocation(lookup.city) !== normalizeLocation(listing.city)) continue;
          const nearest: ListingAmenities["nearest"] = {};
          for (const kind of Object.keys(AMENITY_RADII) as AmenityKind[]) {
            const match = lookup.nearest[kind];
            if (match && typeof match.name === "string" && match.name.trim() &&
              Number.isFinite(match.distanceMetres) && match.distanceMetres >= 0) nearest[kind] = match;
          }
          result.set(listing.id, { address: lookup.address, city: lookup.city, nearest });
        }
        return result;
      })().catch((error) => {
        console.error("Could not read listing amenities", error);
        return new Map<string, ListingAmenities>();
      }),
    };
  }
  return { revision, listings: await amenityCache.listings };
}

/** Stored photo descriptions and mapped nearby places, shared with the buyer chat context. */
export async function loadPhotoCues() {
  return (await vision()).photos;
}
export async function loadNearbyPlaces() {
  return (await amenities()).listings;
}

function enqueueLookedAtPhotos(events: SignalRow[], snapshots: SnapshotFact[]) {
  const photosBySnapshot = new Map(snapshots.map((snapshot) => [
    snapshot.id,
    parseMaybeJson<Array<{ id: string; url?: string }>>(snapshot.content.photos, []),
  ]));
  const byListing = new Map<string, Set<number>>();
  for (const event of events) {
    if (event.event_type !== "photo_view" || !event.listing_id) continue;
    const payload = parseMaybeJson<Record<string, unknown>>(event.payload, {});
    if (payload.surface !== "enlarged" || (payload.action !== "open" && payload.action !== "dwell")) continue;
    const photoId = typeof payload.photo_id === "string" ? payload.photo_id : "";
    const snapshotId = typeof payload.snapshot_id === "string" ? payload.snapshot_id : "";
    const photo = photosBySnapshot.get(snapshotId)?.find((item) => item.id === photoId);
    const index = Number(/\/(\d+)\.jpe?g$/i.exec(photo?.url ?? "")?.[1]);
    if (!photoId || !Number.isInteger(index)) continue;
    const indexes = byListing.get(event.listing_id) ?? new Set<number>();
    indexes.add(index);
    byListing.set(event.listing_id, indexes);
  }
  for (const [listingId, indexes] of byListing) schedulePhotoDescriptions(listingId, [...indexes], "low");
}

export async function calculateMeasurements(
  events: SignalRow[], appointment: Appointment,
  photos?: ReadonlyMap<string, PhotoCue>, places?: ReadonlyMap<string, ListingAmenities>,
) {
  const ids = [...new Set(events.map((e) => parseMaybeJson<Record<string, unknown>>(e.payload, {}).snapshot_id)
    .filter((id): id is string => typeof id === "string"))];
  const snapshots = ids.length ? await sql<SnapshotFact>(
    "select id, listing_id, content from listing_snapshots where id = any($1::text[])",
    [ids],
  ) : [];
  const annotated = photos ?? (await vision()).photos;
  enqueueLookedAtPhotos(events, snapshots);
  return {
    measured_signals: measureBuyerSignals(events, snapshots, annotated, places ?? (await amenities()).listings),
    appointment_alignment: assessAppointmentAlignment(events, snapshots, appointment.id, appointment.listingId, annotated),
  };
}

// Reports follow the buyer’s complete consumer history. The cache key includes
// the latest event so a new search, listing view, or saved home is recalculated.
export async function historicalMeasurements(appointment: Appointment, buyerId: string) {
  const { id: appointmentId, listingId } = appointment;
  const [visual, nearby, cursor] = await Promise.all([
    vision(),
    amenities(),
    sql<{ id: number | null }>("select max(id)::int as id from activity_events where user_id = $1", [buyerId]),
  ]);
  const latest = cursor[0]?.id ?? 0;
  const key = `${appointmentId}:${buyerId}:${latest}:${visual.revision}:${nearby.revision}:v14`;
  if (historic.size >= 100) historic.delete(historic.keys().next().value!);
  let pending = historic.get(key);
  if (!pending) {
    pending = (async () => {
      const events = await sql<SignalRow>(
        `select id, listing_id, event_type, payload, dwell_ms, created_at
         from activity_events
         where user_id = $1
         order by created_at asc, id asc`,
        [buyerId],
      );
      if (!events.some((e) => e.event_type === "appointment_request" && e.listing_id === listingId &&
        parseMaybeJson<Record<string, unknown>>(e.payload, {}).appointment_id === appointmentId)) {
        const [appointment] = await sql<{ listing_id: string; created_at: string }>(
          "select listing_id, created_at from appointments where id = $1 and user_id = $2",
          [appointmentId, buyerId],
        );
        if (appointment) events.push({ ...appointment, id: 0, event_type: "appointment_request",
          payload: { appointment_id: appointmentId }, dwell_ms: null });
      }
      return calculateMeasurements(events, appointment, visual.photos, nearby.listings);
    })().catch((error) => {
      historic.delete(key);
      throw error;
    });
    historic.set(key, pending);
  }
  return pending;
}

// One buyer report covers every viewing request. Signals are calculated once;
// each appointment is aligned separately against the same activity.
export async function measureBuyerAppointments(buyerId: string, appointments: Appointment[]) {
  const [visual, nearby, cursor] = await Promise.all([
    vision(),
    amenities(),
    sql<{ id: number | null }>("select max(id)::int as id from activity_events where user_id = $1", [buyerId]),
  ]);
  const latest = cursor[0]?.id ?? 0;
  const ids = [...appointments].map((item) => item.id).sort();
  const key = `${buyerId}:${latest}:${ids.join(",")}:${visual.revision}:${nearby.revision}:v14`;
  if (buyerCache.size >= 100) buyerCache.delete(buyerCache.keys().next().value!);
  let pending = buyerCache.get(key);
  if (!pending) {
    pending = (async () => {
      const events = await sql<SignalRow>(
        `select id, listing_id, event_type, payload, dwell_ms, created_at
         from activity_events where user_id = $1 order by created_at asc, id asc`,
        [buyerId],
      );
      const snapshotIds = [...new Set(events.map((event) => parseMaybeJson<Record<string, unknown>>(event.payload, {}).snapshot_id)
        .filter((id): id is string => typeof id === "string"))];
      const snapshots = snapshotIds.length ? await sql<SnapshotFact>(
        "select id, listing_id, content from listing_snapshots where id = any($1::text[])",
        [snapshotIds],
      ) : [];
      for (const appointment of appointments) {
        if (events.some((event) => event.event_type === "appointment_request" && event.listing_id === appointment.listingId &&
          parseMaybeJson<Record<string, unknown>>(event.payload, {}).appointment_id === appointment.id)) continue;
        events.push({ id: 0, listing_id: appointment.listingId, event_type: "appointment_request",
          payload: { appointment_id: appointment.id }, dwell_ms: null, created_at: new Date(0).toISOString() });
      }
      enqueueLookedAtPhotos(events, snapshots);
      const time = (value: string | Date) => new Date(value).getTime();
      events.sort((a, b) => time(a.created_at) - time(b.created_at) || a.id - b.id);
      return {
        measured_signals: measureBuyerSignals(events, snapshots, visual.photos, nearby.listings),
        alignments: Object.fromEntries(appointments.map((appointment) => [
          appointment.id,
          assessAppointmentAlignment(events, snapshots, appointment.id, appointment.listingId, visual.photos),
        ])),
      };
    })().catch((error) => {
      buyerCache.delete(key);
      throw error;
    });
    buyerCache.set(key, pending);
  }
  return pending;
}
