export const AMENITY_RADII = {
  highway: 3000,
  big_box: 4000,
  go: 3000,
  transit: 800,
  schools: 1500,
  parks: 1200,
  recreation: 2500,
  grocery: 2000,
  health: 5000,
} as const;

export type AmenityKind = keyof typeof AMENITY_RADII;
export type AmenityMatch = { name: string; distanceMetres: number };
export type ListingAmenities = {
  address: string;
  city: string;
  nearest: Partial<Record<AmenityKind, AmenityMatch>>;
};

export const normalizeLocation = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "";

export const radiusLabel = (kind: AmenityKind) => {
  const metres = AMENITY_RADII[kind];
  return metres < 1000 ? `${metres} m` : `${metres / 1000} km`;
};

export function summarizeAmenity(kind: AmenityKind, lookups: ListingAmenities[], opened: number, weights: number[] = []) {
  if (!lookups.length) return null;
  const matches = lookups.flatMap(({ nearest }, index) => {
    const match = nearest[kind];
    return match && match.distanceMetres <= AMENITY_RADII[kind] ? [{ match, weight: weights[index] ?? 1 }] : [];
  });
  const closest = [...matches].sort((a, b) => a.match.distanceMetres - b.match.distanceMetres)[0]?.match;
  const distance = closest && (closest.distanceMetres < 10 ? "under 10 m" : closest.distanceMetres < 1000
    ? `~${Math.round(closest.distanceMetres / 10) * 10} m` : `~${(closest.distanceMetres / 1000).toFixed(1)} km`);
  const matchedWeight = matches.reduce((sum, row) => sum + row.weight, 0);
  const totalWeight = lookups.reduce((sum, _, index) => sum + (weights[index] ?? 1), 0);
  return `${matches.length} of ${lookups.length} checked · weight ${matchedWeight} of ${totalWeight} within ${radiusLabel(kind)}`
    + (closest ? ` · closest: ${closest.name} (${distance})` : " · no mapped match")
    + (lookups.length < opened ? ` · ${opened - lookups.length} not checked` : "");
}
