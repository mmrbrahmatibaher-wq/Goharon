/**
 * Deployed (Nitro) security middleware: request-size guard for server
 * functions and security headers on every response (QA SEC-07, PERF-03).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { bodyGuard, securityHeaders } from "../../scripts/security-headers.mjs";

interface SecEvent {
  url: URL;
  req: { method: string; headers: Headers };
}

type NonceStore = AsyncLocalStorage<string>;
const g = globalThis as typeof globalThis & { __goharonCspNonce?: NonceStore };
g.__goharonCspNonce ??= new AsyncLocalStorage<string>();

export default async function securityMiddleware(event: SecEvent, next: () => unknown | Promise<unknown>): Promise<unknown> {
  const status = bodyGuard((event.req.method ?? "GET").toUpperCase(), event.url.pathname, event.req.headers);
  if (status) return new Response(status === 413 ? "Request body too large" : "Bad request", { status });
  const production = process.env.NODE_ENV === "production";
  const nonce = production ? randomBytes(16).toString("base64") : "";
  const result = await (production ? g.__goharonCspNonce!.run(nonce, () => next()) : next());
  if (result instanceof Response) {
    const headers = securityHeaders(process.env, production ? nonce : undefined) as Record<string, string>;
    // Media responses carry their own stricter CSP.
    const own = result.headers.get("content-security-policy");
    for (const [k, v] of Object.entries(headers)) {
      if (k === "content-security-policy" && own) continue;
      try {
        result.headers.set(k, v);
      } catch {
        // immutable headers (e.g. fetched static asset): wrap once
        const copy = new Headers(result.headers);
        for (const [k2, v2] of Object.entries(headers)) if (!(k2 === "content-security-policy" && own)) copy.set(k2, v2);
        return new Response(result.body, { status: result.status, statusText: result.statusText, headers: copy });
      }
    }
  }
  return result;
}
