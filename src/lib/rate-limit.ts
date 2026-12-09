import { sql } from "./db";

export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSec: number };

/** Sliding fixed-window counter stored in Postgres/PGlite. */
export async function consumeRateLimit(args: {
  bucket: string;
  limit: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const now = Date.now();
  const rows = await sql<{ count: number; window_start: string | Date }>(
    "select count, window_start from rate_limits where bucket = $1",
    [args.bucket],
  );

  if (!rows[0]) {
    await sql(
      `insert into rate_limits (bucket, count, window_start)
       values ($1, 1, now())
       on conflict (bucket) do update set count = 1, window_start = now()`,
      [args.bucket],
    );
    return { ok: true, remaining: args.limit - 1 };
  }

  const startMs = new Date(rows[0].window_start).getTime();
  if (now - startMs >= args.windowSec * 1000) {
    await sql(
      "update rate_limits set count = 1, window_start = now() where bucket = $1",
      [args.bucket],
    );
    return { ok: true, remaining: args.limit - 1 };
  }

  if (rows[0].count >= args.limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((args.windowSec * 1000 - (now - startMs)) / 1000),
    );
    return { ok: false, retryAfterSec };
  }

  await sql("update rate_limits set count = count + 1 where bucket = $1", [
    args.bucket,
  ]);
  return { ok: true, remaining: args.limit - rows[0].count - 1 };
}

export async function enforceRateLimits(
  checks: Array<{ bucket: string; limit: number; windowSec: number }>,
): Promise<Response | null> {
  for (const check of checks) {
    const result = await consumeRateLimit(check);
    if (!result.ok) {
      return Response.json(
        {
          error: "Rate limit exceeded. Try again shortly.",
          code: "RATE_LIMITED",
          retryAfterSec: result.retryAfterSec,
        },
        {
          status: 429,
          headers: { "Retry-After": String(result.retryAfterSec) },
        },
      );
    }
  }
  return null;
}
