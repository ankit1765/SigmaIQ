/**
 * View-model helpers for listing UI.
 * Designed to accept today’s seed schema and the upcoming
 * ~/Documents/SigmaIQ-data dataset (SCHEMA.md) without requiring sold fields.
 */

export type ListingLike = {
  id: string;
  address?: string | null;
  city?: string | null;
  neighbourhood?: string | null;
  postal_code?: string | null;
  status?: string | null;
  list_price?: number | null;
  sold_price?: number | null;
  sold_at?: string | null;
  beds?: number | null;
  baths?: number | null;
  parking?: number | null;
  sqft?: number | null;
  photos?: string[] | null;
  property_type?: string | null;
  style?: string | null;
  days_on_market?: number | null;
  sigma_estimate?: number | null;
  estimate_low?: number | null;
  estimate_high?: number | null;
  rental_estimate?: number | null;
  lat?: number | null;
  lng?: number | null;
  mls_number?: string | null;
  description?: string | null;
  features?: string[] | null;
  year_built?: number | null;
  lot_size?: string | null;
  taxes?: number | null;
  maintenance_fee?: number | null;
  brokerage?: string | null;
  agent_name?: string | null;
  basement?: string | null;
  heating?: string | null;
  price_history?: Array<{ date?: string; event?: string; price?: number }> | null;
  schools?: Array<{
    name?: string;
    type?: string;
    rating?: number;
    distance_km?: number;
  }> | null;
  amenities?: Array<{ name?: string; type?: string; distance_km?: number }> | null;
  comparables?: Array<{
    address?: string;
    sold_price?: number;
    sold_date?: string;
    beds?: number;
    baths?: number;
    sqft?: number;
    distance_km?: number;
    list_price?: number;
  }> | null;
};

export function isSoldListing(listing: ListingLike): boolean {
  return String(listing.status || "").toLowerCase() === "sold";
}

/** Display price: prefer sold_price only when status is sold; otherwise list_price. */
export function displayPrice(listing: ListingLike): number {
  if (isSoldListing(listing) && listing.sold_price != null) {
    return Number(listing.sold_price);
  }
  return Number(listing.list_price || 0);
}

export function photoList(listing: ListingLike): string[] {
  const photos = listing.photos;
  if (Array.isArray(photos) && photos.length) return photos.filter(Boolean) as string[];
  return [];
}

export function statusLabel(listing: ListingLike): string {
  return isSoldListing(listing) ? "Sold" : "For Sale";
}
