import { money, parseMaybeJson } from "./format";
import { PHOTO_CUE_LABELS, type ObservedPhoto, type PhotoCue, type SnapshotFact } from "./measure-buyer-signals";
import { summarizeSignals, type SignalRow } from "./signal-summary";

export const ALIGNMENT_LABELS = {
  aligned: "Aligned",
  mixed: "Mixed fit",
  different: "Differs from activity",
  insufficient: "Not enough evidence",
} as const;

export const ALIGNMENT_METHOD = "Compares the requested property with every logged search, including searches made after the viewing request. Each search adds one count for the filter values it set; blank or “any” values add no count, and no single search has special weight. A category matches when the property equals a most-used value. A price or room count matches when it satisfies more of those filters than it misses. If a filter was never set, a pattern across other opened listings can be used instead. When at least three homes were watched or revisited, those homes set the pattern; otherwise every opened listing counts. The requested property never sets its own benchmark. Photo overlap is context only, not part of the rating: we can see which photos they studied, not which feature caught the buyer’s eye.";

export type AppointmentAlignment = {
  status: keyof typeof ALIGNMENT_LABELS;
  comparedListings: number;
  evidence: { label: string; matches: boolean; detail: string }[];
  photoOverlap?: string;
};

export const insufficientAlignment: AppointmentAlignment = { status: "insufficient", comparedListings: 0, evidence: [] };

type Facts = SnapshotFact["content"];
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const number = (value: unknown) => {
  const n = typeof value === "number" || text(value) ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const choice = (value: unknown) => {
  const label = text(value);
  return !label || /^(?:all|any)$/i.test(label) ? "" : label;
};

type SearchFilters = {
  type: string; city: string; minPrice: number | null; maxPrice: number | null;
  beds: number | null; baths: number | null;
};

function searchFilters(payload: Record<string, unknown>): SearchFilters {
  const filters = parseMaybeJson<Record<string, unknown>>(payload.filters, {});
  const minPrice = number(filters.minPrice);
  const maxPrice = number(filters.maxPrice);
  const invalidRange = minPrice != null && maxPrice != null && minPrice > maxPrice;
  return {
    type: choice(filters.type), city: choice(filters.city),
    minPrice: invalidRange ? null : minPrice, maxPrice: invalidRange ? null : maxPrice,
    beds: number(filters.beds), baths: number(filters.baths),
  };
}

function tally(values: string[]) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const value of values) {
    const key = value.toLowerCase();
    const row = counts.get(key) ?? { name: value, count: 0 };
    row.count++;
    counts.set(key, row);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const plural = (count: number, noun: string) => count === 1 ? noun : noun === "search" ? "searches" : `${noun}s`;

function volumePhrase(values: string[], noun: string) {
  const ranked = tally(values);
  const shown = ranked.slice(0, 3).map((item) => `"${item.name}" ×${item.count} ${item.count === 1 ? "time" : "times"}`).join(", ");
  const extra = ranked.length > 3 ? `, and ${ranked.length - 3} other ${ranked.length - 3 === 1 ? "filter" : "filters"}` : "";
  return { ranked, counts: `${shown}${extra}`, text: `${values.length} ${plural(values.length, noun)} (${shown}${extra})` };
}

export function assessAppointmentAlignment(
  events: SignalRow[], snapshots: SnapshotFact[], appointmentId: string, listingId: string,
  visuals: ReadonlyMap<string, PhotoCue> = new Map(),
): AppointmentAlignment {
  const byId = new Map(snapshots.map((s) => [s.id, s]));
  const facts = new Map<string, Facts>();
  let cutoff = events.length - 1;
  for (; cutoff >= 0; cutoff--) {
    const event = events[cutoff];
    if (event.event_type === "appointment_request" && event.listing_id === listingId
      && parseMaybeJson<Record<string, unknown>>(event.payload, {}).appointment_id === appointmentId) break;
  }
  if (cutoff < 0) return insufficientAlignment;
  const searches: SearchFilters[] = [];
  function eventFacts(event: SignalRow, payload: Record<string, unknown>) {
    const snapshot = typeof payload.snapshot_id === "string" ? byId.get(payload.snapshot_id) : undefined;
    return snapshot && snapshot.listing_id === event.listing_id ? snapshot.content : undefined;
  }
  for (const event of events) {
    const payload = parseMaybeJson<Record<string, unknown>>(event.payload, {});
    if (event.event_type === "search") searches.push(searchFilters(payload));
    if (event.event_type === "listing_view" && event.listing_id) {
      const fact = eventFacts(event, payload);
      if (fact) facts.set(event.listing_id, fact);
    }
  }
  const booked = events[cutoff];
  const requested = eventFacts(booked, parseMaybeJson(booked.payload, {})) ?? facts.get(listingId);
  const otherHomes = summarizeSignals(events.filter((e) => e.listing_id !== listingId))
    .filter((h) => h.visits || h.legacy_views);
  const comparable = otherHomes.flatMap((h) => {
    const fact = facts.get(h.listing_id);
    return fact ? [{ fact, shortlisted: h.watched === true || h.repeats > 0 }] : [];
  });
  const evidence: AppointmentAlignment["evidence"] = [];
  if (!requested) return { status: "insufficient", comparedListings: comparable.length, evidence };
  const add = (label: string, matches: boolean, detail: string) => evidence.push({ label, matches, detail });

  function category(label: string, key: string, selected: string[]) {
    const actual = text(requested?.[key]);
    if (!actual || actual.toLowerCase() === "unknown") return;
    const used = selected.filter(Boolean);
    if (used.length) {
      const volume = volumePhrase(used, "search");
      const highest = volume.ranked[0]?.count ?? 0;
      const matches = volume.ranked.some((item) => item.count === highest && item.name.toLowerCase() === actual.toLowerCase());
      add(label, matches, `${actual}; ${volume.text}.`);
      return;
    }
    const known = comparable.filter(({ fact }) => {
      const value = text(fact[key]).toLowerCase();
      return value && value !== "unknown";
    });
    const shortlist = known.filter((h) => h.shortlisted);
    const sample = shortlist.length >= 3 ? shortlist : known;
    if (sample.length < 3) return;
    const counts = new Map<string, { name: string; count: number }>();
    for (const { fact } of sample) {
      const name = text(fact[key]);
      const entry = counts.get(name.toLowerCase()) ?? { name, count: 0 };
      counts.set(name.toLowerCase(), entry);
      entry.count++;
    }
    const top = [...counts.values()].find((item) => item.count >= Math.ceil(sample.length * 2 / 3));
    if (top) {
      const group = sample === shortlist ? "other watched or revisited listings" : "other homes they stayed with";
      add(label, actual.toLowerCase() === top.name.toLowerCase(), `${actual}; ${top.count} of ${sample.length} ${group} with data: ${top.name}.`);
    }
  }

  const price = number(requested.list_price);
  const priced = searches.filter((search) => search.minPrice || search.maxPrice);
  if (price && priced.length) {
    const contains = ({ minPrice, maxPrice }: SearchFilters) =>
      (!minPrice || price >= minPrice) && (!maxPrice || price <= maxPrice);
    const inside = priced.filter(contains).length;
    const ranges = priced.map(({ minPrice, maxPrice }) => minPrice && maxPrice ? `${money(minPrice)}–${money(maxPrice)}`
      : minPrice ? `at least ${money(minPrice)}` : `up to ${money(maxPrice)}`);
    const volume = volumePhrase(ranges, "price filter");
    add("Asking price", inside > priced.length - inside,
      `${money(price)}; inside ${inside} of ${priced.length} price ${priced.length === 1 ? "filter" : "filters"} (${volume.counts}).`);
  } else if (price) {
    const prices = comparable.flatMap(({ fact }) => number(fact.list_price) ?? []).sort((a, b) => a - b);
    if (prices.length >= 3) {
      const low = prices[0], high = prices[prices.length - 1];
      add("Asking price", price >= low && price <= high, `${money(price)}; ${prices.length} other homes they stayed with ranged from ${money(low)} to ${money(high)}.`);
    }
  }
  category("Property type", "property_type", searches.map((search) => search.type));
  category("City", "city", searches.map((search) => search.city));
  for (const [key, label, noun] of [["beds", "Bedrooms", "bedroom"], ["baths", "Bathrooms", "bathroom"]] as const) {
    const minimums = searches.flatMap((search) => search[key] ? [search[key]] : []);
    // The dataset also uses zero for unknown room counts, so don't infer a mismatch from zero.
    const actual = number(requested[key]);
    if (!actual || !minimums.length) continue;
    const met = minimums.filter((minimum) => actual >= minimum);
    const volume = volumePhrase(minimums.map((minimum) => `${minimum}+`), `${noun} filter`);
    add(label, met.length > minimums.length - met.length,
      `${actual}; meets ${met.length} of ${minimums.length} ${noun} ${minimums.length === 1 ? "filter" : "filters"} (${volume.counts}).`);
  }

  const matches = evidence.filter((check) => check.matches).length;
  const status = evidence.length < 2 ? "insufficient" : matches === evidence.length ? "aligned" : matches ? "mixed" : "different";
  const appointmentCues = new Set(parseMaybeJson<ObservedPhoto[]>(requested.photos, [])
    .flatMap((photo) => visuals.get(photo.id)?.cues ?? []));
  const recurring = new Map<string, number>();
  for (const home of otherHomes) {
    const cues = new Set(home.photos.filter((photo) => {
      const snapshot = photo.snapshot_id ? byId.get(photo.snapshot_id) : undefined;
      return photo.active_ms >= 8_000 && snapshot?.listing_id === home.listing_id
        && parseMaybeJson<ObservedPhoto[]>(snapshot.content.photos, []).some(({ id }) => id === photo.id);
    })
      .flatMap((photo) => visuals.get(photo.id)?.cues ?? []));
    for (const cue of cues) {
      if (Object.hasOwn(PHOTO_CUE_LABELS, cue) && appointmentCues.has(cue)) recurring.set(cue, (recurring.get(cue) ?? 0) + 1);
    }
  }
  const overlap = [...recurring].filter(([, count]) => count >= 2)
    .sort(([cueA, a], [cueB, b]) => b - a || cueA.localeCompare(cueB)).slice(0, 2)
    .map(([cue, count]) => `${PHOTO_CUE_LABELS[cue]} (${count} other listings)`).join("; ");
  return {
    status, comparedListings: comparable.length, evidence,
    ...(overlap && { photoOverlap: `Also visible in photos the buyer studied on other listings: ${overlap}.` }),
  };
}
