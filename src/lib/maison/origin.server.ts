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

function trustedSiteHost(host: string): boolean {
  return (
    isLoopback(host) ||
    host === "grok.me" ||
    host.endsWith(".grok.me") ||
    host === "grok-sandbox.com" ||
    host.endsWith(".grok-sandbox.com")
  );
}

/** Origin of the page the visitor is using, when the host is one this house serves. */
export function pageOrigin(request: Request): string | null {
  const fromUrl = (() => {
    try {
      return new URL(request.url).host;
    } catch {
      return "";
    }
  })();
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? "";
  const hostHeader = request.headers.get("host")?.trim() ?? "";
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const candidates = [forwarded, fromUrl, hostHeader];
  const parsed: string[] = [];
  for (const raw of candidates) {
    const value = raw.trim().toLowerCase();
    if (!/^[a-z0-9.-]+(?::\d{1,5})?$/.test(value)) continue;
    const name = value.split(":")[0] ?? "";
    if (!trustedSiteHost(name)) continue;
    const loopback = isLoopback(name);
    const https = proto === "https" || (!loopback && proto !== "http");
    const port = loopback && value.includes(":") ? value.slice(value.lastIndexOf(":")) : "";
    parsed.push(`${https ? "https" : "http"}://${name}${port}`);
  }
  return parsed.find((origin) => !isLoopback(new URL(origin).hostname)) ?? parsed[0] ?? null;
}
