import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { parseMaybeJson } from "@/lib/format";
import { requireAppAuth } from "@/lib/auth";
import { enforceRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_EVENTS = new Set([
  "search",
  "listing_view",
  "listing_dwell",
  "photo_view",
  "favourite",
  "sold_price_lookup",
  "mortgage_calc",
  "compare",
  "repeat_visit",
  "appointment_request",
  "listing_section",
  "viewing_started",
  "map_explore",
  "listing_exposure",
]);

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  // Generous enough for real browse sessions (search debounce + views + dwell + photos).
  const limited = await enforceRateLimits([
    { bucket: `activity:${auth.buyerUserId}`, limit: 300, windowSec: 60 },
    { bucket: `activity:viewer:${auth.viewerSub}`, limit: 450, windowSec: 60 },
    { bucket: "activity:global", limit: 3000, windowSec: 60 },
  ]);
  if (limited) return limited;

  const body = (await req.json().catch(() => null)) || {};
  const eventType = String((body as { eventType?: string }).eventType || "");
  if (!eventType || !ALLOWED_EVENTS.has(eventType)) {
    return NextResponse.json({ error: "Invalid eventType" }, { status: 400 });
  }

  // Always attribute to the signed session buyer — never trust body.userId.
  const userId = auth.buyerUserId;
  if (body.expectedBuyer != null && body.expectedBuyer !== userId) {
    return NextResponse.json({ error: "Buyer session changed" }, { status: 409 });
  }
  const eventKey = body.eventKey ?? null;
  if (eventKey !== null && (typeof eventKey !== "string" || !/^[a-z0-9-]{1,80}$/i.test(eventKey))) {
    return NextResponse.json({ error: "Invalid event key" }, { status: 400 });
  }
  const listingId = (body as { listingId?: string }).listingId
    ? String((body as { listingId?: string }).listingId)
    : null;
  const payload = (body as { payload?: Record<string, unknown> }).payload ?? {};
  const dwellMs =
    (body as { dwellMs?: number }).dwellMs != null
      ? Number((body as { dwellMs?: number }).dwellMs)
      : null;
  if (dwellMs !== null && (!Number.isInteger(dwellMs) || dwellMs < 0 || dwellMs > 3_600_000)) {
    return NextResponse.json({ error: "Invalid dwell duration" }, { status: 400 });
  }

  // Cap payload size to reduce storage abuse.
  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > 4000) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  const rows = await sql(
    `insert into activity_events (user_id, listing_id, event_type, payload, dwell_ms, event_key)
     values ($1, $2, $3, $4::jsonb, $5, $6)
     on conflict (user_id, event_key) do nothing
     returning id, created_at`,
    [userId, listingId, eventType, payloadJson, dwellMs, eventKey],
  );

  return NextResponse.json({ ok: true, event: rows[0] });
}

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") || 100), 200);
  const rows = await sql(
    `select a.*, u.name as user_name, l.address as listing_address
     from activity_events a
     join users u on u.id = a.user_id
     left join listings l on l.id = a.listing_id
     where a.user_id = $1
     order by a.created_at desc
     limit $2`,
    [auth.buyerUserId, limit],
  );

  return NextResponse.json({
    events: rows.map((r) => ({
      ...r,
      payload: parseMaybeJson(r.payload, {}),
    })),
  });
}
