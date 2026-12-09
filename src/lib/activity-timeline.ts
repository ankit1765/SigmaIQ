import { money, parseMaybeJson } from "./format";

export type ActivityLine = { at: string; text: string };

function place(address?: string | null, city?: string | null) {
  const line = [address, city].filter(Boolean).join(", ");
  return line || "a listing";
}

function choice(value: unknown) {
  const label = typeof value === "string" ? value.trim() : "";
  return !label || /^(?:all|any)$/i.test(label) ? "" : label;
}

function titled(value: string) {
  return value.replace(/(^|[-\s])\w/g, (char) => char.toUpperCase());
}

function dollars(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? money(amount) : "";
}

export function describeActivity(event: {
  event_type: string;
  payload: unknown;
  address?: string | null;
  city?: string | null;
}) {
  const payload = parseMaybeJson<Record<string, unknown>>(event.payload, {});
  if (payload.action === "dwell") return null;
  const where = place(event.address, event.city);
  switch (event.event_type) {
    case "search": {
      const filters = parseMaybeJson<Record<string, unknown>>(payload.filters, {});
      const parts = [
        choice(filters.type) && titled(choice(filters.type)),
        choice(filters.city) && `in ${titled(choice(filters.city))}`,
        choice(filters.beds) && `${choice(filters.beds)}+ bedrooms`,
        choice(filters.baths) && `${choice(filters.baths)}+ bathrooms`,
        dollars(filters.minPrice) && `from ${dollars(filters.minPrice)}`,
        dollars(filters.maxPrice) && `up to ${dollars(filters.maxPrice)}`,
        choice(payload.query) && `“${choice(payload.query)}”`,
      ].filter((part): part is string => !!part);
      const results = typeof payload.result_count === "number" ? ` · ${payload.result_count} results` : "";
      return `Searched ${parts.length ? parts.join(", ") : "without narrowing filters"}${results}`;
    }
    case "listing_view":
      return `Opened ${where}`;
    case "favourite":
      return payload.action === "remove" || payload.saved === false
        ? `Removed ${where} from watched`
        : `Watched ${where}`;
    case "photo_view":
      return payload.action === "open" ? `Enlarged a photo on ${where}` : null;
    case "listing_section":
      return typeof payload.section === "string" && payload.section.trim()
        ? `Reviewed ${payload.section.trim()} on ${where}`
        : null;
    case "mortgage_calc":
      return `Ran the mortgage calculator${event.address ? ` for ${where}` : ""}`;
    case "appointment_request":
      return `Requested a viewing of ${where}`;
    case "sold_price_lookup":
      return `Looked up the sold price for ${where}`;
    case "compare":
      return `Compared ${where}`;
    case "repeat_visit":
      return `Returned to ${where}`;
    default:
      return null;
  }
}
