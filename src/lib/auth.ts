import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireIdentity } from "../../cursor/identity";
import { sql } from "./db";
import { BASE_PATH } from "./base-path";

export const SESSION_COOKIE = "sigmaiq_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7;

async function getSigningSecret(): Promise<string> {
  const env = process.env.SESSION_SECRET?.trim();
  if (env) return env;

  const existing = await sql<{ value: string }>(
    "select value from app_meta where key = $1",
    ["session_signing_secret"],
  );
  if (existing[0]?.value) return existing[0].value;

  const generated = randomBytes(32).toString("hex");
  await sql(
    `insert into app_meta (key, value) values ($1, $2)
     on conflict (key) do nothing`,
    ["session_signing_secret", generated],
  );
  const again = await sql<{ value: string }>(
    "select value from app_meta where key = $1",
    ["session_signing_secret"],
  );
  return again[0]?.value || generated;
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromB64url(input: string): string {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString(
    "utf8",
  );
}

export async function signSession(userId: string): Promise<string> {
  const secret = await getSigningSecret();
  const payload = b64url(
    JSON.stringify({
      uid: userId,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
      v: 1,
    }),
  );
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<{ userId: string } | null> {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const secret = await getSigningSecret();
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(fromB64url(payload)) as {
      uid?: string;
      exp?: number;
    };
    if (!data.uid || !data.exp || data.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { userId: data.uid };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(token: string) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: BASE_PATH || "/",
    maxAge: SESSION_TTL_SEC,
  };
}

export type AuthContext = {
  viewerSub: string;
  viewerEmail: string;
  buyerUserId: string;
};

/** Require Cursor sign-in (or local simulated identity) plus a signed buyer session cookie. */
export async function requireAppAuth(
  req: NextRequest,
): Promise<AuthContext | NextResponse> {
  const identity = await requireIdentity(req);
  if (identity instanceof Response) {
    return NextResponse.json(
      { error: "Sign in required", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  if (!session) {
    return NextResponse.json(
      { error: "Choose a buyer user first", code: "NO_BUYER_SESSION" },
      { status: 401 },
    );
  }

  const users = await sql<{ id: string }>("select id from users where id = $1", [
    session.userId,
  ]);
  if (!users[0]) {
    return NextResponse.json(
      { error: "Invalid buyer session", code: "INVALID_SESSION" },
      { status: 401 },
    );
  }

  return {
    viewerSub: identity.sub,
    viewerEmail: identity.email || "",
    buyerUserId: session.userId,
  };
}

/** Cursor identity only (for setting session / admin reads that still need a signed-in person). */
export async function requireViewer(req: NextRequest) {
  const identity = await requireIdentity(req);
  if (identity instanceof Response) {
    return NextResponse.json(
      { error: "Sign in required", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }
  return identity;
}
