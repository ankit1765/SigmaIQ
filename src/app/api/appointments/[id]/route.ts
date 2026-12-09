import { NextRequest, NextResponse } from "next/server";
import { requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isAppointmentStatus } from "@/lib/appointment-status";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

/** Moves an appointment between requested, booked and completed. */
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;
  const { id } = await context.params;
  const body = await req.json().catch(() => null) as { status?: unknown } | null;
  if (!isAppointmentStatus(body?.status)) {
    return NextResponse.json({ error: "Status must be requested, booked or completed." }, { status: 400 });
  }
  const rows = await sql<{ id: string; status: string }>(
    "update appointments set status = $1 where id = $2 returning id, status",
    [body.status, id],
  );
  if (!rows.length) return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  return NextResponse.json({ id: rows[0].id, status: rows[0].status });
}
