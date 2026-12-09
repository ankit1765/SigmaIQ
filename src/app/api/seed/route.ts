import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function POST() {
  await ensureSeeded();
  return NextResponse.json({ ok: true });
}

export async function GET() {
  await ensureSeeded();
  return NextResponse.json({ ok: true });
}
