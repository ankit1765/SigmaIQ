// Gathers everything a deployment needs that is not in git: listing data, saved photo descriptions
// and nearby amenities (./data), and web-sized listing photos (./public/listing-photos).
// Run once on the Mac that has the dataset: node scripts/prepare-deploy.mjs
import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const candidates = [
  process.env.SIGMAIQ_DATA_DIR,
  path.join(homedir(), "Downloads", "SigmaIQ-data"),
  path.join(homedir(), "Documents", "SigmaIQ-data"),
].filter(Boolean);
const dataDir = candidates.find((dir) => existsSync(path.join(dir, "listings.json")));
if (!dataDir) throw new Error("Could not find listings.json. Set SIGMAIQ_DATA_DIR.");

await mkdir("data", { recursive: true });
await copyFile(path.join(dataDir, "listings.json"), "data/listings.json");
for (const [from, to] of [[".sigmaiq-vision.json", "data/vision.json"], [".sigmaiq-amenities.json", "data/amenities.json"]]) {
  if (existsSync(from)) await copyFile(from, to);
  else console.warn(`prepare: ${from} not found; ${to} skipped`);
}

const listings = JSON.parse(await readFile("data/listings.json", "utf8")).filter((listing) => listing.status === "active");
const jobs = listings.flatMap((listing) => listing.photos.map((photo) => ({
  from: path.join(dataDir, "photos", listing.id, `${photo.index}.jpg`),
  to: path.join("public", "listing-photos", listing.id, `${photo.index}.jpg`),
})));

let done = 0;
let skipped = 0;
let missing = 0;
async function worker() {
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    if (existsSync(job.to) && (await stat(job.to)).size > 0) { skipped++; continue; }
    if (!existsSync(job.from)) { missing++; continue; }
    await mkdir(path.dirname(job.to), { recursive: true });
    await run("sips", ["-Z", "800", "-s", "format", "jpeg", "-s", "formatOptions", "55", job.from, "--out", job.to]);
    if (++done % 250 === 0) console.log(`prepare: ${done} photos resized`);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`prepare: ${done} photos resized, ${skipped} already done, ${missing} missing. Data copied to ./data.`);
