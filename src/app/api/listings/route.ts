import { withBasePhotos } from "@/lib/base-path";
import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { parseMaybeJson } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim() || "";
  const status = sp.get("status") || "all";
  const type = sp.get("type") || "";
  const city = sp.get("city") || "";
  const minPrice = Number(sp.get("minPrice") || 0);
  const maxPrice = Number(sp.get("maxPrice") || 0);
  const beds = Number(sp.get("beds") || 0);
  const baths = Number(sp.get("baths") || 0);

  const clauses: string[] = ["1=1"];
  const params: unknown[] = [];
  const add = (clause: string, value: unknown) => {
    params.push(value);
    clauses.push(clause.replace("?", `$${params.length}`));
  };

  if (status === "active" || status === "sold") add("status = ?", status);
  if (type) add("property_type = ?", type);
  if (city) add("city = ?", city);
  if (minPrice > 0) add("list_price >= ?", minPrice);
  if (maxPrice > 0) add("list_price <= ?", maxPrice);
  if (beds > 0) add("beds >= ?", beds);
  if (baths > 0) add("baths >= ?", baths);
  if (q) {
    params.push(`%${q}%`);
    clauses.push(
      `(address ilike $${params.length} or city ilike $${params.length} or neighbourhood ilike $${params.length} or mls_number ilike $${params.length})`,
    );
  }

  const rows = await sql(
    `select * from listings where ${clauses.join(" and ")} order by listed_at desc`,
    params,
  );

  const listings = rows.map((r) => ({
    ...r,
    features: parseMaybeJson(r.features, []),
    photos: withBasePhotos(parseMaybeJson<string[]>(r.photos, [])),
    price_history: parseMaybeJson(r.price_history, []),
    schools: parseMaybeJson(r.schools, []),
    amenities: parseMaybeJson(r.amenities, []),
    comparables: parseMaybeJson(r.comparables, []),
  }));

  return NextResponse.json({ listings, count: listings.length });
}
