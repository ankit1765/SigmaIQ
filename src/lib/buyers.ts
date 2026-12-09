export type BuyerProfile = {
  id: string;
  name: string;
  role: "buyer";
  avatar_color: string;
  headline: string;
  story: string;
  budgetLow: number;
  budgetHigh: number;
  budgetLabel: string;
  cities: string[];
  types: string[];
  minBeds: number;
  maxBeds: number | null;
  search: {
    query: string;
    city: string;
    type: string;
    maxPrice: string;
    beds: string;
  };
  downPaymentPct: number;
  mortgageRate: number;
  dwellMs: number;
  preferredTimes: string;
  appointmentNotes: string;
};

export const BUYERS: BuyerProfile[] = [
  {
    id: "ankit",
    name: "Ankit",
    role: "buyer",
    avatar_color: "#28A3B3",
    headline: "Meadowvale & Vaughan, near GO",
    story:
      "Looking at end units and detached homes in Meadowvale or Vaughan near Major Mac. Map use follows the GO line, and he runs the mortgage calculator often.",
    budgetLow: 750000,
    budgetHigh: 1500000,
    budgetLabel: "$750k–$1.5M",
    cities: ["Mississauga", "Vaughan"],
    types: ["detached", "townhouse", "semi-detached"],
    minBeds: 3,
    maxBeds: null,
    search: {
      query: "Meadowvale Mississauga townhouse",
      city: "Mississauga",
      type: "townhouse",
      maxPrice: "",
      beds: "",
    },
    downPaymentPct: 15,
    mortgageRate: 4.89,
    dwellMs: 38000,
    preferredTimes: "Weekday evenings after 6pm",
    appointmentNotes: "Need to confirm layout flow and commute to GO",
  },
  {
    id: "victor",
    name: "Victor",
    role: "buyer",
    avatar_color: "#2F6FED",
    headline: "Downsizing, Burlington condo",
    story:
      "Comparing 1–2 bedroom condos in Burlington and Oakville. Comes back to the same shortlist and focuses on bathrooms and main-floor living.",
    budgetLow: 400000,
    budgetHigh: 950000,
    budgetLabel: "$400k–$950k",
    cities: ["Burlington", "Oakville"],
    types: ["condo"],
    minBeds: 1,
    maxBeds: 2,
    search: {
      query: "Burlington condo 2 bed",
      city: "Burlington",
      type: "condo",
      maxPrice: "",
      beds: "2",
    },
    downPaymentPct: 35,
    mortgageRate: 4.49,
    dwellMs: 26000,
    preferredTimes: "Weekday midday",
    appointmentNotes: "Checking bathroom accessibility and single-level feel",
  },
  {
    id: "koel",
    name: "Koel",
    role: "buyer",
    avatar_color: "#C45C8A",
    headline: "Luxury, Oakville & Burlington",
    story:
      "Upsizing into a detached home in Oakville or Burlington. Sessions are few but long, mostly on the primary suite and ensuite.",
    budgetLow: 1700000,
    budgetHigh: 3200000,
    budgetLabel: "$1.7M–$3.2M",
    cities: ["Oakville", "Burlington"],
    types: ["detached"],
    minBeds: 4,
    maxBeds: null,
    search: {
      query: "Oakville detached luxury",
      city: "Oakville",
      type: "detached",
      maxPrice: "",
      beds: "",
    },
    downPaymentPct: 30,
    mortgageRate: 4.29,
    dwellMs: 150000,
    preferredTimes: "Sunday late morning",
    appointmentNotes:
      "Focus on primary suite, closet space, and backyard privacy",
  },
  {
    id: "john",
    name: "John",
    role: "buyer",
    avatar_color: "#3D8B6E",
    headline: "Brampton & Ajax investor",
    story:
      "Scanning detached homes in Brampton and Ajax for cash flow. Visits are short: exterior, basement, and price, then he moves on.",
    budgetLow: 700000,
    budgetHigh: 1400000,
    budgetLabel: "Up to $1.4M",
    cities: ["Brampton", "Ajax"],
    types: ["detached"],
    minBeds: 3,
    maxBeds: null,
    search: {
      query: "Brampton duplex investment",
      city: "Brampton",
      type: "detached",
      maxPrice: "1400000",
      beds: "",
    },
    downPaymentPct: 25,
    mortgageRate: 5.19,
    dwellMs: 7000,
    preferredTimes: "Weekday evenings",
    appointmentNotes: "Checking basement suite potential and carrying cost.",
  },
  {
    id: "alex",
    name: "Alex",
    role: "buyer",
    avatar_color: "#D97706",
    headline: "Square One condo",
    story:
      "Hunting a 2-bedroom condo near Square One around $400–500k, with extra attention on the kitchen. Sometimes opens an $800–900k townhouse.",
    budgetLow: 400000,
    budgetHigh: 500000,
    budgetLabel: "$400k–$500k",
    cities: ["Mississauga"],
    types: ["condo"],
    minBeds: 2,
    maxBeds: 2,
    search: {
      query: "Square One Mississauga condo",
      city: "Mississauga",
      type: "condo",
      maxPrice: "500000",
      beds: "2",
    },
    downPaymentPct: 10,
    mortgageRate: 4.99,
    dwellMs: 22000,
    preferredTimes: "Saturday afternoon",
    appointmentNotes: "Want to see kitchen layout and storage in person",
  },
  {
    id: "greg",
    name: "Greg",
    role: "buyer",
    avatar_color: "#7C3AED",
    headline: "First Toronto condo",
    story:
      "First purchase: Toronto condos under about $600k. Spends time on amenities and the building, saves several, and is slow to book a viewing.",
    budgetLow: 400000,
    budgetHigh: 600000,
    budgetLabel: "Under $600k",
    cities: ["Toronto"],
    types: ["condo"],
    minBeds: 1,
    maxBeds: 2,
    search: {
      query: "Toronto condo 2 bed under 600000",
      city: "Toronto",
      type: "condo",
      maxPrice: "600000",
      beds: "2",
    },
    downPaymentPct: 10,
    mortgageRate: 4.89,
    dwellMs: 48000,
    preferredTimes: "Weekday evenings",
    appointmentNotes: "Wants a walkthrough of the amenities and monthly fees.",
  },
  {
    id: "carly",
    name: "Carly",
    role: "buyer",
    avatar_color: "#DC2626",
    headline: "Northeast Ajax, 4-bed detached",
    story:
      "Only looking at 4-bedroom detached homes in Northeast Ajax. She goes through photo galleries and rarely opens the mortgage calculator.",
    budgetLow: 900000,
    budgetHigh: 1500000,
    budgetLabel: "$900k–$1.5M",
    cities: ["Ajax"],
    types: ["detached"],
    minBeds: 4,
    maxBeds: null,
    search: {
      query: "Northeast Ajax 4 bed detached",
      city: "Ajax",
      type: "detached",
      maxPrice: "1500000",
      beds: "4",
    },
    downPaymentPct: 20,
    mortgageRate: 4.79,
    dwellMs: 12000,
    preferredTimes: "Weekday evenings",
    appointmentNotes: "Want to see the photo set in person — four bedrooms is the requirement.",
  },
  {
    id: "samantha",
    name: "Samantha",
    role: "buyer",
    avatar_color: "#0F766E",
    headline: "Family home, Richmond Hill",
    story:
      "Young family looking at 3–4 bedroom townhouses and detached homes in Markham and Richmond Hill. Backyard and schools matter, and she books viewings.",
    budgetLow: 1000000,
    budgetHigh: 1600000,
    budgetLabel: "$1.0M–$1.6M",
    cities: ["Richmond Hill", "Markham"],
    types: ["townhouse", "detached"],
    minBeds: 3,
    maxBeds: 4,
    search: {
      query: "Richmond Hill townhouse 3 bed",
      city: "Richmond Hill",
      type: "townhouse",
      maxPrice: "1600000",
      beds: "3",
    },
    downPaymentPct: 20,
    mortgageRate: 4.64,
    dwellMs: 44000,
    preferredTimes: "Saturday morning",
    appointmentNotes: "Bringing kids — want to see bedrooms and backyard",
  },
];

export type ScoredListing = {
  id: string;
  address: string;
  city: string;
  neighbourhood: string;
  property_type: string;
  list_price: number;
  beds: number;
};

export function scoreListing(buyer: BuyerProfile, listing: ScoredListing): number {
  let score = 0;
  if (buyer.cities.includes(listing.city)) score += 6;
  if (buyer.types.includes(listing.property_type)) score += 5;
  const price = Number(listing.list_price);
  if (price >= buyer.budgetLow && price <= buyer.budgetHigh) score += 6;
  else if (price < buyer.budgetLow && price >= buyer.budgetLow * 0.85) score += 2;
  else score -= 4;
  const beds = Number(listing.beds);
  if (beds >= buyer.minBeds) score += 2;
  if (buyer.maxBeds != null && beds > buyer.maxBeds) score -= 2;
  return score;
}

export function pickListings(
  buyer: BuyerProfile,
  listings: ScoredListing[],
  count: number,
): ScoredListing[] {
  const ranked = listings
    .map((listing) => ({ listing, score: scoreListing(buyer, listing) }))
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.listing.list_price - b.listing.list_price,
    )
    .map((row) => row.listing);
  if (ranked.length >= 2) return ranked.slice(0, count);
  return listings
    .filter((listing) => buyer.types.includes(listing.property_type))
    .slice(0, count);
}

export function buyerById(id: string): BuyerProfile | undefined {
  return BUYERS.find((buyer) => buyer.id === id);
}

export function monthlyPayment(
  price: number,
  downPaymentPct: number,
  annualRate: number,
  years = 25,
): number {
  const principal = price * (1 - downPaymentPct / 100);
  const monthlyRate = annualRate / 100 / 12;
  const months = years * 12;
  if (monthlyRate === 0) return Math.round(principal / months);
  const payment =
    (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
  return Math.round(payment);
}
