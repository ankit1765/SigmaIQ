import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { datasetPhotoAbsolutePath } from "@/lib/real-listings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; file: string }> },
) {
  try {
    const { id, file } = await context.params;
    const listingId = decodeURIComponent(id);
    const abs = datasetPhotoAbsolutePath(listingId, file);
    const buf = await readFile(abs);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
