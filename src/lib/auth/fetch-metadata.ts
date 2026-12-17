/**
 * Pure Fetch-Metadata decision. Browsers send Sec-Fetch-Site. A mutating
 * request that omits it but still carries a session cookie must show an
 * Origin or Referer on this host — otherwise it is treated as cross-site.
 */
function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

export function crossSiteBlocked(input: {
  method: string;
  secFetchSite: string | null;
  secFetchMode: string | null;
  secFetchDest: string | null;
  origin: string | null;
  referer: string | null;
  host: string | null;
  cookie: string | null;
}): boolean {
  const site = input.secFetchSite;
  const method = input.method.toUpperCase();
  if (!site || site === "same-origin" || site === "none") {
    if (site) return false;
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
    const cookie = input.cookie ?? "";
    if (!/session_token/i.test(cookie)) return false;
    const expected = (input.host ?? "").trim().toLowerCase();
    if (!expected) return true;
    const originHost = hostOf(input.origin);
    const refererHost = hostOf(input.referer);
    return originHost !== expected && refererHost !== expected;
  }
  const topLevelGet =
    input.secFetchMode === "navigate" &&
    method === "GET" &&
    input.secFetchDest !== "object" &&
    input.secFetchDest !== "embed";
  return !topLevelGet;
}
