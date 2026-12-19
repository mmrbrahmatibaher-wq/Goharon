/**
 * Security headers + request-size guard shared by the Nitro middleware
 * (deployed) and the Vite dev plugin (local). QA SEC-07, PERF-03.
 *
 * CSP note: production SSR stamps a per-request nonce on TanStack's hydration
 * scripts (router `ssr.nonce`) and drops 'unsafe-inline'. Dev keeps
 * 'unsafe-inline' because Vite's HMR client is an inline script we do not own.
 */
export const SERVER_FN_BODY_LIMIT = 256 * 1024;

/** @param {NodeJS.ProcessEnv} [env]
 *  @param {string} [nonce] */
export function securityHeaders(env = process.env, nonce) {
  const ancestors = (env.FRAME_ANCESTORS || "'self'").trim();
  const extraScript = `${String(env.VITE_GROK_EXTENSIONS ?? "").trim() !== "0" ? " https://grok.com" : ""} https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com https://cdn.jsdelivr.net`;
  const scriptSrc = nonce
    ? `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' https://www.youtube.com https://www.youtube-nocookie.com${extraScript}`
    : `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.youtube.com https://www.youtube-nocookie.com${extraScript}`;
  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    // Maison films on lot pages. Parent page only frames YouTube; the player stays on youtube-nocookie.
    `frame-src https://www.youtube-nocookie.com https://www.youtube.com https://challenges.cloudflare.com https://www.google.com`,
    "connect-src 'self' https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com https://cdn.jsdelivr.net https://storage.googleapis.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${ancestors}`,
  ].join("; ");
  return {
    "content-security-policy": csp,
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=(), compute-pressure=*",
    "cross-origin-opener-policy": "same-origin-allow-popups",
    ...(ancestors === "'none'" ? { "x-frame-options": "DENY" } : ancestors === "'self'" ? { "x-frame-options": "SAMEORIGIN" } : {}),
  };
}

/**
 * Returns a status code to reject with, or 0 to continue.
 * @param {string} method
 * @param {string} pathname
 * @param {any} headers Fetch Headers or a Node IncomingHttpHeaders object
 * @returns {number}
 */
export function bodyGuard(method, pathname, headers) {
  if (method !== "POST" || !pathname.startsWith("/_serverFn")) return 0;
  const raw = headers.get ? headers.get("content-length") : headers["content-length"];
  if (raw == null || raw === "") {
    const te = headers.get ? headers.get("transfer-encoding") : headers["transfer-encoding"];
    return te ? 411 : 0;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 400;
  return n > SERVER_FN_BODY_LIMIT ? 413 : 0;
}
