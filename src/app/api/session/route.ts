import { BASE_PATH } from "@/lib/base-path";
import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import {
  requireViewer,
  sessionCookieOptions,
  signSession,
  SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth";
import { enforceRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ viewer: { sub: viewer.sub }, user: null });
  }
  const users = await sql(
    "select id, name, role, avatar_color from users where id = $1",
    [session.userId],
  );
  return NextResponse.json({
    viewer: { sub: viewer.sub },
    user: users[0] || null,
  });
}

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;

  const limited = await enforceRateLimits([
    { bucket: `session:set:${viewer.sub}`, limit: 30, windowSec: 60 },
    { bucket: "session:set:global", limit: 200, windowSec: 60 },
  ]);
  if (limited) return limited;

  const body = await req.json().catch(() => ({}));
  const userId = String((body as { userId?: string }).userId || "");
  if (!userId) {
    return NextResponse.json({ error: "userId required" }, { status: 400 });
  }

  const users = await sql(
    "select id, name, role, avatar_color from users where id = $1",
    [userId],
  );
  if (!users[0]) {
    return NextResponse.json({ error: "Unknown user" }, { status: 404 });
  }

  const token = await signSession(userId);
  const res = NextResponse.json({ ok: true, user: users[0] });
  const cookie = sessionCookieOptions(token);
  res.cookies.set(cookie);
  return res;
}

export async function DELETE(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    path: BASE_PATH || "/",
    maxAge: 0,
  });
  return res;
}
