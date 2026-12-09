type Values = ReadonlyMap<string, string | null | undefined>;

const FEATURES: [string, string][] = [
  ["open_plan", "Open-plan layouts"],
  ["office", "A home office or den"],
  ["outdoor", "Private outdoor space"],
  ["ensuite", "An en suite"],
  ["updated_kitchen", "An updated kitchen"],
  ["island", "A kitchen island"],
  ["finished_basement", "A finished basement"],
  ["separate_entry", "A separate entrance"],
  ["second_kitchen", "A second kitchen"],
  ["main_laundry", "Main-floor laundry"],
];

const AMENITIES: [string, string][] = [
  ["highway", "a highway junction"],
  ["big_box", "a big-box store"],
  ["schools", "a school"],
  ["grocery", "a grocery store"],
  ["go", "a GO station"],
  ["transit", "local transit"],
  ["health", "a hospital"],
];

function raw(values: Values, id: string) {
  const value = values.get(id);
  return value?.trim() ? value : null;
}

function head(value: string) {
  return value.split(" — ")[0].trim();
}

function counted(value: string | null) {
  if (!value) return [];
  return head(value).split(" · ").flatMap((part) => {
    const weighted = /^(.+?), weight (\d+)/.exec(part.trim());
    if (weighted) return [{ name: weighted[1], count: Number(weighted[2]) }];
    const match = /^(.+?) \((\d+)\)$/.exec(part.trim());
    return match ? [{ name: match[1], count: Number(match[2]) }] : [];
  });
}

function joinAnd(items: string[]) {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function typeWord(name: string, count: number) {
  const lower = name.toLowerCase();
  if (lower === "detached" || lower === "semi-detached") return count === 1 ? `${lower} home` : `${lower} homes`;
  if (lower === "land") return count === 1 ? "vacant-land listing" : "vacant-land listings";
  if (count === 1) return lower;
  return lower.endsWith("s") ? lower : `${lower}s`;
}

function spec(value: string | null) {
  if (!value) return null;
  return head(value).replace(/ median$/, "").replace(/^1 bedrooms$/, "1 bedroom").replace(/^1 bathrooms$/, "1 bathroom");
}

function fraction(value: string | null) {
  const match = value ? /^(\d+) of (\d+)/.exec(value) : null;
  return match ? { hit: Number(match[1]), total: Number(match[2]) } : null;
}

function propertyFinding(values: Values) {
  const sentences: string[] = [];
  const types = counted(raw(values, "type"));
  const kind = (item: { name: string }) => typeWord(item.name, 2);
  if (types.length === 1) {
    sentences.push(`They lean toward ${kind(types[0])}.`);
  } else if (types.length) {
    const [lead, ...rest] = types;
    const notable = rest.filter((item) => item.count >= lead.count * 0.2);
    const mostly = lead.count >= (notable[0]?.count ?? 0) * 2;
    sentences.push(mostly
      ? `They lean toward ${kind(lead)}${notable.length ? `, with some ${joinAnd(notable.slice(0, 2).map(kind))}` : ""}.`
      : `They look across a mix of ${joinAnd([lead, ...notable].slice(0, 3).map(kind))}.`);
  }
  const specs = [spec(raw(values, "beds")), spec(raw(values, "baths")), spec(raw(values, "size"))?.replace(" sq ft", " square feet")].filter((item): item is string => !!item);
  if (specs.length) sentences.push(`The homes tend to have ${joinAnd(specs)}.`);
  const parking = counted(raw(values, "parking"));
  const parkingPhrase = (name: string) => {
    const lower = name.toLowerCase();
    if (lower === "garage") return "a garage";
    if (lower === "driveway") return "a driveway";
    if (lower === "underground") return "underground parking";
    if (lower === "carport") return "a carport";
    if (lower === "none stated") return "no stated parking";
    return lower;
  };
  if (parking.length) sentences.push(`Parking is usually ${parking.slice(0, 2).map((item) => parkingPhrase(item.name)).join(" or ")}.`);
  const garage = counted(raw(values, "garage_capacity"));
  const bays = Number(garage[0]?.name.match(/^(\d+)/)?.[1]);
  const garageWord = bays === 1 ? "a single garage" : bays === 2 ? "a double garage" : bays === 3 ? "a triple garage" : bays ? `a ${bays}-bay garage` : "";
  if (garageWord) sentences.push(`Garage space is usually ${garageWord}.`);
  const searchedTypes = counted(raw(values, "searched_type"));
  if (searchedTypes.length) sentences.push(`Their searches are usually for ${joinAnd(searchedTypes.slice(0, 3).map(kind))}.`);
  const searchedBeds = counted(raw(values, "searched_beds"));
  if (searchedBeds.length) sentences.push(`They usually look for ${joinAnd(searchedBeds.slice(0, 2).map((item) => item.name.replace("+", " or more bedrooms")))}.`);
  return sentences.join(" ");
}

function layoutFinding(values: Values) {
  const found = FEATURES.flatMap(([id, label]) => {
    const value = raw(values, id);
    const weighted = value ? /weight (\d+) of (\d+)/.exec(value) : null;
    const homes = value ? /^(\d+) of (\d+) homes/.exec(value) : null;
    const count = weighted ? Number(weighted[1]) : homes ? Number(homes[1]) : 0;
    const total = weighted ? Number(weighted[2]) : homes ? Number(homes[2]) : 0;
    if (!count || !total) return [];
    return [{ label, count, total }];
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  if (!found.length) return "None of the tracked layout features showed up on the homes they viewed.";
  const groups = new Map<string, string[]>();
  for (const feature of found.slice(0, 4)) {
    const share = feature.total ? feature.count / feature.total : 0;
    const tone = share >= 0.66 ? "usually" : share >= 0.33 ? "often" : "sometimes";
    const label = feature.label.charAt(0).toLowerCase() + feature.label.slice(1);
    const list = groups.get(tone) ?? [];
    list.push(label);
    groups.set(tone, list);
  }
  const lead: Record<string, string> = {
    usually: "They lean toward homes with",
    often: "They often include",
    sometimes: "They sometimes include",
  };
  return ["usually", "often", "sometimes"].flatMap((tone) => {
    const items = groups.get(tone);
    return items?.length ? [`${lead[tone]} ${joinAnd(items)}.`] : [];
  }).join(" ");
}

function checked(value: string | null, label: string) {
  if (!value) return [];
  return value.split("; ").flatMap((part) => {
    const weighted = /weight (\d+) of (\d+)/.exec(part);
    const match = weighted ?? /(\d+) of (\d+) checked/.exec(part);
    if (!match || Number(match[1]) === 0) return [];
    const kind = part.startsWith("Parks/trails") ? "a park or trail"
      : part.startsWith("recreation") ? "a recreation centre" : label;
    return [{ kind, hit: Number(match[1]), total: Number(match[2]) }];
  });
}

function locationFinding(values: Values) {
  const sentences: string[] = [];
  const cities = counted(raw(values, "city")).slice(0, 3);
  const neighbourhoods = counted(raw(values, "neighbourhood")).slice(0, 3);
  if (cities.length) sentences.push(`They lean toward ${joinAnd(cities.map((item) => item.name))}.`);
  if (neighbourhoods.length) sentences.push(`Neighbourhoods that come up most are ${joinAnd(neighbourhoods.map((item) => item.name))}.`);
  const nearby = [
    ...AMENITIES.flatMap(([id, label]) => checked(raw(values, id), label)),
    ...checked(raw(values, "parks"), "a park or trail"),
  ];
  const common = nearby.filter((item) => item.hit / item.total >= 0.5);
  if (common.length) {
    sentences.push(`Most checked addresses are near ${joinAnd(common.slice(0, 4).map((item) => item.kind))}.`);
  }
  return sentences.join(" ");
}

function priceFinding(values: Values) {
  const sentences: string[] = [];
  const asking = raw(values, "asking");
  const askingMatch = asking ? /^(\$[\d,]+) median(?: \((\$[\d,]+)[–-](\$[\d,]+)\))?/.exec(head(asking)) : null;
  if (askingMatch) {
    sentences.push(askingMatch[2]
      ? `Asking prices sit around ${askingMatch[1]}, from ${askingMatch[2]} to ${askingMatch[3]}.`
      : `Asking prices sit around ${askingMatch[1]}.`);
  }
  const ceiling = raw(values, "price_cap");
  const ceilingMatch = ceiling ? /^(\$[\d,]+) latest entered/.exec(ceiling) : null;
  if (ceilingMatch) sentences.push(`Their latest search went up to ${ceilingMatch[1]}.`);
  const floor = raw(values, "price_floor");
  const floorMatch = floor ? /^(\$[\d,]+) latest entered/.exec(floor) : null;
  if (floorMatch) sentences.push(`They have also set a floor around ${floorMatch[1]}.`);
  const perFoot = raw(values, "price_sqft");
  const perFootMatch = perFoot ? /^(\$[\d,]+\/sq ft)/.exec(head(perFoot)) : null;
  if (perFootMatch) sentences.push(`That works out to about ${perFootMatch[1].replace("/sq ft", " per square foot")}.`);
  const calculator = raw(values, "calculator");
  const runs = calculator ? /^(\d+) runs? recorded/.exec(calculator) : null;
  if (runs && Number(runs[1]) > 0) sentences.push("They have used the mortgage calculator.");
  return sentences.join(" ");
}

function activeSeconds(value: string) {
  const minutes = /([\d.]+) min active/.exec(value);
  if (minutes) return Number(minutes[1]) * 60;
  const seconds = /([\d.]+) s active/.exec(value);
  return seconds ? Number(seconds[1]) : 0;
}

function browsingFinding(values: Values) {
  const sentences: string[] = [];
  const opened = Number(raw(values, "opened")?.match(/^(\d+)/)?.[1] ?? 0);
  const watched = fraction(raw(values, "watched"));
  const searchCount = Number(raw(values, "searches")?.match(/^(\d+)/)?.[1] ?? 0);
  if (searchCount > 0) sentences.push(searchCount >= 8 ? "They have been searching actively." : "They have run a few searches.");
  if (opened) {
    const scale = opened >= 15 ? "a wide set of homes" : opened >= 5 ? "several homes" : "a few homes";
    const saved = watched?.hit ? ", and saved some" : "";
    sentences.push(`They have opened ${scale}${saved}.`);
  }
  const returns = fraction(raw(values, "returns"));
  const requests = Number(raw(values, "requests")?.match(/^(\d+)/)?.[1] ?? 0);
  if (returns?.hit) sentences.push("They have gone back to some of those homes.");
  if (requests > 0) sentences.push(requests > 1 ? "They have asked for more than one viewing." : "They have asked for a viewing.");
  const galleries = fraction(raw(values, "galleries"));
  if (galleries?.hit) sentences.push("They enlarge photos rather than only scanning the gallery.");
  const habit = raw(values, "photo_habit")?.split(" · ")[0];
  const habitLead = habit ? /^(.+?) \(/.exec(habit) : null;
  if (habitLead) sentences.push(`They spend longer on ${habitLead[1]}.`);
  const rooms: [string, string][] = [
    ["kitchen_photos", "kitchen"],
    ["bed_bath_photos", "bedroom and bathroom"],
    ["outdoor_photos", "exterior and outdoor"],
  ];
  const busiest = rooms.flatMap(([id, label]) => {
    const value = raw(values, id);
    return value ? [{ label, value, seconds: activeSeconds(value) }] : [];
  }).sort((a, b) => b.seconds - a.seconds)[0];
  const cue = habitLead ? null : busiest ? /visible in opened images: ([^,·]+)/.exec(busiest.value) : null;
  if (busiest && cue) {
    const feature = cue[1].replace(/ \(\d+\)$/, "");
    const shown = feature.replace(/^visible /, "");
    sentences.push(feature.startsWith("visible ")
      ? `They spend the most time on ${busiest.label} photos, where a ${shown} can be seen.`
      : `They spend the most time on ${busiest.label} photos, where a ${feature} shows up.`);
  }
  return sentences.join(" ");
}

const FINDINGS: Record<string, (values: Values) => string> = {
  "Property & parking": propertyFinding,
  "Layout & features": layoutFinding,
  "Location & access": locationFinding,
  "Price & costs": priceFinding,
  "Browsing & photo attention": browsingFinding,
};

export function categoryFinding(title: string, values: Values) {
  const text = FINDINGS[title]?.(values).trim();
  return text || "Not enough return visits or long looks to read a pattern.";
}
