import { homedir } from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const downloads = path.join(homedir(), "Downloads", "SigmaIQ-data");
/** A copy of the dataset that ships with a deployment (listings.json and the caches, no full-size photos). */
const bundled = path.join(process.cwd(), "data");
export const SIGMAIQ_DATA_DIR =
  process.env.SIGMAIQ_DATA_DIR?.trim() ||
  (existsSync(path.join(downloads, "listings.json"))
    ? downloads
    : existsSync(path.join(bundled, "listings.json"))
      ? bundled
      : path.join(homedir(), "Documents", "SigmaIQ-data"));

const bundledFile = (name: string, fallback: string) =>
  existsSync(path.join(bundled, name)) && !existsSync(fallback) ? path.join(bundled, name) : fallback;
/** Photo description cache and nearby amenity cache. A deployment reads the copies in ./data. */
export const VISION_CACHE_FILE = process.env.SIGMAIQ_VISION_CACHE || bundledFile("vision.json", ".sigmaiq-vision.json");
export const AMENITY_CACHE_FILE = process.env.SIGMAIQ_AMENITY_CACHE || bundledFile("amenities.json", ".sigmaiq-amenities.json");
/** True when the full-size photos are on disk, so new photos can be described. False on a deployment. */
export const hasLocalPhotos = () => existsSync(path.join(SIGMAIQ_DATA_DIR, "photos"));

export type DatasetPhoto = {
  index: number;
  sourceUrl: string;
  localPath: string;
  label?: string;
};

export type DatasetListing = {
  id: string;
  mlsNumber: string | null;
  sourceUrl: string;
  source: string;
  status: string;
  address: string;
  city: string;
  neighbourhood: string | null;
  postalCode: string | null;
  lat: number | null;
  lng: number | null;
  price: number | null;
  soldPrice: null;
  soldDate: null;
  listDate: string | null;
  daysOnMarket: number | null;
  propertyType: string | null;
  style: string | null;
  beds: number | null;
  baths: number | null;
  parking: string | null;
  sqft: number | null;
  lotSize: string | null;
  taxes: number | null;
  maintenanceFee: number | null;
  yearBuilt: number | null;
  basement: string | null;
  heating: string | null;
  cooling: string | null;
  description: string;
  features: string[] | null;
  photos: DatasetPhoto[];
};

export type DbListingRow = {
  id: string;
  mls_number: string;
  status: "active";
  address: string;
  city: string;
  neighbourhood: string;
  postal_code: string;
  property_type: string;
  list_price: number;
  sold_price: null;
  beds: number;
  baths: number;
  parking: number;
  sqft: number | null;
  lot_size: string | null;
  taxes: number | null;
  maintenance_fee: number | null;
  days_on_market: number;
  listed_at: string;
  sold_at: null;
  description: string;
  features: string[];
  photos: string[];
  lat: number;
  lng: number;
  sigma_estimate: null;
  estimate_low: null;
  estimate_high: null;
  rental_estimate: null;
  price_history: Array<{ date: string; event: string; price: number }>;
  schools: [];
  amenities: [];
  comparables: [];
  brokerage: null;
  agent_name: null;
  year_built: number | null;
  style: string | null;
  basement: string | null;
  heating: string | null;
};

const CITY_CENTROID: Record<string, [number, number]> = {
  Toronto: [43.6532, -79.3832],
  Mississauga: [43.589, -79.6441],
  Brampton: [43.7315, -79.7624],
  Markham: [43.8561, -79.337],
  Vaughan: [43.8563, -79.5085],
  Oakville: [43.4675, -79.6877],
  Burlington: [43.3255, -79.799],
  Ajax: [43.8509, -79.0204],
  Pickering: [43.8384, -79.0868],
  Whitby: [43.8975, -78.9429],
  Oshawa: [43.8971, -78.8658],
  "Richmond Hill": [43.8828, -79.4403],
};

function parseParking(parking: string | null | undefined): {
  count: number;
  note: string | null;
} {
  if (!parking || !String(parking).trim()) return { count: 0, note: null };
  const text = String(parking);
  const num = text.match(/(\d+)/);
  if (num) return { count: Math.min(20, Number(num[1])), note: text };
  const garageHits = (text.match(/garage|parking|car/gi) || []).length;
  return { count: garageHits > 0 ? 1 : 0, note: text };
}

function normalizePropertyType(raw: string | null | undefined): string {
  const v = String(raw || "unknown").toLowerCase();
  if (v.includes("condo")) return "condo";
  if (v.includes("town")) return "townhouse";
  if (v.includes("semi")) return "semi-detached";
  if (v.includes("land") || v.includes("vacant")) return "land";
  if (v.includes("detach") || v === "house") return "detached";
  return v;
}

export function publicPhotoUrl(listingId: string, index: number): string {
  return `/listing-photos/${encodeURIComponent(listingId)}/${index}.jpg`;
}

export function mapDatasetListing(raw: DatasetListing): DbListingRow {
  const parking = parseParking(raw.parking);
  const features = [...(raw.features || [])];
  if (parking.note) features.push(`Parking: ${parking.note}`);
  if (raw.cooling) features.push(`Cooling: ${raw.cooling}`);

  const listedAt =
    raw.listDate && /^\d{4}-\d{2}-\d{2}/.test(raw.listDate)
      ? raw.listDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const [clat, clng] = CITY_CENTROID[raw.city] || [43.7, -79.4];
  const photos = [...(raw.photos || [])]
    .sort((a, b) => a.index - b.index)
    .map((p) => publicPhotoUrl(raw.id, p.index));

  const price = Number(raw.price || 0);

  return {
    id: raw.id,
    mls_number: raw.mlsNumber || raw.id,
    status: "active",
    address: raw.address,
    city: raw.city,
    neighbourhood: raw.neighbourhood || raw.city,
    postal_code: raw.postalCode || "",
    property_type: normalizePropertyType(raw.propertyType),
    list_price: price,
    sold_price: null,
    beds: Number(raw.beds ?? 0),
    baths: Number(raw.baths ?? 0),
    parking: parking.count,
    sqft: raw.sqft != null ? Number(raw.sqft) : null,
    lot_size: raw.lotSize,
    taxes: raw.taxes != null ? Math.round(Number(raw.taxes)) : null,
    maintenance_fee:
      raw.maintenanceFee != null ? Math.round(Number(raw.maintenanceFee)) : null,
    days_on_market: raw.daysOnMarket != null ? Number(raw.daysOnMarket) : 0,
    listed_at: listedAt,
    sold_at: null,
    description: raw.description || "No description provided.",
    features,
    photos,
    lat: raw.lat != null ? Number(raw.lat) : clat,
    lng: raw.lng != null ? Number(raw.lng) : clng,
    sigma_estimate: null,
    estimate_low: null,
    estimate_high: null,
    rental_estimate: null,
    price_history: [
      { date: listedAt, event: "For Sale", price },
    ],
    schools: [],
    amenities: [],
    comparables: [],
    brokerage: null,
    agent_name: null,
    year_built: raw.yearBuilt != null ? Number(raw.yearBuilt) : null,
    style: raw.style,
    basement: raw.basement,
    heating: raw.heating,
  };
}

let dataset: Promise<DatasetListing[]> | undefined;
export function readDataset(): Promise<DatasetListing[]> {
  return (dataset ??= readDatasetFile().catch((error) => {
    dataset = undefined;
    throw error;
  }));
}

async function readDatasetFile(): Promise<DatasetListing[]> {
  const file = path.join(SIGMAIQ_DATA_DIR, "listings.json");
  const raw = JSON.parse(await readFile(file, "utf8")) as DatasetListing[];
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`No listings found in ${file}`);
  }
  return raw;
}

export async function loadDatasetListings(): Promise<DbListingRow[]> {
  return (await readDataset()).filter((l) => l.status === "active").map(mapDatasetListing);
}

export function datasetPhotoAbsolutePath(
  listingId: string,
  fileName: string,
): string {
  // Only allow simple "<n>.jpg" filenames.
  if (!/^\d+\.jpe?g$/i.test(fileName)) {
    throw new Error("Invalid photo file");
  }
  const resolved = path.resolve(
    SIGMAIQ_DATA_DIR,
    "photos",
    listingId,
    fileName,
  );
  const root = path.resolve(SIGMAIQ_DATA_DIR, "photos");
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error("Path escape blocked");
  }
  return resolved;
}
