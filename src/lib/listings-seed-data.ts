import type { Listing } from "./types";

const PHOTOS = [
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=1200&q=80",
  "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1200&q=80",
  "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&q=80",
  "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1200&q=80",
  "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?w=1200&q=80",
  "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?w=1200&q=80",
  "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=1200&q=80",
  "https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=1200&q=80",
  "https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?w=1200&q=80",
  "https://images.unsplash.com/photo-1605146769289-440113cc3d00?w=1200&q=80",
  "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1200&q=80",
  "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1200&q=80",
];

type SeedSpec = {
  id: string;
  address: string;
  city: string;
  neighbourhood: string;
  postal: string;
  type: string;
  status: "active" | "sold";
  price: number;
  sold?: number;
  beds: number;
  baths: number;
  parking: number;
  sqft: number;
  lat: number;
  lng: number;
  style: string;
  year: number;
};

const SPECS: SeedSpec[] = [
  { id: "hs-001", address: "42 Rosedale Road", city: "Toronto", neighbourhood: "Rosedale", postal: "M4W 2P2", type: "Detached", status: "active", price: 2895000, beds: 4, baths: 4, parking: 2, sqft: 3200, lat: 43.6784, lng: -79.3782, style: "2-Storey", year: 1928 },
  { id: "hs-002", address: "18 Yorkville Avenue #2104", city: "Toronto", neighbourhood: "Yorkville", postal: "M4W 3Y8", type: "Condo Apt", status: "active", price: 1249000, beds: 2, baths: 2, parking: 1, sqft: 980, lat: 43.6719, lng: -79.3908, style: "Apartment", year: 2018 },
  { id: "hs-003", address: "77 Harbour Square #1208", city: "Toronto", neighbourhood: "Harbourfront", postal: "M5J 2S2", type: "Condo Apt", status: "active", price: 899000, beds: 1, baths: 1, parking: 1, sqft: 720, lat: 43.6395, lng: -79.3789, style: "Apartment", year: 2012 },
  { id: "hs-004", address: "215 King Street E #506", city: "Toronto", neighbourhood: "St. Lawrence", postal: "M5A 1J9", type: "Condo Apt", status: "sold", price: 749000, sold: 735000, beds: 1, baths: 1, parking: 0, sqft: 610, lat: 43.6512, lng: -79.3681, style: "Apartment", year: 2015 },
  { id: "hs-005", address: "88 Park Lawn Road #1602", city: "Toronto", neighbourhood: "Mimico", postal: "M8Y 0B5", type: "Condo Apt", status: "active", price: 679000, beds: 1, baths: 1, parking: 1, sqft: 650, lat: 43.6231, lng: -79.4832, style: "Apartment", year: 2019 },
  { id: "hs-006", address: "12 Elm Avenue", city: "Toronto", neighbourhood: "The Annex", postal: "M5R 1B3", type: "Semi-Detached", status: "active", price: 1688000, beds: 3, baths: 3, parking: 1, sqft: 2100, lat: 43.6721, lng: -79.4035, style: "Victorian", year: 1905 },
  { id: "hs-007", address: "45 Palmerston Boulevard", city: "Toronto", neighbourhood: "Palmerston-Little Italy", postal: "M6G 2S8", type: "Detached", status: "sold", price: 1599000, sold: 1625000, beds: 4, baths: 3, parking: 1, sqft: 2400, lat: 43.6578, lng: -79.4142, style: "2-Storey", year: 1912 },
  { id: "hs-008", address: "301 Front Street W #4301", city: "Toronto", neighbourhood: "Entertainment District", postal: "M5V 2T6", type: "Condo Apt", status: "active", price: 2195000, beds: 2, baths: 2, parking: 2, sqft: 1400, lat: 43.6426, lng: -79.3871, style: "Apartment", year: 2020 },
  { id: "hs-009", address: "110 Bloor Street W #1405", city: "Toronto", neighbourhood: "Bloor-Yorkville", postal: "M5S 2W7", type: "Condo Apt", status: "active", price: 1549000, beds: 2, baths: 2, parking: 1, sqft: 1150, lat: 43.6696, lng: -79.3948, style: "Apartment", year: 2016 },
  { id: "hs-010", address: "88 Finch Avenue W", city: "Toronto", neighbourhood: "North York", postal: "M2N 2H6", type: "Detached", status: "active", price: 1388000, beds: 4, baths: 3, parking: 4, sqft: 2500, lat: 43.7794, lng: -79.4251, style: "2-Storey", year: 1988 },
  { id: "hs-011", address: "25 Bayview Ridge", city: "Toronto", neighbourhood: "Bayview Village", postal: "M2L 1E3", type: "Detached", status: "sold", price: 2450000, sold: 2380000, beds: 5, baths: 5, parking: 4, sqft: 4100, lat: 43.7542, lng: -79.3856, style: "2-Storey", year: 2005 },
  { id: "hs-012", address: "6 Forest Laneway #2012", city: "Toronto", neighbourhood: "Willowdale East", postal: "M2N 5X9", type: "Condo Apt", status: "active", price: 628000, beds: 2, baths: 2, parking: 1, sqft: 900, lat: 43.7689, lng: -79.4123, style: "Apartment", year: 1995 },
  { id: "hs-013", address: "33 Sheppard Avenue E #1708", city: "Toronto", neighbourhood: "Willowdale East", postal: "M2N 7K1", type: "Condo Apt", status: "active", price: 749900, beds: 2, baths: 2, parking: 1, sqft: 850, lat: 43.7615, lng: -79.4102, style: "Apartment", year: 2014 },
  { id: "hs-014", address: "120 Scrivener Drive", city: "Toronto", neighbourhood: "Lawrence Park", postal: "M4W 3X9", type: "Detached", status: "active", price: 3295000, beds: 5, baths: 5, parking: 3, sqft: 4500, lat: 43.7245, lng: -79.3889, style: "2-Storey", year: 2010 },
  { id: "hs-015", address: "55 Bamburgh Circle #1204", city: "Toronto", neighbourhood: "Agincourt", postal: "M1W 3V4", type: "Condo Apt", status: "sold", price: 549000, sold: 540000, beds: 2, baths: 2, parking: 1, sqft: 1000, lat: 43.8123, lng: -79.3215, style: "Apartment", year: 1989 },
  { id: "hs-016", address: "200 Town Centre Court", city: "Toronto", neighbourhood: "Scarborough Town Centre", postal: "M1P 4X8", type: "Condo Apt", status: "active", price: 589000, beds: 2, baths: 2, parking: 1, sqft: 880, lat: 43.7761, lng: -79.2578, style: "Apartment", year: 2017 },
  { id: "hs-017", address: "8 Rouge Hills Drive", city: "Toronto", neighbourhood: "Rouge", postal: "M1C 3J2", type: "Detached", status: "active", price: 1199000, beds: 4, baths: 3, parking: 4, sqft: 2800, lat: 43.8045, lng: -79.1489, style: "2-Storey", year: 1998 },
  { id: "hs-018", address: "72 Islington Avenue", city: "Toronto", neighbourhood: "Islington-City Centre West", postal: "M8V 3B6", type: "Semi-Detached", status: "active", price: 998000, beds: 3, baths: 2, parking: 2, sqft: 1650, lat: 43.6389, lng: -79.5212, style: "2-Storey", year: 1955 },
  { id: "hs-019", address: "15 The Queensway", city: "Toronto", neighbourhood: "High Park", postal: "M6R 1B4", type: "Townhouse", status: "sold", price: 1125000, sold: 1150000, beds: 3, baths: 3, parking: 1, sqft: 1800, lat: 43.6412, lng: -79.4621, style: "Stack", year: 2008 },
  { id: "hs-020", address: "90 Stadium Road #605", city: "Toronto", neighbourhood: "CityPlace", postal: "M5V 3W5", type: "Condo Apt", status: "active", price: 725000, beds: 1, baths: 1, parking: 1, sqft: 680, lat: 43.6401, lng: -79.3965, style: "Apartment", year: 2011 },
  { id: "hs-021", address: "312 Lakeshore Road W", city: "Mississauga", neighbourhood: "Port Credit", postal: "L5H 1G3", type: "Detached", status: "active", price: 1899000, beds: 4, baths: 3, parking: 3, sqft: 2600, lat: 43.5521, lng: -79.5865, style: "2-Storey", year: 1948 },
  { id: "hs-022", address: "3500 Hurontario Street #2408", city: "Mississauga", neighbourhood: "City Centre", postal: "L5B 1T1", type: "Condo Apt", status: "active", price: 629000, beds: 2, baths: 2, parking: 1, sqft: 820, lat: 43.5891, lng: -79.6445, style: "Apartment", year: 2019 },
  { id: "hs-023", address: "1450 Southdown Road", city: "Mississauga", neighbourhood: "Clarkson", postal: "L5J 2Z2", type: "Detached", status: "sold", price: 1349000, sold: 1320000, beds: 4, baths: 3, parking: 4, sqft: 2700, lat: 43.5123, lng: -79.6321, style: "2-Storey", year: 1992 },
  { id: "hs-024", address: "55 City Centre Drive #1801", city: "Mississauga", neighbourhood: "Square One", postal: "L5B 1M3", type: "Condo Apt", status: "active", price: 715000, beds: 2, baths: 2, parking: 1, sqft: 900, lat: 43.5935, lng: -79.6421, style: "Apartment", year: 2015 },
  { id: "hs-025", address: "2200 Bromsgrove Road", city: "Mississauga", neighbourhood: "Erin Mills", postal: "L5J 4A1", type: "Townhouse", status: "active", price: 849000, beds: 3, baths: 3, parking: 2, sqft: 1750, lat: 43.5489, lng: -79.6789, style: "Row", year: 2003 },
  { id: "hs-026", address: "88 Creditview Road", city: "Mississauga", neighbourhood: "Meadowvale", postal: "L5V 1X3", type: "Detached", status: "active", price: 1299000, beds: 4, baths: 4, parking: 4, sqft: 3000, lat: 43.6289, lng: -79.7123, style: "2-Storey", year: 2001 },
  { id: "hs-027", address: "15 Main Street S", city: "Brampton", neighbourhood: "Downtown Brampton", postal: "L6Y 1M8", type: "Semi-Detached", status: "sold", price: 799000, sold: 810000, beds: 3, baths: 2, parking: 2, sqft: 1600, lat: 43.6851, lng: -79.7598, style: "2-Storey", year: 1978 },
  { id: "hs-028", address: "100 Queen Street W #905", city: "Brampton", neighbourhood: "Downtown Brampton", postal: "L6X 1A4", type: "Condo Apt", status: "active", price: 549900, beds: 2, baths: 2, parking: 1, sqft: 850, lat: 43.6865, lng: -79.7612, style: "Apartment", year: 2021 },
  { id: "hs-029", address: "45 Sandalwood Parkway E", city: "Brampton", neighbourhood: "Sandalwood", postal: "L6Z 4S3", type: "Detached", status: "active", price: 1099000, beds: 4, baths: 4, parking: 4, sqft: 2900, lat: 43.7412, lng: -79.7489, style: "2-Storey", year: 2007 },
  { id: "hs-030", address: "8 Countryside Drive", city: "Brampton", neighbourhood: "Castlemore", postal: "L6P 2Y2", type: "Detached", status: "active", price: 1399000, beds: 5, baths: 4, parking: 4, sqft: 3400, lat: 43.7789, lng: -79.7123, style: "2-Storey", year: 2012 },
  { id: "hs-031", address: "120 Bathurst Glen Drive", city: "Vaughan", neighbourhood: "Thornhill", postal: "L4J 8X6", type: "Detached", status: "active", price: 1788000, beds: 4, baths: 4, parking: 4, sqft: 3100, lat: 43.8123, lng: -79.4567, style: "2-Storey", year: 2004 },
  { id: "hs-032", address: "9000 Bathurst Street #712", city: "Vaughan", neighbourhood: "Thornhill", postal: "L4J 8A7", type: "Condo Apt", status: "sold", price: 689000, sold: 675000, beds: 2, baths: 2, parking: 1, sqft: 950, lat: 43.8098, lng: -79.4621, style: "Apartment", year: 2010 },
  { id: "hs-033", address: "55 Vellore Woods Boulevard", city: "Vaughan", neighbourhood: "Vellore Village", postal: "L4H 2T8", type: "Detached", status: "active", price: 1499000, beds: 4, baths: 4, parking: 4, sqft: 3200, lat: 43.8489, lng: -79.5489, style: "2-Storey", year: 2015 },
  { id: "hs-034", address: "200 Apple Mill Road", city: "Vaughan", neighbourhood: "Woodbridge", postal: "L4K 0J8", type: "Townhouse", status: "active", price: 999000, beds: 3, baths: 3, parking: 2, sqft: 1900, lat: 43.7956, lng: -79.5123, style: "Row", year: 2018 },
  { id: "hs-035", address: "28 Markville Road", city: "Markham", neighbourhood: "Unionville", postal: "L3R 4V6", type: "Detached", status: "active", price: 1688000, beds: 4, baths: 4, parking: 4, sqft: 3000, lat: 43.8689, lng: -79.3123, style: "2-Storey", year: 1999 },
  { id: "hs-036", address: "8339 Kennedy Road #2105", city: "Markham", neighbourhood: "Milliken", postal: "L3R 5T5", type: "Condo Apt", status: "active", price: 599000, beds: 2, baths: 2, parking: 1, sqft: 800, lat: 43.8456, lng: -79.3012, style: "Apartment", year: 2016 },
  { id: "hs-037", address: "15 Warden Avenue", city: "Markham", neighbourhood: "Cornell", postal: "L6E 1E4", type: "Townhouse", status: "sold", price: 889000, sold: 905000, beds: 3, baths: 3, parking: 2, sqft: 1850, lat: 43.8891, lng: -79.2489, style: "Row", year: 2014 },
  { id: "hs-038", address: "50 Bur Oak Avenue", city: "Markham", neighbourhood: "Wismer", postal: "L6C 0A2", type: "Detached", status: "active", price: 1429000, beds: 4, baths: 4, parking: 4, sqft: 3100, lat: 43.9012, lng: -79.2789, style: "2-Storey", year: 2009 },
  { id: "hs-039", address: "100 Yonge Street N", city: "Richmond Hill", neighbourhood: "Downtown Richmond Hill", postal: "L4C 1A1", type: "Condo Apt", status: "active", price: 679000, beds: 2, baths: 2, parking: 1, sqft: 880, lat: 43.8823, lng: -79.4401, style: "Apartment", year: 2017 },
  { id: "hs-040", address: "22 Bernard Avenue", city: "Richmond Hill", neighbourhood: "Oak Ridges", postal: "L4E 2V6", type: "Detached", status: "active", price: 1599000, beds: 4, baths: 4, parking: 4, sqft: 3300, lat: 43.9456, lng: -79.4489, style: "2-Storey", year: 2006 },
  { id: "hs-041", address: "8 Observatory Lane", city: "Richmond Hill", neighbourhood: "Bayview Hill", postal: "L4C 0G7", type: "Detached", status: "sold", price: 2199000, sold: 2150000, beds: 5, baths: 5, parking: 4, sqft: 4200, lat: 43.8712, lng: -79.4012, style: "2-Storey", year: 2011 },
  { id: "hs-042", address: "215 Lakeshore Road E", city: "Oakville", neighbourhood: "Old Oakville", postal: "L6J 1H5", type: "Detached", status: "active", price: 2495000, beds: 4, baths: 4, parking: 2, sqft: 2800, lat: 43.4456, lng: -79.6689, style: "2-Storey", year: 1935 },
  { id: "hs-043", address: "1500 Cornwall Road #802", city: "Oakville", neighbourhood: "College Park", postal: "L6J 7W5", type: "Condo Apt", status: "active", price: 799000, beds: 2, baths: 2, parking: 1, sqft: 1050, lat: 43.4621, lng: -79.6856, style: "Apartment", year: 2013 },
  { id: "hs-044", address: "35 Bronte Road", city: "Oakville", neighbourhood: "Bronte", postal: "L6L 3B7", type: "Townhouse", status: "active", price: 1188000, beds: 3, baths: 3, parking: 2, sqft: 2000, lat: 43.3923, lng: -79.7123, style: "Row", year: 2019 },
  { id: "hs-045", address: "88 North Shore Boulevard", city: "Burlington", neighbourhood: "Aldershot", postal: "L7T 1A1", type: "Detached", status: "sold", price: 1299000, sold: 1275000, beds: 3, baths: 3, parking: 2, sqft: 2200, lat: 43.3123, lng: -79.8456, style: "Bungalow", year: 1962 },
  { id: "hs-046", address: "400 Appleby Line #1104", city: "Burlington", neighbourhood: "Orchard", postal: "L7L 1C5", type: "Condo Apt", status: "active", price: 589000, beds: 2, baths: 2, parking: 1, sqft: 900, lat: 43.3689, lng: -79.8012, style: "Apartment", year: 2018 },
  { id: "hs-047", address: "12 Brock Street S", city: "Whitby", neighbourhood: "Downtown Whitby", postal: "L1N 4J8", type: "Semi-Detached", status: "active", price: 749000, beds: 3, baths: 2, parking: 2, sqft: 1550, lat: 43.8789, lng: -78.9423, style: "2-Storey", year: 1985 },
  { id: "hs-048", address: "500 Dundas Street W", city: "Whitby", neighbourhood: "Pringle Creek", postal: "L1N 2N2", type: "Detached", status: "active", price: 999000, beds: 4, baths: 3, parking: 4, sqft: 2600, lat: 43.8912, lng: -78.9589, style: "2-Storey", year: 2002 },
  { id: "hs-049", address: "75 Kingston Road E", city: "Ajax", neighbourhood: "South Ajax", postal: "L1S 4S7", type: "Townhouse", status: "sold", price: 699000, sold: 710000, beds: 3, baths: 3, parking: 2, sqft: 1700, lat: 43.8456, lng: -79.0212, style: "Row", year: 2008 },
  { id: "hs-050", address: "20 Glenanna Road", city: "Pickering", neighbourhood: "Rouge Hill", postal: "L1V 6N8", type: "Detached", status: "active", price: 1149000, beds: 4, baths: 3, parking: 4, sqft: 2750, lat: 43.8212, lng: -79.0989, style: "2-Storey", year: 1996 },
];

function photosFor(i: number): string[] {
  return [
    PHOTOS[i % PHOTOS.length],
    PHOTOS[(i + 3) % PHOTOS.length],
    PHOTOS[(i + 5) % PHOTOS.length],
    PHOTOS[(i + 7) % PHOTOS.length],
    PHOTOS[(i + 9) % PHOTOS.length],
  ];
}

function schoolsFor(city: string): Listing["schools"] {
  const base = [
    { name: `${city} Public School`, type: "Elementary", rating: 7.8 + (city.length % 20) / 10, distance_km: 0.6 },
    { name: `${city} Collegiate`, type: "Secondary", rating: 7.2 + (city.length % 15) / 10, distance_km: 1.4 },
    { name: "St. Michael Catholic School", type: "Elementary", rating: 8.1, distance_km: 1.1 },
  ];
  return base;
}

function amenitiesFor(n: string): Listing["amenities"] {
  return [
    { name: `${n} Park`, type: "Park", distance_km: 0.4 },
    { name: "TTC / GO Transit", type: "Transit", distance_km: 0.8 },
    { name: "Grocery Store", type: "Shopping", distance_km: 0.7 },
    { name: "Community Centre", type: "Recreation", distance_km: 1.2 },
  ];
}

function comparablesFor(spec: SeedSpec): Listing["comparables"] {
  return [
    {
      address: `Near ${spec.neighbourhood} Comp A`,
      sold_price: Math.round(spec.price * 0.96),
      sold_date: "2025-11-12",
      beds: spec.beds,
      baths: spec.baths,
      sqft: spec.sqft - 80,
      distance_km: 0.5,
    },
    {
      address: `Near ${spec.neighbourhood} Comp B`,
      sold_price: Math.round(spec.price * 1.03),
      sold_date: "2025-10-03",
      beds: spec.beds,
      baths: Math.max(1, spec.baths - 1),
      sqft: spec.sqft + 120,
      distance_km: 0.9,
    },
    {
      address: `Near ${spec.neighbourhood} Comp C`,
      sold_price: Math.round(spec.price * 0.92),
      sold_date: "2025-08-21",
      beds: Math.max(1, spec.beds - 1),
      baths: spec.baths,
      sqft: spec.sqft - 150,
      distance_km: 1.3,
    },
  ];
}

export function buildListings(): Listing[] {
  return SPECS.map((spec, i) => {
    const est = Math.round(spec.price * (0.97 + (i % 5) * 0.01));
    const listedAt = new Date(Date.UTC(2025, 10, 1 + (i % 28)));
    const dom = 5 + (i % 45);
    const history =
      spec.status === "sold"
        ? [
            { date: listedAt.toISOString().slice(0, 10), event: "Listed", price: spec.price },
            {
              date: new Date(listedAt.getTime() + dom * 86400000).toISOString().slice(0, 10),
              event: "Sold",
              price: spec.sold ?? spec.price,
            },
          ]
        : [
            { date: "2021-06-15", event: "Previous Sale", price: Math.round(spec.price * 0.72) },
            { date: listedAt.toISOString().slice(0, 10), event: "Listed", price: spec.price },
            ...(i % 4 === 0
              ? [
                  {
                    date: new Date(listedAt.getTime() + 14 * 86400000).toISOString().slice(0, 10),
                    event: "Price Change",
                    price: Math.round(spec.price * 0.97),
                  },
                ]
              : []),
          ];

    return {
      id: spec.id,
      mls_number: `C${8000000 + i}`,
      status: spec.status,
      address: spec.address,
      city: spec.city,
      neighbourhood: spec.neighbourhood,
      postal_code: spec.postal,
      property_type: spec.type,
      list_price: i % 4 === 0 && spec.status === "active" ? Math.round(spec.price * 0.97) : spec.price,
      sold_price: spec.sold ?? null,
      beds: spec.beds,
      baths: spec.baths,
      parking: spec.parking,
      sqft: spec.sqft,
      lot_size: spec.type.includes("Condo") ? null : `${30 + (i % 20)} x ${100 + (i % 40)} ft`,
      taxes: Math.round(spec.price * 0.008),
      maintenance_fee: spec.type.includes("Condo") || spec.type === "Townhouse" ? 350 + (i % 20) * 25 : null,
      days_on_market: dom,
      listed_at: listedAt.toISOString().slice(0, 10),
      sold_at:
        spec.status === "sold"
          ? new Date(listedAt.getTime() + dom * 86400000).toISOString().slice(0, 10)
          : null,
      description: `SYNTHETIC DEMO DATA — ${spec.style} ${spec.type.toLowerCase()} in ${spec.neighbourhood}, ${spec.city}. Bright principal rooms, updated kitchen, and a layout suited for modern living. Close to transit, schools, and everyday amenities. This listing is seeded for the SigmaIQ prototype and is not a live MLS record.`,
      features: [
        "Updated kitchen",
        "Hardwood floors",
        "Central air",
        spec.parking >= 2 ? "Double garage" : "Parking",
        "Close to transit",
        i % 2 === 0 ? "Finished basement" : "Open concept living",
      ],
      photos: photosFor(i),
      lat: spec.lat,
      lng: spec.lng,
      sigma_estimate: est,
      estimate_low: Math.round(est * 0.94),
      estimate_high: Math.round(est * 1.06),
      rental_estimate: Math.round(spec.price * 0.0035),
      price_history: history,
      schools: schoolsFor(spec.city),
      amenities: amenitiesFor(spec.neighbourhood),
      comparables: comparablesFor(spec),
      brokerage: "SigmaIQ Demo Realty Inc.",
      agent_name: ["Priya Chen", "Marcus Lee", "Sofia Alvarez", "Daniel Park"][i % 4],
      year_built: spec.year,
      style: spec.style,
      basement: i % 3 === 0 ? "Finished" : i % 3 === 1 ? "Partially Finished" : "Unfinished",
      heating: "Forced Air / Gas",
    };
  });
}

export const USERS = [
  { id: "ankit", name: "Ankit", role: "buyer", avatar_color: "#28A3B3" },
  { id: "victor", name: "Victor", role: "buyer", avatar_color: "#2F6FED" },
  { id: "koel", name: "Koel", role: "buyer", avatar_color: "#C45C8A" },
  { id: "john", name: "John", role: "buyer", avatar_color: "#3D8B6E" },
  { id: "alex", name: "Alex", role: "buyer", avatar_color: "#D97706" },
  { id: "greg", name: "Greg", role: "buyer", avatar_color: "#7C3AED" },
  { id: "carly", name: "Carly", role: "buyer", avatar_color: "#DC2626" },
  { id: "samantha", name: "Samantha", role: "buyer", avatar_color: "#0F766E" },
] as const;
