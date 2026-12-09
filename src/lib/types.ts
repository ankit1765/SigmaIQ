export type User = {
  id: string;
  name: string;
  role: string;
  avatar_color: string;
};

export type Listing = {
  id: string;
  mls_number: string;
  /** Dataset is active-only; "sold" remains supported for legacy/demo rows. */
  status: "active" | "sold" | string;
  address: string;
  city: string;
  neighbourhood: string;
  postal_code: string;
  property_type: string;
  list_price: number;
  /** Optional — not present in the active-only 200-listing dataset. */
  sold_price: number | null;
  beds: number;
  baths: number;
  parking: number;
  sqft: number | null;
  lot_size: string | null;
  taxes: number | null;
  maintenance_fee: number | null;
  days_on_market: number;
  listed_at: string;
  sold_at: string | null;
  description: string;
  features: string[];
  photos: string[];
  lat: number;
  lng: number;
  sigma_estimate: number | null;
  estimate_low: number | null;
  estimate_high: number | null;
  rental_estimate: number | null;
  price_history: PriceHistoryEntry[];
  schools: School[];
  amenities: Amenity[];
  comparables: Comparable[];
  brokerage: string | null;
  agent_name: string | null;
  year_built: number | null;
  style: string | null;
  basement: string | null;
  heating: string | null;
};

export type PriceHistoryEntry = {
  date: string;
  event: string;
  price: number;
};

export type School = {
  name: string;
  type: string;
  rating: number;
  distance_km: number;
};

export type Amenity = {
  name: string;
  type: string;
  distance_km: number;
};

export type Comparable = {
  address: string;
  sold_price: number;
  sold_date: string;
  beds: number;
  baths: number;
  sqft: number;
  distance_km: number;
};

export type ActivityEvent = {
  id: number;
  user_id: string;
  listing_id: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  dwell_ms: number | null;
  created_at: string;
};

export type Appointment = {
  id: string;
  user_id: string;
  listing_id: string;
  preferred_times: string;
  notes: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  status: string;
  created_at: string;
};

export type BuyerReport = {
  id: string;
  appointment_id: string;
  user_id: string;
  listing_id: string;
  report_json: BuyerReportContent;
  model: string | null;
  created_at: string;
};

export type BuyerReportContent = {
  summary: string;
  activity_event_id?: number;
  measured_signals?: import("./buyer-signal-catalog").MeasuredSignals;
  appointment_alignment?: import("./appointment-alignment").AppointmentAlignment;
  buyer_profile: string;
  buyer_tendencies?: { tendency: string; evidence: string[] }[];
  inferred_budget: { low: number; high: number; evidence: string[] };
  preferences: { item: string; evidence: string[] }[];
  neighbourhoods_of_interest: { name: string; evidence: string[] }[];
  property_types_of_interest: { type: string; evidence: string[] }[];
  urgency: { level: string; rationale: string; evidence: string[] };
  engagement_signals: { signal: string; evidence: string[] }[];
  objections_or_concerns: { concern: string; evidence: string[] }[];
  activity_timeline: { when: string; what: string }[];
  likely_questions: string[];
  suggested_talking_points: { point: string; evidence: string[] }[];
};
