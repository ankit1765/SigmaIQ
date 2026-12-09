import { createHash } from "node:crypto";
import { sql } from "./db";
import { parseMaybeJson } from "./format";
import { readDataset, publicPhotoUrl } from "./real-listings";

export type SignalPhoto = { id: string; position: number; url: string; area: string };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export async function captureListing(row: Record<string, unknown>) {
  const id = String(row.id);
  const urls = parseMaybeJson<string[]>(row.photos, []);
  const source = (await readDataset().catch(() => [])).find((l) => l.id === id);
  const byUrl = new Map(source?.photos.map((p) => [publicPhotoUrl(id, p.index), p]));
  const photos: SignalPhoto[] = urls.filter(Boolean).map((url, i) => {
    const photo = byUrl.get(url);
    return {
      id: hash(`${id}:${photo?.sourceUrl || url}`).slice(0, 24),
      position: i,
      url,
      area: photo?.label || "Unknown",
    };
  });
  const content = {
    ...Object.fromEntries([
      "mls_number", "address", "city", "neighbourhood", "property_type", "status", "list_price",
      "sold_price", "beds", "baths", "parking", "sqft", "lot_size", "taxes", "maintenance_fee",
      "basement", "style", "year_built", "listed_at", "days_on_market", "description", "heating",
    ].map((key) => [key, row[key] ?? null])),
    ...(source && {
      neighbourhood: source.neighbourhood, beds: source.beds, baths: source.baths,
      parking: source.parking, listed_at: source.listDate, days_on_market: source.daysOnMarket,
    }),
    features: parseMaybeJson(row.features, []),
    photos,
  };
  const snapshotId = hash(JSON.stringify([id, content]));
  await sql(
    `insert into listing_snapshots(id, listing_id, content) values ($1, $2, $3::jsonb)
     on conflict (id) do nothing`,
    [snapshotId, id, JSON.stringify(content)],
  );
  return { snapshotId, photos };
}
