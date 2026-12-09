# SigmaIQ

Live Prototype Link: https://housesigma-challenge-ankit-mittal-v2.netlify.app/

# SigmaIQ

SigmaIQ is an AI-powered feature prototype for an Existing Application that transforms user activity into dynamic buyer fingerprints, enabling personalized agent intelligence, reducing friction in the user-to-agent handoff and driving higher user-to-client conversion.

[![OPEN THE PROTOTYPE](https://img.shields.io/badge/OPEN%20THE%20PROTOTYPE-28A3B3?style=for-the-badge&logo=googlechrome&logoColor=white)](https://housesigma-challenge-ankit-mittal-v2.netlify.app/)

## The Problem and Solution

The Existing Application captures valuable user intent through searches, listing views, saved properties and photo engagement. However, when a user connects with an agent, the onboarding process starts from scratch without context of their preferences and tendencies, creating friction, increasing the risk of drop-off and ultimately creating a bottleneck for revenue growth. SigmaIQ bridges this information gap by transforming user activity into a dynamic, user-specific fingerprint that powers an AI-generated Buyer Report, shared with the agent when a viewing is requested. The report highlights user preferences, budget, urgency, engagement patterns and how the selected property aligns with their search. Agents can also ask follow-up questions through an AI chatbot grounded in the user's fingerprint.

## The Impact

SigmaIQ reduces friction in the user-to-agent handoff, enabling more productive viewings, stronger client relationships and higher user-to-client conversion. Agents can anticipate user concerns, recommend relevant additional properties and deliver more targeted follow-ups. This creates opportunities to shorten the home-buying journey, increase client retention and ultimately generate more real estate transactions. Success would be measured through viewing completion rates, user-to-client conversion rates, drop-off rates during agent conversations and subsequent viewing bookings.

## Future Opportunities

- **Seller Intelligence Report:** Leverage aggregated buyer fingerprints to identify a prospective seller's property strengths, weaknesses and alignment with current buyer demand.
- **Automated Viewing Scheduling:** Eliminate manual back-and-forth scheduling based on buyer-property alignment and mutual availability.
- **Enhanced Buyer Intelligence:** Enrich buyer fingerprints with consent-based external signals, including location and cross-app activity, to better understand preferences and lifestyle needs.

## Backlog (Deprioritized)

- **Intelligent Open House Planning:** Maximize open house visits through optimized itineraries based on user filters, open house hours and travel distances using a Maps API.

> **Listing data and photos are not included in this public repository.** The prototype was built on a private snapshot of GTA listings and their photos, which belong to their original owners. To run it you need your own dataset: `listings.json` in `data/` and photos in `public/listing-photos/<listing id>/<n>.jpg` (see `scripts/prepare-deploy.mjs` for the expected layout, and set `SIGMAIQ_DATA_DIR` to your data folder).

## Run locally

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

One command is enough after install: `npm run dev`. On first API request the app migrates schema (PGlite locally) and seeds 8 buyers, ~50 GTA listings, and sample activity.

## Models used

**To build the application**, different models were used for different kinds of work:

| Work | Model |
| --- | --- |
| Front end | Claude Opus (Anthropic) |
| Back end | Claude Sonnet (Anthropic) |
| Low-reasoning tasks | Grok (xAI) |
| Planning | OpenAI Astra |

**Inside the running application** (all through the OpenAI API, `OPENAI_API_KEY`):

| Feature | Model | Override |
| --- | --- | --- |
| SigmaIQ Buyer Report | `gpt-4o-mini` | `OPENAI_MODEL` |
| Buyer chat ("Ask about {buyer}") and chat notes added to a report | `gpt-4.1-mini` | `SIGMAIQ_CHAT_MODEL` |
| Photo descriptions (what each enlarged listing photo shows) | `gpt-4o-mini` | `SIGMAIQ_VISION_MODEL` |

## Demo flow

The app has two views, switched with the toggle in the top bar. It always opens on the **Consumer App** home page.

- **Consumer App** is the buyer's side.
- **Agent View** is the realtor's side.

### Part 1: As a buyer (Consumer App)

1. **Pick a buyer.** Use the name at the top right: Ankit, Victor, Koel, John, Alex, Greg, Carly or Samantha. Each one already has a history of searches, viewed homes, enlarged photos and saved homes.
2. **Browse.** Click **Map Search** to use the map and list. Filter, open listings, enlarge photos, save homes and try the mortgage calculator. Every action is recorded as buyer activity.
3. **Request a viewing.** Open a listing and request a viewing. You get an immediate confirmation, and the report is written in the background.
   - The buyer's activity history is shared with the agent only at this step.

### Part 2: As an agent (Agent View)

4. **Switch to Agent View** with the toggle in the top bar.
5. **Open an appointment** in **Upcoming Appointments** (left).
   - Each one shows its **Appointment Status** (Requested, Booked or Completed). You can change it from the report header.
   - It also shows whether the requested home fits what the buyer has been looking at (Aligned, Mixed fit, and so on).
   - A new appointment shows **Report generating** until its report is ready. If generation fails, it shows **Report failed** with a retry button.
   - The list can be collapsed to icons to give the report more room.
6. **Read the SigmaIQ Buyer Report** (middle). It covers:
   - appointment details and how the home compares with the buyer's other activity
   - who the buyer is and what they appear to prefer
   - how urgent they are
   - concerns and questions to ask
   - the measured signals behind each finding (hover the **?** on a signal to see how it was worked out)

   Select text to highlight it. Use **Download** to save the report as a PDF, or **Email** to send a summary to yourself. Hover the phone or email icon in the header to see the buyer's contact details.
7. **Check the Buyer's Fingerprint** (collapsible bar under the report). This is the full record of what the buyer did:
   - every search
   - every home visited, and for how long
   - every enlarged photo, with view time and an AI description of what it shows
   - saved homes and calculator runs

   Export it as a `.txt` file.
8. **Ask the chatbot** (right, "Ask about {buyer}"). Answers come only from that buyer's fingerprint. Try asking what they care about most, which homes they came back to, or what to bring up at the viewing.
   - **See what the assistant knows** shows the exact record the chatbot is using.
   - Use the add-to-report option to save a summary of the chat as notes on the report. Adding it again updates the notes instead of duplicating them.

## Architecture

- **Next.js 15** App Router (React 19, Tailwind 4)
- **Postgres** in production via `cursor-app.json` (`DATABASE_URL` from publish-app)
- **PGlite** locally when `DATABASE_URL` is unset (data in `.pglite/`)
- SQL migrations in `migrations/`
- Activity, favourites, appointments and buyer reports stored in the database
- **OpenAI** (`OPENAI_API_KEY`) for Buyer Intelligence reports and the buyer chat at request time — no templated report fallback

## What is mocked / synthetic

- The demo buyer histories are synthetic. The local listing dataset and photos are separate from the app; report amenities come from OpenStreetMap, not fixture data.
- The consumer UI is an approximate stand-in for the Existing Application, built for the prototype and not affiliated with it.
- Pre-seeded activity for all 8 users populates the dashboard on first load; new live actions continue to append.

## Address-based amenities

The report’s **Location & access** section checks each distinct opened address against [OpenStreetMap](https://www.openstreetmap.org/copyright), using the listing dataset’s coordinates. It counts checked addresses within a category-specific radius and shows the closest mapped example. This is not routing, school catchment, or proof of a buyer preference. No address or buyer history is sent to a lookup API.

To populate or refresh the local cache, download the [Ontario OSM PBF extract](https://download.geofabrik.de/north-america/canada/ontario.html), then run:

```bash
python3 -m pip install osmium
python3 scripts/enrich-listing-amenities.py /path/to/ontario-latest.osm.pbf --coverage 43.20 -79.96 44.06 -78.73
```

Use Python 3.10 or newer. The script writes `.sigmaiq-amenities.json` (override with `SIGMAIQ_AMENITY_CACHE`), which the dashboard and report generator read automatically. The coverage rectangle is south, west, north, east; use the area fully covered by your extract. Addresses without coordinates or a complete search buffer are unchecked, not counted as having no nearby amenities.

## Data sharing (OpenAI)

Buyer Intelligence reports and the buyer chat send **redacted demo activity** (searches, views, saves, calculator signals, etc.) to OpenAI at request time. Contact fields are stripped before the LLM call. The UI surfaces this notice on the user picker, viewing request and dashboard. Treat any real personal data entered into the demo as third-party processed.

## Buyer chat

On the Agent View dashboard, **Ask about {buyer}** opens a chat grounded in that buyer's full fingerprint: every search, each opened home with its visits and active time, every enlarged photo with its dwell time and stored description, saved homes, calculator runs, viewing requests, the measured signals, and the written report. `src/lib/buyer-fingerprint.ts` assembles it (contact details are left out), `src/app/api/chat/route.ts` streams the answer, and **See what the assistant knows** in the panel shows the exact record. The model defaults to `gpt-4.1-mini`; set `SIGMAIQ_CHAT_MODEL` to change it.

## Deploy to Netlify

The app is its own Netlify site, served from the root of its Netlify address (`https://<site-name>.netlify.app`).

1. **Hosted database.** Create a Postgres database (for example a free [Neon](https://neon.tech) project) and copy its connection string.
2. **Prepare files that are not in git.** `node scripts/prepare-deploy.mjs` copies the listing data into `data/` and writes web-sized photos to `public/listing-photos/` (about 235 MB).
3. **Copy the demo data.** Stop `npm run dev`, then run `DATABASE_URL="postgres://..." node scripts/copy-local-db.mjs`. It creates the tables, copies the buyers, activity, appointments and reports, and marks the data as already seeded.
4. **Create the site and deploy** (needs the [Netlify CLI](https://docs.netlify.com/cli/get-started/), `npm i -g netlify-cli`):

   ```bash
   netlify login
   netlify sites:create --name sigmaiq-demo   # any unused name
   netlify env:set DATABASE_URL "postgres://..."
   netlify env:set OPENAI_API_KEY "sk-..."
   netlify deploy --build --prod
   ```

Notes: `NEXT_PUBLIC_BASE_PATH` is unset, so the app is served from `/`. Set it (at build time) only to host the app under a sub-path of another domain. A deployment does not seed, re-describe photos or write to disk; it reads the copied data. Serverless requests that call OpenAI (generating a report, chat) must finish within the Netlify function time limit.

## Auth & abuse controls

- Cursor private/team sign-in identifies the viewer (`cursor/identity`).
- Choosing a buyer sets an **HttpOnly signed session cookie**; APIs attribute writes to that buyer and ignore client-supplied `userId`.
- Rate limits (per buyer / viewer / global) protect activity inserts and OpenAI report generation.

## Secrets

- `OPENAI_API_KEY` — required for report generation (bound as an app secret)
- `DATABASE_URL` — provided by the host when the app declares Postgres
- Optional `SESSION_SECRET` — overrides the DB-backed signing secret for buyer session cookies

If `OPENAI_API_KEY` is missing, appointments still save, but report endpoints return `503 LLM_UNAVAILABLE`.
