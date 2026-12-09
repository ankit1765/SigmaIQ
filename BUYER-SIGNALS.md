# Buyer signals

Live Buyer Intelligence Reports are generated only after a submitted viewing request. Agent View also ships with eight deterministic reports tied to synthetic viewing requests. Seeding is additive and does not regenerate or replace existing reports.

## What is recorded

- Search: settled query, filters, previous filters and matching result count.
- Map: deliberate drags and selections; individual pins exposed in a settled visible map. Listings hidden inside a cluster do not count as individual pin exposures.
- Listing: distinct visit, browser-tab session, entry source, the version shown, and estimated active visible time. A reload of the same property reuses a recent visit ID. A new visit can count as a return. The client checkpoints time every 15 seconds and stops accruing while hidden or after 60 seconds without input.
- Photos: full inventory with gallery position, stable ID based on the source image URL, and the dataset's room label when present. Active visible time and opens are measured for the enlarged, loaded photo, separately from thumbnail exposure. Photo time is part of listing time, not added to it.
- Decisions: explicit section opens, watch and unwatch, calculator runs, viewing form opens and submitted viewing requests.

Listing snapshots preserve the full description, features and photo inventory once per version. Buyer reports summarize distinct visits, returns, sessions, days, listing/photograph time and watch actions. Reports distinguish observed behavior from possible preferences. Historical raw dwell and index-only photo clicks are not promoted to the new measurements.

Each demo buyer opens 15–20 homes across the 60 days before the viewing request. Every opened home has enlarged kitchen, bedroom or bathroom, and exterior photos when those photos exist, including photos with saved visual annotations. The report's **Measured buyer signals** section has 50 measures across property & parking, layout & features, location & access, price & costs, and browsing & photo attention. Each category's question-mark control includes the inputs, counting rules, and limits for its measures. Measurements include the buyer’s consumer activity through the latest logged event. When that activity changes, the saved narrative refreshes after the buyer pauses briefly.

Location & access uses the opened listings’ address coordinates and a local OpenStreetMap lookup, not listing descriptions. Each category counts checked addresses within its documented straight-line radius and shows the closest match. A zero count means no mapped match, not confirmed absence; unchecked addresses are excluded. Lookup uses the latest local map cache. The set of listings follows the buyer’s activity, including homes opened after the viewing request.

Garage capacity prioritizes explicit listing facts; vision estimates use visible garage bays only and cannot establish interior dimensions.

**Appointment alignment** compares the requested home’s saved facts with the buyer’s full search history, including searches after booking. Every search contributes one count for each filter value it set; no single search is weighted separately. A city or property type matches when it is tied for the highest count. A price or bedroom minimum matches when the home satisfies more logged filters than it misses. Listing patterns are used only for a filter the buyer never set, and the requested home never contributes to its own benchmark. A recurring city or property type from opened homes needs agreement among at least two-thirds of at least three comparable homes (using watched or revisited homes when at least three have data). The overall label requires at least two independent property checks. Repeatedly enlarged photos can supply separately labeled visual overlap, but that does not change the rating.

## Local dataset

Set `SIGMAIQ_DATA_DIR` to override the dataset location. The app checks `~/Downloads/SigmaIQ-data` first and falls back to `~/Documents/SigmaIQ-data`. It reads the room labels already embedded in `listings.json`; missing labels remain `Unknown`.

Run `node --env-file=.env.local scripts/enrich-buyer-photos.mjs` to annotate a sample of buyer-relevant photos per listing. Add `--demo` to process only the eight demo viewing listings on the running app, or `--ids=id1,id2` to process selected listings. The script sends only listing images and room labels to the configured vision model. It does not send buyer activity, names, contact details, or appointment notes. It caches visual cues locally in `.sigmaiq-vision.json` (override with `SIGMAIQ_VISION_CACHE`) and skips unchanged cached photos. If a photo has no matching annotation, the report can still show attention by room but won't claim a visible feature. Time on a photo does not identify which feature the buyer looked at.

The app does not yet measure thumbnail/grid dwell, passive reading time per section, or dismiss/share/compare workflows that are not instrumented. Missing events and sparse listing facts should not be treated as dislikes.
