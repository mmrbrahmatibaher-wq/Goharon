/** Guards for raw server routes (media upload, cron). */
import { timingSafeEqual } from "node:crypto";
import { crossSiteBlocked } from "@/lib/auth/fetch-metadata";

export function sameSiteOk(request: Request): boolean {
  const url = new URL(request.url);
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return !crossSiteBlocked({
    method: request.method,
    secFetchSite: request.headers.get("sec-fetch-site"),
    secFetchMode: request.headers.get("sec-fetch-mode"),
    secFetchDest: request.headers.get("sec-fetch-dest"),
    origin: request.headers.get("origin"),
    referer: request.headers.get("referer"),
    host: forwarded || request.headers.get("host") || url.host,
    cookie: request.headers.get("cookie"),
  });
}

export async function sessionUserId(request: Request): Promise<string | null> {
  const { auth } = await import("@/lib/auth/server");
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

export async function isAdmin(userId: string): Promise<boolean> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql.query<{ role: string; suspended: boolean }>(`select role, suspended from profiles where user_id = $1`, [userId]);
  return rows[0]?.role === "admin" && !rows[0]?.suspended;
}

/** Bearer CRON_SECRET check (constant time). Unset secret → endpoint disabled. */
export function cronAuthorized(request: Request): "ok" | "unauthorized" | "disabled" {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) return "disabled";
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "unauthorized";
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
