import { readFile, writeFile, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import OpenAI from "openai";

const root = process.env.SIGMAIQ_DATA_DIR ||
  (existsSync(path.join(homedir(), "Downloads/SigmaIQ-data/listings.json"))
    ? path.join(homedir(), "Downloads/SigmaIQ-data") : path.join(homedir(), "Documents/SigmaIQ-data"));
const output = process.env.SIGMAIQ_VISION_CACHE || ".sigmaiq-vision.json";
if (!process.env.OPENAI_API_KEY?.trim()) throw new Error("OPENAI_API_KEY is required.");
const client = new OpenAI({ timeout: 55_000, maxRetries: 1 });
const model = process.env.SIGMAIQ_VISION_MODEL || "gpt-4o-mini";
const listings = JSON.parse(await readFile(path.join(root, "listings.json"), "utf8"));
const cache = await readFile(output, "utf8").then(JSON.parse).catch((error) => {
  if (error.code !== "ENOENT") throw error;
  return { version: 1, listings: {} };
});
if (cache.version !== 1) throw new Error("Unsupported vision cache version.");
const idArg = process.argv.find((arg) => arg.startsWith("--ids="));
let ids = idArg ? idArg.slice(6).split(",") : null;
if (process.argv.includes("--demo")) {
  const endpoint = (process.env.SIGMAIQ_LOCAL_URL || "http://localhost:3000") + "/api/dashboard";
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`Could not read demo listing IDs (${res.status}).`);
  ids = (await res.json()).buyer_reports.map((r) => r.listing_id);
}

const cueIds = [
  "kitchen_island", "open_plan", "finished_basement", "home_office",
  "pantry_or_tall_storage", "generous_counter_space", "walk_in_shower", "double_vanity",
  "step_free_shower", "bedroom_storage", "fenced_yard", "deck_or_patio",
  "covered_balcony", "outdoor_privacy_screen", "garage_visible",
];
const groups = [
  [/^garage$/i, 2], [/^exterior$/i, 3], [/^kitchen$/i, 3],
  [/^(?:bathroom|ensuite)$/i, 2], [/^(?:bedroom|primary bedroom)$/i, 2],
  [/^(?:backyard|balcony)$/i, 2], [/^basement$/i, 1], [/^(?:living room|floor plan|other)$/i, 1],
];
const selected = listings.filter((listing) => !ids || ids.includes(listing.id));
if (ids && selected.length === 0) throw new Error("None of the selected listing IDs were found in the dataset.");
const files = (listing) => groups.flatMap(([label, count]) =>
  listing.photos.filter((photo) => label.test(photo.label ?? "")).slice(0, count),
);
const jobs = selected.filter((l) => {
  const photos = files(l);
  return photos.length && photos.some((p) => !cache.listings[l.id]?.photos?.[String(p.index)] ||
    cache.listings[l.id].photos[String(p.index)].sourceUrl !== p.sourceUrl);
});
let writeQueue = Promise.resolve();
function save() {
  writeQueue = writeQueue.then(async () => {
    const temp = `${output}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(cache));
    await rename(temp, output);
  });
  return writeQueue;
}

async function analyze(l) {
  const photos = files(l);
  const content = [{
    type: "text",
    text: `Assess the listing images for buyer-visible features only. For each numbered image return {"index":number,"cues":string[],"garage_bays":number|null}. Allowed cues: ${cueIds.join(", ")}. Return {"photos":[...]}. Be conservative: only tag clearly visible cues. Never infer renovation, legal status, accessibility compliance, or proximity. For garage_bays use 1–6 only when visible doors/bays support an estimate, counting a clearly double-width door as two. If the full garage is cropped, the image is ambiguous, or you only see part of the parking area, use null. Do not sum across images. No text outside the JSON.`,
  }];
  for (const p of photos) {
    const file = path.resolve(root, p.localPath);
    if (!file.startsWith(path.resolve(root, "photos") + path.sep)) throw new Error("Invalid photo path.");
    content.push({ type: "text", text: `Image ${p.index} — room label: ${p.label ?? "unknown"}` });
    content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${(await readFile(file)).toString("base64")}`, detail: "low" } });
  }
  const result = await client.chat.completions.create({
    model, temperature: 0, response_format: { type: "json_object" },
    messages: [{ role: "user", content }],
  });
  const response = JSON.parse(result.choices[0]?.message?.content || "{}");
  if (!Array.isArray(response.photos)) throw new Error("Vision model did not return photo annotations.");
  const entries = {};
  for (const item of response.photos) {
    const image = photos.find((p) => p.index === item.index);
    if (!image) continue;
    const garageImage = /^(?:exterior|garage)$/i.test(image.label ?? "");
    entries[item.index] = {
      sourceUrl: image.sourceUrl,
      cues: Array.isArray(item.cues) ? [...new Set(item.cues.filter((cue) => cueIds.includes(cue) &&
        (cue !== "finished_basement" || image.label === "Basement") &&
        (cue !== "kitchen_island" || image.label === "Kitchen") &&
        (cue !== "fenced_yard" || image.label === "Backyard" || image.label === "Exterior")))] : [],
      garageBays: garageImage && Number.isInteger(item.garage_bays) && item.garage_bays >= 1 && item.garage_bays <= 6
        ? item.garage_bays : null,
    };
  }
  if (!Object.keys(entries).length) throw new Error("No valid vision results.");
  cache.listings[l.id] = { model, photos: { ...cache.listings[l.id]?.photos, ...entries } };
  await save();
}

let index = 0;
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (index < jobs.length) {
    const listing = jobs[index++];
    try {
      await analyze(listing);
      console.log(`Annotated ${listing.id}`);
    } catch (error) {
      failed++;
      console.error(`Could not annotate ${listing.id}: ${error.message}`);
    }
  }
}));
console.log(`${jobs.length - failed}/${jobs.length} new listings annotated (${selected.length} selected).`);
if (failed) process.exitCode = 1;
