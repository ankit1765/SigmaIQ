import { radiusLabel, type AmenityKind } from "./amenity-signals";

export type SignalResult = { id: string; value: string | null };
export type ExaminedPhoto = {
  listingId: string;
  address: string;
  area: string;
  description: string;
  confirmed: string[];
};
export type MeasuredSignals = { version: 1 | 2; results: SignalResult[]; opened?: number; examined_photos?: ExaminedPhoto[]; cadence?: string | null };
type SignalDefinition = { id: string; label: string; method: string };

const viewed = "Every opened home counts. A quick look weighs 1, a return visit weighs 4 (8 from a third visit), and a long look (a minute on the page, 45 seconds in the photos, or 15 seconds on one photo) multiplies that by 3. Uses the latest snapshot, including activity after a viewing request; homes missing this fact are left out.";
const mention = "Every opened home counts with the same weights. The feature can come from the listing text or from a photo they studied for at least 8 seconds. A missing description is not proof the feature is absent.";
export const MAP_ATTRIBUTION = "© OpenStreetMap contributors";
export const MAP_ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";
const nearby = (kind: AmenityKind) => `Checks every opened address for a matching OpenStreetMap point within ${radiusLabel(kind)} in a straight line. Return visits and long looks count more. Unmapped amenities may be missed.`;
const photo = "Counts listings they returned to or spent real time on where a matching labeled photo was enlarged for at least 8 seconds, out of those listings that had the label available. A quick open does not count. Sums that enlarged-photo time. The stored description of each studied photo is read to see which features are visible, and time spent on those photos becomes the finding. The description text is not shown.";

export const BUYER_SIGNAL_CATALOG: { title: string; summary: string; signals: SignalDefinition[] }[] = [
  {
    title: "Property & parking",
    summary: "Types and sizes across every home they opened. Return visits and long looks count much more than a quick look.",
    signals: [
      { id: "type", label: "Property type", method: `${viewed} Uses the listed property type.` },
      { id: "searched_type", label: "Property types searched", method: "Counts each saved search once, including searches after a viewing request. Blank or any type adds no count." },
      { id: "searched_beds", label: "Bedroom minimums searched", method: "Counts each saved search that set a bedroom minimum. A blank minimum adds no count." },
      { id: "beds", label: "Bedrooms", method: `${viewed} Shows the median listed bedroom count.` },
      { id: "baths", label: "Bathrooms", method: `${viewed} Shows the median listed bathroom count.` },
      { id: "size", label: "Interior size", method: `${viewed} Shows median listed square feet.` },
      { id: "storeys", label: "Storeys", method: `${viewed} Uses explicit storey counts for houses, excluding condo unit levels.` },
      { id: "lot", label: "Lot width", method: `${viewed} Uses median width in feet from explicitly labeled frontage or the first dimension of a width × depth measurement in feet.` },
      { id: "age", label: "Build year", method: `${viewed} Shows median explicitly listed build year.` },
      { id: "garage_capacity", label: "House garage capacity", method: `${viewed} Uses the garage bay count from the listing or from exterior and garage photos they studied when those photos agree. A visibly double-width door counts as two. Does not count driveway parking or duplicate garage tags. Multiple garages are not summed.` },
      { id: "garage_type", label: "House garage configuration", method: `${viewed} Counts explicit attached, detached or built-in garage descriptions on houses. A plain “garage” tag does not establish configuration.` },
      { id: "parking", label: "Parking setup", method: `${viewed} Classifies stated parking as garage, underground, driveway, surface, carport or explicitly none. One primary setup per listing; no assumption about number of spaces.` },
    ],
  },
  {
    title: "Layout & features",
    summary: "Features across every home they opened. Listing text and photos they studied count together, and return visits and long looks weigh more.",
    signals: [
      { id: "finished_basement", label: "Finished basement", method: `${mention} Matches a finished basement or lower level.` },
      { id: "separate_entry", label: "Separate entrance", method: `${mention} Looks for a separate or private entrance. Does not establish legal suite status.` },
      { id: "second_kitchen", label: "Second kitchen", method: `${mention} Matches a second or additional kitchen.` },
      { id: "updated_kitchen", label: "Updated kitchen", method: `${mention} Matches a kitchen described or shown as renovated, updated, remodeled, or upgraded.` },
      { id: "island", label: "Kitchen island", method: `${mention} Matches a kitchen island.` },
      { id: "open_plan", label: "Open-plan layout", method: `${mention} Matches an open-concept layout.` },
      { id: "main_laundry", label: "Main-floor laundry", method: `${mention} Matches laundry on the main or ground floor, including abbreviated wording such as “main flr laundry” and a laundry or mudroom that completes the main living level before the upstairs. A photo labeled only “Laundry” does not establish the floor.` },
      { id: "ensuite", label: "En suite bathroom", method: `${mention} Matches an en suite bathroom, excluding en suite laundry.` },
      { id: "outdoor", label: "Private outdoor space", method: `${mention} Matches a backyard, a fenced yard, or a private balcony, terrace, patio, or garden. Privacy is not verified.` },
      { id: "office", label: "Home office or den", method: `${mention} Matches an office, study, den, or a visible home-office setup. Room size is not verified.` },
    ],
  },
  {
    title: "Location & access",
    summary: "Places across every home they opened, with return visits and long looks weighed more. Distances are straight-line estimates, not routes or travel times.",
    signals: [
      { id: "city", label: "Cities", method: `${viewed} Shows the most frequent listed municipalities.` },
      { id: "neighbourhood", label: "Neighbourhoods", method: `${viewed} Uses named neighbourhoods; municipality-only values are excluded.` },
      { id: "highway", label: "Highway junctions nearby", method: `${nearby("highway")} Uses mapped motorway junctions, not the highway itself. Does not establish which directions are served.` },
      { id: "big_box", label: "Big-box stores nearby", method: `${nearby("big_box")} Matches mapped shops for tracked chains such as Costco, Walmart, IKEA, Home Depot, Canadian Tire, Best Buy and RONA.` },
      { id: "go", label: "GO Transit access", method: `${nearby("go")} Uses mapped GO rail stations; does not check service schedules.` },
      { id: "transit", label: "Local transit access", method: `${nearby("transit")} Uses mapped named bus and tram stops, subway entrances and local stations; does not check service schedules.` },
      { id: "schools", label: "Schools nearby", method: `${nearby("schools")} Uses named mapped schools, not attendance boundaries or school quality.` },
      { id: "parks", label: "Parks, trails & recreation", method: `${nearby("parks")} Counts named parks, nature reserves and trailheads. Separately counts named community and sports centres within ${radiusLabel("recreation")}; public access is not verified.` },
      { id: "grocery", label: "Groceries nearby", method: `${nearby("grocery")} Uses named mapped supermarkets.` },
      { id: "health", label: "Hospitals nearby", method: `${nearby("health")} Uses named mapped hospitals; clinics are excluded and emergency services are not verified.` },
    ],
  },
  {
    title: "Price & costs",
    summary: "Prices and costs they explored, plus explicit filter and calculator actions. None establish affordability.",
    signals: [
      { id: "asking", label: "Asking prices viewed", method: `${viewed} Median and range of positive asking prices in CAD.` },
      { id: "price_sqft", label: "Asking price per sq ft", method: `${viewed} Median asking price divided by listed interior area, using only listings with both values.` },
      { id: "tax", label: "Annual property taxes", method: `${viewed} Median stated annual tax; missing taxes are not zero.` },
      { id: "fees", label: "Monthly maintenance fees", method: `${viewed} Median stated monthly maintenance fee; missing fees are not zero.` },
      { id: "market_days", label: "Days on market", method: `${viewed} Median explicitly listed days on market; no estimate from placeholder dates.` },
      { id: "price_cap", label: "Search price ceilings", method: "Uses positive max-price filters in saved search events through the buyer’s latest activity. Shows the ceiling from the most recent search that set a price range, so it always pairs with the floor from that same search; empty or cleared filters do not establish a budget." },
      { id: "price_floor", label: "Search price floors", method: "Uses positive min-price filters in saved search events through the buyer’s latest activity. Shows the floor from the most recent search that set a price range, so it always pairs with the ceiling from that same search. A floor above its own ceiling is ignored; empty filters do not set a floor." },
      { id: "over_cap", label: "Views above a search ceiling", method: "Compares asking price at the first recorded opening with the most recent preceding search filter in that browsing history. Counts only listings with a recorded asking price and an active ceiling. This is not a financing limit." },
      { id: "payment", label: "Mortgage payment scenarios", method: "Median monthly payment explicitly produced by logged calculator runs. Includes the buyer’s chosen assumptions, not a qualified payment." },
      { id: "calculator", label: "Mortgage calculator use", method: "Counts logged mortgage calculator runs and distinct properties associated with those runs; with no matching event, shows zero recorded." },
      { id: "price_changes", label: "Price changes seen on returns", method: "Compares asking prices in snapshots linked to distinct visits to the same listing. Requires at least two price-bearing visits; refreshes and later prices are not counted." },
    ],
  },
  {
    title: "Browsing & photo attention",
    summary: "What they opened, revisited, and examined. A quick visit still counts. Return visits and long looks weigh more in the other categories. Time measures visibility, not gaze or intent.",
    signals: [
      { id: "opened", label: "Listings opened", method: "Counts every distinct listing they opened, including a single short visit. Those visits still count in the other signals, at a lower weight than a return visit or a long look." },
      { id: "searches", label: "Searches", method: "Counts saved search events, including searches made after a viewing request. Each completed search counts once, even when its filters are blank." },
      { id: "returns", label: "Properties revisited", method: "Counts properties with two or more distinct modern visit IDs, once per property. The denominator is listings with modern visit IDs; refreshes are excluded." },
      { id: "active", label: "Active listing time", method: "Median total foreground active time per opened listing with tracked active-duration segments; the timer pauses when hidden or idle." },
      { id: "sessions", label: "Browsing sessions", method: "Counts distinct session IDs on listing-opening events; legacy views without a session ID are excluded." },
      { id: "watched", label: "Opened listings watched", method: "Counts opened properties whose latest watch action was save, out of opened properties. No event means no recorded save, not a rejection." },
      { id: "requests", label: "Viewing requests", method: "Counts distinct submitted request IDs through the buyer’s latest activity; opening the form is not a submitted request." },
      { id: "galleries", label: "Enlarged photo use", method: "Counts opened properties with at least one deliberately enlarged photo, out of opened properties with a captured photo inventory." },
      { id: "kitchen_photos", label: "Kitchen photos", method: `${photo} Uses the Kitchen label.` },
      { id: "bed_bath_photos", label: "Bedroom & bathroom photos", method: `${photo} Uses Bedroom, Primary Bedroom, Bathroom and Ensuite labels.` },
      { id: "outdoor_photos", label: "Exterior, garage & outdoor photos", method: `${photo} Uses Exterior, Garage, Backyard and Balcony labels.` },
      { id: "photo_habit", label: "Features they linger on", method: "Reads the description stored for each photo they studied and the time they spent on it. A feature counts when that description shows it. Time on photos that show the feature is compared with other photos of the same room. The description itself is not shown." },
    ],
  },
];
