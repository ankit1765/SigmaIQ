import { after, NextRequest, NextResponse } from "next/server";
import { requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { generateReportInBackground, markReportPending } from "@/lib/reports";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Starts report generation again for an appointment whose report failed or never arrived. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;
  const { id } = await context.params;
  const [appointment] = await sql<{ id: string; user_id: string; listing_id: string }>(
    "select id, user_id, listing_id from appointments where id = $1",
    [id],
  );
  if (!appointment) return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  // Flip to "generating" now so the dashboard shows it on its next refresh.
  await markReportPending(id);
  after(() => generateReportInBackground({ appointmentId: id, userId: appointment.user_id, listingId: appointment.listing_id }));
  return NextResponse.json({ appointmentId: id, reportStatus: "generating" }, { status: 202 });
}
