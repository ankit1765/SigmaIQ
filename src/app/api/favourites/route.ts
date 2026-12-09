import { withBasePhotos } from "@/lib/base-path";
import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { parseMaybeJson } from "@/lib/format";
import { requireAppAuth } from "@/lib/auth";
import { enforceRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  const rows = await sql(
    `select l.* from favourites f
     join listings l on l.id = f.listing_id
     where f.user_id = $1
     order by f.created_at desc`,
    [auth.buyerUserId],
  );
  return NextResponse.json({
    listings: rows.map((r) => ({
      ...r,
      photos: withBasePhotos(parseMaybeJson<string[]>(r.photos, [])),
      features: parseMaybeJson(r.features, []),
    })),
  });
}

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  const limited = await enforceRateLimits([
    { bucket: `fav:${auth.buyerUserId}`, limit: 120, windowSec: 60 },
    { bucket: "fav:global", limit: 600, windowSec: 60 },
  ]);
  if (limited) return limited;

  const body = await req.json().catch(() => ({}));
  const listingId = String((body as { listingId?: string }).listingId || "");
  const action = String((body as { action?: string }).action || "toggle");
  if (!listingId) {
    return NextResponse.json({ error: "listingId required" }, { status: 400 });
  }

  const userId = auth.buyerUserId;
  const existing = await sql(
    "select 1 from favourites where user_id = $1 and listing_id = $2",
    [userId, listingId],
  );

  let saved = false;
  if (action === "remove" || (action === "toggle" && existing.length > 0)) {
    await sql("delete from favourites where user_id = $1 and listing_id = $2", [
      userId,
      listingId,
    ]);
    saved = false;
  } else {
    await sql(
      "insert into favourites (user_id, listing_id) values ($1, $2) on conflict do nothing",
      [userId, listingId],
    );
    saved = true;
  }

  await sql(
    `insert into activity_events (user_id, listing_id, event_type, payload)
     values ($1, $2, 'favourite', $3::jsonb)`,
    [userId, listingId, JSON.stringify({ action: saved ? "save" : "remove" })],
  );

  return NextResponse.json({ saved });
}
