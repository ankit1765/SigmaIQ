import { NextRequest, NextResponse } from "next/server";
import { requireViewer } from "@/lib/auth";
import { withBase } from "@/lib/base-path";
import { getBuyerActivityLog } from "@/lib/buyer-activity-log";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

/** The buyer's complete activity record for the agent's timeline panel. */
export async function GET(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;
  const buyerId = req.nextUrl.searchParams.get("user_id") ?? "";
  const log = buyerId ? await getBuyerActivityLog(buyerId) : null;
  if (!log) return NextResponse.json({ error: "Buyer not found." }, { status: 404 });
  for (const entry of log.entries) {
    if (entry.kind === "visit") for (const photo of entry.photos) if (photo.url) photo.url = withBase(photo.url);
  }
  return NextResponse.json(log);
}
