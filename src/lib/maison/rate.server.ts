import { getSql } from "@/lib/db";

/** Thrown when a signed-in write exceeds its window. Status is 429. */
export class RateLimitedError extends Error {
  readonly status = 429;
  constructor() {
    super("Too many requests. Wait a moment and try again.");
    this.name = "RateLimitedError";
  }
}

/** Database-backed counter. Returns false when the window is already full. */
export async function allowRate(key: string, max: number, windowMs: number): Promise<boolean> {
  const sql = await getSql();
  const now = Date.now();
  const rows = await sql.query<{ count: number }>(
    `insert into "rateLimit" ("id", "key", "count", "lastRequest")
     values ($1, $2, 1, $3)
     on conflict ("key") do update set
       "count" = case when "rateLimit"."lastRequest" + $4 < $3 then 1 else "rateLimit"."count" + 1 end,
       "lastRequest" = case when "rateLimit"."lastRequest" + $4 < $3 then $3 else "rateLimit"."lastRequest" end
     returning "count"`,
    [crypto.randomUUID(), key, now, windowMs],
  );
  return (Number(rows[0]?.count) || max + 1) <= max;
}

/**
 * Backstop for every authenticated POST server function: 40 writes per
 * function per 10 minutes. Tighter rules (bids, uploads) stay in those handlers.
 */
export async function assertWriteRate(userId: string, path: string): Promise<void> {
  const bucket = path.split("?")[0]?.slice(0, 180) || "write";
  if (!(await allowRate(`sf:${userId}:${bucket}`, 40, 10 * 60 * 1000))) throw new RateLimitedError();
}
