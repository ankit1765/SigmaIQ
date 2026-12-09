import { withBasePhotos } from "@/lib/base-path";
import { after, NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { generateReportInBackground, markReportPending } from "@/lib/reports";
import { parseMaybeJson } from "@/lib/format";
import { requireAppAuth } from "@/lib/auth";
import { enforceRateLimits } from "@/lib/rate-limit";
import { captureListing } from "@/lib/listing-snapshot";

export const dynamic = "force-dynamic";
// Report generation continues after the response, so allow it the full duration.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  await ensureSeeded();
  // Realtor dashboard: any signed-in viewer with a buyer session may read.
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  const rows = await sql(
    `select a.*, u.name as user_name, l.address, l.city, l.list_price, l.photos,
            br.id as report_id, br.report_json, br.model as report_model, br.created_at as report_created_at
     from appointments a
     join users u on u.id = a.user_id
     join listings l on l.id = a.listing_id
     left join buyer_reports br on br.appointment_id = a.id
     order by a.created_at desc`,
  );
  return NextResponse.json({
    appointments: rows.map((r) => ({
      ...r,
      photos: withBasePhotos(parseMaybeJson<string[]>(r.photos, [])),
      report_json: r.report_json ? parseMaybeJson(r.report_json, null) : null,
    })),
  });
}

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const auth = await requireAppAuth(req);
  if (auth instanceof NextResponse) return auth;

  const limited = await enforceRateLimits([
    { bucket: `llm:appt:${auth.buyerUserId}`, limit: 5, windowSec: 3600 },
    { bucket: `llm:appt:viewer:${auth.viewerSub}`, limit: 8, windowSec: 3600 },
    { bucket: "llm:appt:global", limit: 40, windowSec: 3600 },
  ]);
  if (limited) return limited;

  const body = await req.json().catch(() => ({}));
  const listingId = String((body as { listingId?: string }).listingId || "");
  const preferredTimes = String(
    (body as { preferredTimes?: string }).preferredTimes || "",
  ).slice(0, 200);
  const notes = (body as { notes?: string }).notes
    ? String((body as { notes?: string }).notes).slice(0, 1000)
    : null;
  const contactPhone = (body as { contactPhone?: string }).contactPhone
    ? String((body as { contactPhone?: string }).contactPhone).slice(0, 40)
    : null;
  const contactEmail = (body as { contactEmail?: string }).contactEmail
    ? String((body as { contactEmail?: string }).contactEmail).slice(0, 120)
    : null;

  const userId = auth.buyerUserId;

  if (!listingId || !preferredTimes) {
    return NextResponse.json(
      { error: "listingId and preferredTimes are required" },
      { status: 400 },
    );
  }

  const [listing] = await sql("select * from listings where id = $1", [listingId]);
  if (!listing) {
    return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  }

  const snapshot = await captureListing(listing).catch((error) => {
    console.error("Could not capture appointment listing", error);
    return undefined;
  });
  const id = `appt-${randomUUID()}`;
  await sql(
    `insert into appointments (id, user_id, listing_id, preferred_times, notes, contact_phone, contact_email)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, userId, listingId, preferredTimes, notes, contactPhone, contactEmail],
  );

  await sql(
    `insert into activity_events (user_id, listing_id, event_type, payload)
     values ($1, $2, 'appointment_request', $3::jsonb)`,
    [
      userId,
      listingId,
      JSON.stringify({
        appointment_id: id,
        preferred_times: preferredTimes,
        snapshot_id: snapshot?.snapshotId,
      }),
    ],
  );

  // Confirm the request right away; the report is written in the background and the agent
  // dashboard shows "Report generating" until it is ready.
  await markReportPending(id);
  after(() => generateReportInBackground({ appointmentId: id, userId, listingId }));
  return NextResponse.json({ appointmentId: id, reportStatus: "generating" }, { status: 202 });
}
