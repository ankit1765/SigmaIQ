import { withBasePhotos } from "@/lib/base-path";
import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { parseMaybeJson } from "@/lib/format";
import { captureListing } from "@/lib/listing-snapshot";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const rows = await sql("select * from listings where id = $1", [id]);
  if (!rows[0]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const r = rows[0];
  return NextResponse.json({
    signals: await captureListing(r),
    listing: {
      ...r,
      features: parseMaybeJson(r.features, []),
      photos: withBasePhotos(parseMaybeJson<string[]>(r.photos, [])),
      price_history: parseMaybeJson(r.price_history, []),
      schools: parseMaybeJson(r.schools, []),
      amenities: parseMaybeJson(r.amenities, []),
      comparables: parseMaybeJson(r.comparables, []),
    },
  });
}
