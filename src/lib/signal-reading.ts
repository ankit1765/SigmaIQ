const CHOICE_SIGNALS = new Set(["type", "garage_capacity", "garage_type", "parking", "city", "neighbourhood"]);
const MEDIAN_SIGNALS = new Set(["beds", "baths", "size", "storeys", "lot", "age", "asking", "price_sqft", "tax", "fees", "market_days"]);
const FEATURE_SIGNALS = new Set([
  "finished_basement", "separate_entry", "second_kitchen", "updated_kitchen", "island",
  "open_plan", "main_laundry", "ensuite", "outdoor", "office",
]);
const AMENITY_SIGNALS = new Set(["highway", "big_box", "go", "transit", "schools", "grocery", "health"]);

export type SignalReading = { preference: string | null; steps: string[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (part: number, whole: number) => whole ? Math.round((part / whole) * 100) : 0;

function listOf(items: string[]) {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function tone(share: number) {
  return share >= 0.66 ? "Usually" : share >= 0.33 ? "Often" : share > 0 ? "Sometimes" : "Rarely";
}

function choiceReading(value: string): SignalReading {
  const [choicesText, coverage = ""] = value.split(" — ");
  const choices = choicesText.split(" · ").flatMap((part) => {
    const match = /^(.+?), weight (\d+) from (\d+) homes?$/.exec(part.trim());
    return match ? [{ name: match[1], weight: Number(match[2]), homes: Number(match[3]) }] : [];
  });
  if (!choices.length) return { preference: value, steps: [] };
  const [lead] = choices;
  const close = choices.filter((choice, index) => index === 0 || choice.weight >= lead.weight * 0.2).slice(0, 3);
  const total = Number(/^(\d+)/.exec(coverage)?.[1] ?? choices.reduce((sum, choice) => sum + choice.homes, 0));
  const steps = [
    `We looked at ${plural(total, "home")} they opened that stated this detail.`,
    "Each home counts by its weight: 1 for a quick look, more for a return visit or a long look.",
    ...choices.slice(0, 5).map((choice) => `${choice.name}: ${plural(choice.homes, "home")}, counted at a combined weight of ${choice.weight}.`),
    close.length === 1
      ? `${lead.name} carries the most weight, so that is the preference.`
      : `${listOf(close.map((choice) => choice.name))} carry similar weight, so each is shown.`,
  ];
  return { preference: listOf(close.map((choice) => choice.name)), steps };
}

function medianReading(value: string): SignalReading {
  const match = /^(.+?) median(?: \((.+?)[–-](.+?)\))?(?: — (\d+) listings? with data)?$/.exec(value);
  if (!match) return { preference: value, steps: [] };
  const [, pick, low, high, count] = match;
  const steps = [
    `We took the stated value from ${count ? plural(Number(count), "home") : "each home"} they opened.`,
    "Each home counts by its weight: 1 for a quick look, more for a return visit or a long look.",
    "We lined the values up and found the point where half of the total weight is reached.",
    `That point is ${pick}.${low ? ` Values ran from ${low} to ${high}.` : ""}`,
  ];
  return { preference: pick, steps };
}

function featureReading(value: string): SignalReading {
  const match = /^(\d+) of (\d+) homes(?: · weight (\d+) of (\d+))?/.exec(value);
  if (!match) return { preference: value, steps: [] };
  const [, found, readable, hit, whole] = match.map(Number);
  const share = whole ? hit / whole : readable ? found / readable : 0;
  const steps = [
    `We could read ${plural(readable, "home")} they opened, from the listing text or from photos they studied.`,
    `${found === 0 ? "None" : `${found} of them`} show this feature.`,
    ...(whole
      ? [`Those homes make up ${percent(hit, whole)}% of the total weight (${hit} of ${whole}), because return visits and long looks count more than a quick look.`]
      : []),
    `That reads as “${tone(share).toLowerCase()}”.`,
  ];
  return { preference: found === 0 ? "Not seen" : `${tone(share)} present`, steps };
}

function amenityPart(label: string, part: string) {
  const match = /^(\d+) of (\d+) checked(?: · weight (\d+) of (\d+))? within ([^·]+?)(?: · closest: (.+?))?(?: · (\d+) not checked)?$/.exec(part.trim());
  if (!match) return null;
  const [, hit, checked, weightHit, weightAll, radius, closest, unchecked] = match;
  const share = weightAll ? Number(weightHit) / Number(weightAll) : Number(hit) / Number(checked);
  const steps = [
    `${label ? `${label}: we` : "We"} checked ${plural(Number(checked), "address", "addresses")} within ${radius.trim()} (straight line), and ${Number(hit) === 0 ? "none" : hit} had a match.`,
    ...(weightAll ? [`Those matches make up ${percent(Number(weightHit), Number(weightAll))}% of the total weight, because return visits and long looks count more.`] : []),
    ...(closest && closest !== "no mapped match" ? [`The closest was ${closest}.`] : []),
    ...(unchecked ? [`${plural(Number(unchecked), "address", "addresses")} could not be checked.`] : []),
  ];
  return { label, tone: tone(share), steps };
}

function amenityReading(id: string, value: string): SignalReading {
  const raw = value.split("; ").map((part) => {
    const colon = part.indexOf(": ");
    return colon > -1 && /^(Parks\/trails|recreation centres)/i.test(part)
      ? { label: part.slice(0, colon).replace(/^./, (c) => c.toUpperCase()), text: part.slice(colon + 2) }
      : { label: "", text: part };
  });
  const parts = raw.map(({ label, text }) => amenityPart(label, text));
  if (parts.some((part) => !part)) return { preference: value, steps: [] };
  const read = parts as NonNullable<ReturnType<typeof amenityPart>>[];
  const single = read.length === 1;
  return {
    preference: single ? `${read[0].tone} nearby` : read.map((part) => `${part.label}: ${part.tone.toLowerCase()} nearby`).join("\n"),
    steps: read.flatMap((part) => part.steps),
  };
}

function searchReading(id: string, value: string): SignalReading {
  const [listText, coverage = ""] = value.split(" — ");
  const items = listText.split(" · ").flatMap((part) => {
    const match = /^(.+?) \((\d+)\)$/.exec(part.trim());
    return match ? [{ name: match[1], count: Number(match[2]) }] : [];
  });
  if (!items.length) return { preference: value, steps: [] };
  const total = Number(/^(\d+)/.exec(coverage)?.[1] ?? items.reduce((sum, item) => sum + item.count, 0));
  const close = items.filter((item, index) => index === 0 || item.count >= items[0].count * 0.2).slice(0, 3);
  const beds = id === "searched_beds";
  const show = (name: string) => beds ? name : name.toLowerCase().replace(/^./, (c) => c.toUpperCase());
  const preference = `${listOf(close.map((item) => show(item.name)))}${beds ? " bedrooms" : ""}`;
  return {
    preference,
    steps: [
      `We counted each saved search once, ${beds ? "when it set a bedroom minimum" : "when it picked a property type"}. Blank and “any” choices are skipped.`,
      `That gave ${plural(total, "search", "searches")}.`,
      ...items.slice(0, 5).map((item) => `${show(item.name)}${beds ? " bedrooms" : ""}: ${plural(item.count, "search", "searches")}.`),
      close.length === 1
        ? `${show(close[0].name)}${beds ? " bedrooms" : ""} was used most, so that is the preference.`
        : `${listOf(close.map((item) => `${show(item.name)}${beds ? " bedrooms" : ""}`))} were each used often, so each is shown.`,
    ],
  };
}

function limitReading(value: string, kind: "ceiling" | "floor"): SignalReading {
  const match = /^(\$[\d,]+) latest entered · (\d+) distinct/.exec(value);
  if (!match) return { preference: value, steps: [] };
  const [, amount, distinct] = match;
  return {
    preference: kind === "ceiling" ? `Up to ${amount}` : `From ${amount}`,
    steps: [
      `We read every saved search for a ${kind === "ceiling" ? "maximum" : "minimum"} price.`,
      `${plural(Number(distinct), "different value was", "different values were")} entered over time.`,
      `The most recent search that set a price range used ${amount}, so that is shown.`,
      "A search filter is a search choice. It does not prove a budget.",
    ],
  };
}

function plainReading(id: string, value: string): SignalReading | null {
  let match: RegExpExecArray | null;
  switch (id) {
    case "over_cap": {
      match = /^(\d+) of (\d+)/.exec(value);
      if (!match) return null;
      const [hit, whole] = [Number(match[1]), Number(match[2])];
      return {
        preference: hit === 0 ? "Stayed within their ceiling" : `${tone(hit / whole)} above their ceiling`,
        steps: [
          `We compared ${plural(whole, "opened home")} that had an asking price and an active price ceiling in the search before it.`,
          `${hit === 0 ? "None" : `${hit} of them`} asked more than that ceiling.`,
          "A search ceiling is not a financing limit.",
        ],
      };
    }
    case "payment": {
      match = /^(.+?) median — (\d+)/.exec(value);
      if (!match) return null;
      return {
        preference: `About ${match[1].replace("/mo", " a month")}`,
        steps: [
          `The mortgage calculator produced ${plural(Number(match[2]), "monthly payment")} using the buyer’s own choices.`,
          "We took the middle payment.",
          "This is a scenario they tried, not a payment they qualify for.",
        ],
      };
    }
    case "calculator": {
      match = /^(\d+) runs? recorded across (\d+)/.exec(value);
      if (!match) return null;
      const runs = Number(match[1]);
      return {
        preference: runs ? "Used it" : "Not used",
        steps: [`We found ${plural(runs, "mortgage calculator run")}${runs ? ` across ${plural(Number(match[2]), "home")}` : ""}.`],
      };
    }
    case "price_changes": {
      match = /^(\d+) of (\d+)/.exec(value);
      if (!match) return null;
      const [hit, whole] = [Number(match[1]), Number(match[2])];
      return {
        preference: hit === 0 ? "No price changes seen" : "Saw price changes",
        steps: [
          `${plural(whole, "home")} they came back to had an asking price recorded on two separate visits.`,
          `${hit === 0 ? "None" : `${hit} of them`} showed a different price the second time.`,
        ],
      };
    }
    case "opened": {
      match = /^(\d+)/.exec(value);
      if (!match) return null;
      return { preference: plural(Number(match[1]), "home"), steps: [`We counted each distinct home they opened once, including quick looks.`] };
    }
    case "searches": {
      match = /^(\d+)/.exec(value);
      if (!match) return null;
      return { preference: plural(Number(match[1]), "search", "searches"), steps: ["We counted every saved search, including searches after the viewing request. Blank filters still count as a search."] };
    }
    case "returns": {
      match = /^(\d+) of (\d+)/.exec(value);
      if (!match) return null;
      const [hit, whole] = [Number(match[1]), Number(match[2])];
      return {
        preference: hit === 0 ? "No homes revisited" : `Came back to ${plural(hit, "home")}`,
        steps: [
          `${plural(whole, "opened home")} had separate visits tracked.`,
          `${hit === 0 ? "None" : `${hit} of them`} had two or more separate visits. Page refreshes are not counted.`,
        ],
      };
    }
    case "active": {
      match = /^(.+?) median — (\d+)/.exec(value);
      if (!match) return null;
      return {
        preference: `About ${match[1]} per home`,
        steps: [
          `For ${plural(Number(match[2]), "opened home")} we added up the time the page was in front of them. The timer pauses when the tab is hidden or idle.`,
          `We took the middle value, which is ${match[1]}.`,
        ],
      };
    }
    case "sessions": {
      match = /^(\d+)/.exec(value);
      if (!match) return null;
      return { preference: plural(Number(match[1]), "session"), steps: ["We counted distinct browsing sessions on the homes they opened. Older views without a session are left out."] };
    }
    case "watched": {
      match = /^(\d+) of (\d+)/.exec(value);
      if (!match) return null;
      const [hit, whole] = [Number(match[1]), Number(match[2])];
      return {
        preference: hit === 0 ? "None saved" : `Saved ${plural(hit, "home")}`,
        steps: [
          `We checked the latest save action on ${plural(whole, "opened home")}.`,
          `${hit === 0 ? "None" : `${hit} of them`} ended up saved. A home that was not saved is not a rejection.`,
        ],
      };
    }
    case "requests": {
      match = /^(\d+)/.exec(value);
      if (!match) return null;
      return { preference: plural(Number(match[1]), "viewing request"), steps: ["We counted each submitted request once. Opening the form is not a request."] };
    }
    case "galleries": {
      match = /^(\d+) of (\d+)/.exec(value);
      if (!match) return null;
      const [hit, whole] = [Number(match[1]), Number(match[2])];
      return {
        preference: hit === 0 ? "Did not enlarge photos" : `Enlarged photos on ${plural(hit, "home")}`,
        steps: [
          `${plural(whole, "opened home")} had a photo gallery we could track.`,
          `${hit === 0 ? "None" : `${hit} of them`} had a photo they enlarged and looked at for a while.`,
        ],
      };
    }
    default:
      return null;
  }
}

function roomPhotoReading(id: string, value: string): SignalReading | null {
  const room = id === "kitchen_photos" ? "kitchen" : id === "bed_bath_photos" ? "bedroom and bathroom" : "exterior and outdoor";
  const match = /^(\d+) of (\d+) eligible listings · (.+?) active(?: · visible in opened images: (.+))?$/.exec(value);
  if (!match) return null;
  const [, hit, whole, time, seen] = match;
  const features = seen ? seen.split(", ").map((item) => item.replace(/ \(\d+\)$/, "")) : [];
  return {
    preference: `${time} on ${room} photos${features.length ? ` · ${features.slice(0, 3).join(", ")}` : ""}`,
    steps: [
      `${plural(Number(whole), "opened home")} had ${room} photos.`,
      `On ${hit}, they spent at least 8 seconds on one of those photos. Quick opens are skipped.`,
      `Added together, that time is ${time}.`,
      features.length ? `Those photos showed: ${listOf(features.slice(0, 4))}.` : "No clear feature stood out in those photos.",
    ],
  };
}

function habitReading(value: string): SignalReading {
  const items = value.split(" · ").flatMap((part) => {
    const match = /^(.+?) \((.+?), (\d+) photos?\)$/.exec(part.trim());
    return match ? [{ label: match[1], time: match[2], photos: Number(match[3]) }] : [];
  });
  if (!items.length) return { preference: value, steps: [] };
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  return {
    preference: items.map((item) => cap(item.label)).join("\n"),
    steps: [
      "We looked at photos they studied for at least 8 seconds.",
      "Each photo has a stored description of what it shows. We read that to see which feature is in the picture.",
      "Within each room, we added up the time on photos showing a feature and compared it with their other photos of that room.",
      ...items.map((item) => `${cap(item.label)}: ${item.time} across ${plural(item.photos, "photo")}.`),
      "A feature is listed only when they spent at least 12 seconds on it and longer than on the room’s other photos.",
    ],
  };
}

export function readSignal(id: string, value: string | null | undefined): SignalReading {
  if (!value) return { preference: null, steps: [] };
  if (CHOICE_SIGNALS.has(id)) return choiceReading(value);
  if (MEDIAN_SIGNALS.has(id)) return medianReading(value);
  if (FEATURE_SIGNALS.has(id)) return featureReading(value);
  if (AMENITY_SIGNALS.has(id) || id === "parks") return amenityReading(id, value);
  if (id === "searched_type" || id === "searched_beds") return searchReading(id, value);
  if (id === "price_cap") return limitReading(value, "ceiling");
  if (id === "price_floor") return limitReading(value, "floor");
  if (id === "kitchen_photos" || id === "bed_bath_photos" || id === "outdoor_photos") return roomPhotoReading(id, value) ?? { preference: value, steps: [] };
  if (id === "photo_habit") return habitReading(value);
  return plainReading(id, value) ?? { preference: value, steps: [] };
}
