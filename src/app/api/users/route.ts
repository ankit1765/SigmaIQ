import { NextRequest, NextResponse } from "next/server";
import { BUYERS, buyerById } from "@/lib/buyers";
import { requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";

const BUYER_ORDER = BUYERS.map((buyer) => buyer.id);

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;

  const rows = await sql<{
    id: string;
    name: string;
    role: string;
    avatar_color: string;
  }>("select id, name, role, avatar_color from users");
  const users = rows
    .map((row) => {
      const profile = buyerById(row.id);
      return {
        ...row,
        headline: profile?.headline ?? "Buyer",
        story: profile?.story ?? "",
        budget_label: profile?.budgetLabel ?? "",
        sort: profile ? BUYER_ORDER.indexOf(row.id) : 99,
      };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
    .map(({ sort: _sort, ...user }) => user);
  return NextResponse.json({ users });
}
