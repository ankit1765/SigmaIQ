import { NextResponse } from "next/server";
import { schedulePhotoDescriptions } from "@/lib/photo-descriptions";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { listingId?: unknown; indexes?: unknown } | null;
  const listingId = typeof body?.listingId === "string" ? body.listingId.trim() : "";
  const indexes = Array.isArray(body?.indexes)
    ? body.indexes.filter((index): index is number => Number.isInteger(index) && index >= 0 && index < 500).slice(0, 12)
    : [];
  if (!listingId || !indexes.length) return NextResponse.json({ queued: 0 });
  schedulePhotoDescriptions(listingId, indexes, "high");
  return NextResponse.json({ queued: indexes.length });
}
