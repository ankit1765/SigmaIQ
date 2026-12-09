import {
  BUYERS,
  monthlyPayment,
  pickListings,
  type ScoredListing,
} from "./buyers";
import { sql } from "./db";
import { loadDatasetListings, type DbListingRow } from "./real-listings";
import { seedHistory } from "./seed-history";
import { seedAdditionalAppointments, seedSignals } from "./seed-signals";

type SeedGlobals = { __sigmaiqSeedPromiseV14?: Promise<void> };
const g = globalThis as typeof globalThis & SeedGlobals;

const LISTINGS_SOURCE_KEY = "listings_source";
const LISTINGS_SOURCE_VALUE = "realtor_ca_v1";
const BUYER_STORIES_KEY = "buyer_stories_v1";

/**
 * Idempotent seed. Replaces synthetic listings with the realtor.ca snapshot,
 * then writes distinct buyer histories once. Live viewing reports are kept.
 */
export async function ensureSeeded(): Promise<void> {
  g.__sigmaiqSeedPromiseV14 ??= seedOnce().catch((error: unknown) => {
    g.__sigmaiqSeedPromiseV14 = undefined;
    throw error;
  });
  return g.__sigmaiqSeedPromiseV14;
}

async function seedOnce(): Promise<void> {
  // A deployed copy of the database is seeded once, offline, and then left alone.
  if ((await sql("select 1 from app_meta where key = 'seed_frozen'")).length) return;
  await ensureUsers();

  const source = await sql<{ value: string }>(
    "select value from app_meta where key = $1",
    [LISTINGS_SOURCE_KEY],
  );
  if (source[0]?.value !== LISTINGS_SOURCE_VALUE) {
    const listings = await loadDatasetListings();
    await upsertListings(listings);
    await remapLegacyListingRefs(listings.map((l) => l.id));
    await deleteNonDatasetListings(listings.map((l) => l.id));
    await sql(
      `insert into app_meta(key, value) values ($1, $2)
       on conflict (key) do update set value = $2, updated_at = now()`,
      [LISTINGS_SOURCE_KEY, LISTINGS_SOURCE_VALUE],
    );
  }

  await seedBuyerStories();
  await seedSignals();
  await seedAdditionalAppointments();
  await keepRecentAppointments();
  await seedHistory();
  await seedAppointmentStatuses();

  await sql(
    `insert into app_meta(key, value) values ('seeded_v1', '1')
     on conflict (key) do update set value = '1', updated_at = now()`,
  );
}

async function ensureUsers(): Promise<void> {
  for (const u of BUYERS) {
    await sql(
      `insert into users (id, name, role, avatar_color) values ($1, $2, $3, $4)
       on conflict (id) do nothing`,
      [u.id, u.name, u.role, u.avatar_color],
    );
  }
}

async function upsertListings(listings: DbListingRow[]): Promise<void> {
  for (const l of listings) {
    await sql(
      `insert into listings (
        id, mls_number, status, address, city, neighbourhood, postal_code, property_type,
        list_price, sold_price, beds, baths, parking, sqft, lot_size, taxes, maintenance_fee,
        days_on_market, listed_at, sold_at, description, features, photos, lat, lng,
        sigma_estimate, estimate_low, estimate_high, rental_estimate, price_history,
        schools, amenities, comparables, brokerage, agent_name, year_built, style, basement, heating
      ) values (
        $1,$2,$3,$4,$5,$6,$7,$8,
        $9,$10,$11,$12,$13,$14,$15,$16,$17,
        $18,$19,$20,$21,$22::jsonb,$23::jsonb,$24,$25,
        $26,$27,$28,$29,$30::jsonb,
        $31::jsonb,$32::jsonb,$33::jsonb,$34,$35,$36,$37,$38,$39
      )
      on conflict (id) do update set
        mls_number = excluded.mls_number,
        status = excluded.status,
        address = excluded.address,
        city = excluded.city,
        neighbourhood = excluded.neighbourhood,
        postal_code = excluded.postal_code,
        property_type = excluded.property_type,
        list_price = excluded.list_price,
        sold_price = excluded.sold_price,
        beds = excluded.beds,
        baths = excluded.baths,
        parking = excluded.parking,
        sqft = excluded.sqft,
        lot_size = excluded.lot_size,
        taxes = excluded.taxes,
        maintenance_fee = excluded.maintenance_fee,
        days_on_market = excluded.days_on_market,
        listed_at = excluded.listed_at,
        sold_at = excluded.sold_at,
        description = excluded.description,
        features = excluded.features,
        photos = excluded.photos,
        lat = excluded.lat,
        lng = excluded.lng,
        price_history = excluded.price_history,
        year_built = excluded.year_built,
        style = excluded.style,
        basement = excluded.basement,
        heating = excluded.heating`,
      [
        l.id,
        l.mls_number,
        l.status,
        l.address,
        l.city,
        l.neighbourhood,
        l.postal_code,
        l.property_type,
        l.list_price,
        l.sold_price,
        l.beds,
        l.baths,
        l.parking,
        l.sqft,
        l.lot_size,
        l.taxes,
        l.maintenance_fee,
        l.days_on_market,
        l.listed_at,
        l.sold_at,
        l.description,
        JSON.stringify(l.features),
        JSON.stringify(l.photos),
        l.lat,
        l.lng,
        l.sigma_estimate,
        l.estimate_low,
        l.estimate_high,
        l.rental_estimate,
        JSON.stringify(l.price_history),
        JSON.stringify(l.schools),
        JSON.stringify(l.amenities),
        JSON.stringify(l.comparables),
        l.brokerage,
        l.agent_name,
        l.year_built,
        l.style,
        l.basement,
        l.heating,
      ],
    );
  }
}

/**
 * Preserve activity/appointments/reports: clear or remap FKs that would break
 * when synthetic listings are removed.
 */
async function remapLegacyListingRefs(keepIds: string[]): Promise<void> {
  const fallback = keepIds[0];
  if (!fallback) return;

  // Activity can be listing-less — preserve the event rows.
  await sql(
    `update activity_events
     set listing_id = null
     where listing_id is not null
       and listing_id not in (${keepIds.map((_, i) => `$${i + 1}`).join(",")})`,
    keepIds,
  );

  // Favourites for removed listings: drop the fav link only (not activity).
  await sql(
    `delete from favourites
     where listing_id not in (${keepIds.map((_, i) => `$${i + 1}`).join(",")})`,
    keepIds,
  );

  // Appointments / reports keep rows; remap listing_id onto a real active listing.
  await sql(
    `update appointments
     set listing_id = $1
     where listing_id not in (${keepIds.map((_, i) => `$${i + 2}`).join(",")})`,
    [fallback, ...keepIds],
  );
  await sql(
    `update buyer_reports
     set listing_id = $1
     where listing_id not in (${keepIds.map((_, i) => `$${i + 2}`).join(",")})`,
    [fallback, ...keepIds],
  );
  await sql(
    `update seller_reports
     set listing_id = $1
     where listing_id is not null
       and listing_id not in (${keepIds.map((_, i) => `$${i + 2}`).join(",")})`,
    [fallback, ...keepIds],
  );
}

async function deleteNonDatasetListings(keepIds: string[]): Promise<void> {
  await sql(
    `delete from listings
     where id not in (${keepIds.map((_, i) => `$${i + 1}`).join(",")})`,
    keepIds,
  );
}

/**
 * One-time demo histories. Skipped once buyer_stories_v1 is set, and skipped
 * without wiping if a real viewing report or non-seed appointment already exists.
 */
async function seedBuyerStories(): Promise<void> {
  const marker = await sql<{ value: string }>(
    "select value from app_meta where key = $1",
    [BUYER_STORIES_KEY],
  );
  if (marker[0]?.value === "1") return;

  const reports = await sql<{ c: number }>(
    "select count(*)::int as c from buyer_reports",
  );
  const liveAppointments = await sql<{ c: number }>(
    "select count(*)::int as c from appointments where id not like 'appt-seed-%'",
  );
  if (Number(reports[0]?.c || 0) > 0 || Number(liveAppointments[0]?.c || 0) > 0) {
    await markBuyerStories();
    return;
  }

  const listings = await sql<ScoredListing>(
    `select id, address, city, neighbourhood, property_type, list_price, beds
     from listings`,
  );
  if (!listings.length) return;

  for (const [index, buyer] of BUYERS.entries()) {
    const picked = pickListings(buyer, listings, 4);
    if (!picked.length) continue;
    const hoursAgo = (hours: number) =>
      new Date(Date.now() - (hours + index * 5) * 3600_000).toISOString();

    const { query, ...filters } = buyer.search;
    await insertEvent({
      userId: buyer.id,
      listingId: null,
      eventType: "search",
      payload: {
        query,
        filters,
        persona: buyer.story,
        result_count: picked.length,
      },
      createdAt: hoursAgo(72),
    });

    if (buyer.id === "victor") {
      await insertEvent({
        userId: buyer.id,
        listingId: null,
        eventType: "search",
        payload: {
          query: "Oakville condo 2 bed",
          filters: { ...filters, city: "Oakville" },
          result_count: picked.filter((l) => l.city === "Oakville").length,
        },
        createdAt: hoursAgo(60),
      });
    }
    if (buyer.id === "john") {
      await insertEvent({
        userId: buyer.id,
        listingId: null,
        eventType: "search",
        payload: {
          query: "Ajax detached investment",
          filters: { ...filters, city: "Ajax" },
          result_count: picked.filter((l) => l.city === "Ajax").length,
        },
        createdAt: hoursAgo(58),
      });
    }
    if (buyer.id === "samantha") {
      await insertEvent({
        userId: buyer.id,
        listingId: null,
        eventType: "search",
        payload: {
          query: "Markham detached 3 bed",
          filters: { ...filters, city: "Markham", type: "detached" },
          result_count: picked.filter((l) => l.city === "Markham").length,
        },
        createdAt: hoursAgo(50),
      });
    }

    for (const [i, listing] of picked.entries()) {
      await insertEvent({
        userId: buyer.id,
        listingId: listing.id,
        eventType: "listing_view",
        payload: {
          address: listing.address,
          city: listing.city,
          list_price: listing.list_price,
          property_type: listing.property_type,
        },
        dwellMs: buyer.dwellMs + i * 4000,
        createdAt: hoursAgo(46 - i * 6),
      });
    }

    const focus = picked[0];
    await insertEvent({
      userId: buyer.id,
      listingId: focus.id,
      eventType: "photo_view",
      payload: { photo_index: 0, address: focus.address },
      createdAt: hoursAgo(30),
    });

    if (buyer.id === "ankit" || buyer.id === "greg") {
      await insertEvent({
        userId: buyer.id,
        listingId: focus.id,
        eventType: "repeat_visit",
        payload: { address: focus.address, visit: 2 },
        dwellMs: Math.round(buyer.dwellMs * 0.6),
        createdAt: hoursAgo(16),
      });
    }

    const saved = picked.slice(0, 2);
    for (const [i, listing] of saved.entries()) {
      await sql(
        `insert into favourites (user_id, listing_id, created_at)
         values ($1, $2, $3)
         on conflict (user_id, listing_id) do nothing`,
        [buyer.id, listing.id, hoursAgo(18 - i)],
      );
      await insertEvent({
        userId: buyer.id,
        listingId: listing.id,
        eventType: "favourite",
        payload: {
          address: listing.address,
          city: listing.city,
          list_price: listing.list_price,
          saved: true,
        },
        createdAt: hoursAgo(18 - i),
      });
    }

    const payment = monthlyPayment(
      Number(focus.list_price),
      buyer.downPaymentPct,
      buyer.mortgageRate,
    );
    await insertEvent({
      userId: buyer.id,
      listingId: focus.id,
      eventType: "mortgage_calc",
      payload: {
        price: Number(focus.list_price),
        down_payment_pct: buyer.downPaymentPct,
        rate: buyer.mortgageRate,
        amortization: 25,
        estimated_payment: payment,
      },
      createdAt: hoursAgo(12),
    });

    if (buyer.id === "victor" || buyer.id === "samantha") {
      const other = picked[1] ?? focus;
      await insertEvent({
        userId: buyer.id,
        listingId: other.id,
        eventType: "mortgage_calc",
        payload: {
          price: Number(other.list_price),
          down_payment_pct: buyer.downPaymentPct,
          rate: buyer.mortgageRate,
          amortization: 25,
          estimated_payment: monthlyPayment(
            Number(other.list_price),
            buyer.downPaymentPct,
            buyer.mortgageRate,
          ),
        },
        createdAt: hoursAgo(10),
      });
    }

    const appointmentId = `appt-seed-${buyer.id}`;
    const requestedAt = hoursAgo(3);
    await sql(
      `insert into appointments (id, user_id, listing_id, preferred_times, notes, contact_email, status, created_at)
       values ($1, $2, $3, $4, $5, $6, 'requested', $7)
       on conflict (id) do nothing`,
      [
        appointmentId,
        buyer.id,
        focus.id,
        buyer.preferredTimes,
        buyer.appointmentNotes,
        `${buyer.id}@demo.sigmaiq.test`,
        requestedAt,
      ],
    );
    await insertEvent({
      userId: buyer.id,
      listingId: focus.id,
      eventType: "appointment_request",
      payload: {
        appointment_id: appointmentId,
        preferred_times: buyer.preferredTimes,
        address: focus.address,
        city: focus.city,
      },
      createdAt: requestedAt,
    });
  }

  await markBuyerStories();
}

/**
 * One-time mix of statuses for the demo: some viewings are booked, the rest are still requests.
 * None are completed. After this the agent changes statuses, so it is never run again.
 */
async function seedAppointmentStatuses(): Promise<void> {
  const key = "appointment_status_v1";
  if ((await sql("select 1 from app_meta where key = $1", [key])).length) return;
  await sql(
    `update appointments set status = 'booked'
     where id in ('appt-seed-carly', 'appt-seed-samantha', 'appt-seed-alex')
        or (user_id = 'koel' and id not like 'appt-seed-%')`,
  );
  await sql("update appointments set status = 'requested' where id in ('appt-seed-carly-b', 'appt-seed-greg')");
  await sql("insert into app_meta(key, value) values ($1, '1') on conflict (key) do nothing", [key]);
}

/** One-time trim so the agent list stays short. Later viewing requests are kept. */
async function keepRecentAppointments(limit = 5): Promise<void> {
  const key = "appointments_kept_v1";
  if ((await sql("select 1 from app_meta where key = $1", [key])).length) return;
  const keep = await sql<{ id: string }>(
    "select id from appointments order by created_at desc, id desc limit $1",
    [limit],
  );
  const ids = keep.map((row) => row.id);
  if (ids.length) {
    const placeholders = ids.map((_, index) => `$${index + 1}`).join(",");
    await sql(`delete from buyer_reports where appointment_id not in (${placeholders})`, ids);
    await sql(
      `delete from activity_events
       where event_type = 'appointment_request'
         and payload->>'appointment_id' is not null
         and payload->>'appointment_id' not in (${placeholders})`,
      ids,
    );
    await sql(`delete from appointments where id not in (${placeholders})`, ids);
  }
  await sql(
    `insert into app_meta(key, value) values ($1, '1')
     on conflict (key) do update set value = '1', updated_at = now()`,
    [key],
  );
}

async function markBuyerStories(): Promise<void> {
  await sql(
    `insert into app_meta(key, value) values ($1, '1')
     on conflict (key) do update set value = '1', updated_at = now()`,
    [BUYER_STORIES_KEY],
  );
}

async function insertEvent(args: {
  userId: string;
  listingId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  dwellMs?: number | null;
  createdAt: string;
}): Promise<void> {
  await sql(
    `insert into activity_events (user_id, listing_id, event_type, payload, dwell_ms, created_at)
     values ($1, $2, $3, $4::jsonb, $5, $6)`,
    [
      args.userId,
      args.listingId,
      args.eventType,
      JSON.stringify(args.payload),
      args.dwellMs ?? null,
      args.createdAt,
    ],
  );
}
