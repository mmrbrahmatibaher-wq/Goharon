/**
 * Canonical public origin for anything that leaves the server: email links,
 * the email logo, pay URLs (QA H1).
 *
 * NEVER derived from request headers (Host / X-Forwarded-Host are attacker
 * controlled). Order: PUBLIC_ORIGIN → BETTER_AUTH_URL → VITE_PUBLIC_HOSTNAME.
 * Outside production a localhost default is used so local copies work.
 */
export function canonicalOrigin(): string {
  const candidates = [process.env.PUBLIC_ORIGIN, process.env.BETTER_AUTH_URL, process.env.VITE_PUBLIC_HOSTNAME];
  for (const raw of candidates) {
    const value = raw?.trim();
    if (!value) continue;
    const withProto = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const url = new URL(withProto);
      if (url.protocol !== "https:" && !isLoopback(url.hostname)) continue;
      return url.origin;
    } catch {
      continue;
    }
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    throw new Error("PUBLIC_ORIGIN (or BETTER_AUTH_URL) must be set in production for email links.");
  }
  return "http://localhost:8080";
}

function isLoopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}
