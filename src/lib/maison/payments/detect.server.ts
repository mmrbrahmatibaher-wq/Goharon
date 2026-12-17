import { getRequest } from "@tanstack/react-start/server";
import { countryByCode, countryFromName, type SuggestionSource } from "@/lib/maison/payments/catalog";
import {
  EMPTY_PLACE,
  firstPublicIp,
  placeFromCountry,
  placeFromLookup,
  placeFromVisitor,
  type BuyerPlace,
} from "@/lib/maison/payments/geo";

const LANGUAGE_COUNTRY: Record<string, string> = {
  fa: "IR",
  nl: "NL",
  fr: "FR",
  de: "DE",
  ar: "AE",
  es: "ES",
  it: "IT",
  pt: "PT",
  pl: "PL",
  sv: "SE",
  ja: "JP",
  zh: "CN",
};

const LOOKUP_TTL = 30 * 60 * 1000;

type Stamp = { at: number; place: BuyerPlace };

function memory(): { ip: Map<string, Stamp>; visitor: Map<string, Stamp> } {
  const holder = globalThis as typeof globalThis & {
    __goharonGeo?: { ip: Map<string, Stamp>; visitor: Map<string, Stamp> };
  };
  if (!holder.__goharonGeo) holder.__goharonGeo = { ip: new Map(), visitor: new Map() };
  return holder.__goharonGeo;
}

function remember(map: Map<string, Stamp>, key: string, place: BuyerPlace) {
  map.set(key, { at: Date.now(), place });
  if (map.size <= 200) return;
  const oldest = map.keys().next().value;
  if (oldest) map.delete(oldest);
}

function headerCountry(headers: Headers): string | null {
  const raw =
    headers.get("x-vercel-ip-country") ||
    headers.get("cf-ipcountry") ||
    headers.get("x-country-code") ||
    "";
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return null;
  return code;
}

function languageCountry(header: string): string | null {
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]?.trim() ?? "";
    const region = tag.split("-")[1];
    if (region && /^[A-Za-z]{2}$/.test(region)) {
      const code = region.toUpperCase();
      if (countryByCode(code)) return code;
    }
  }
  for (const part of header.split(",")) {
    const lang = (part.split(";")[0] ?? "").trim().toLowerCase().split("-")[0] ?? "";
    const code = LANGUAGE_COUNTRY[lang];
    if (code && countryByCode(code)) return code;
  }
  return null;
}

function headerIps(headers: Headers): string[] {
  return [
    headers.get("x-vercel-forwarded-for"),
    headers.get("cf-connecting-ip"),
    headers.get("true-client-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ].filter((value): value is string => Boolean(value));
}

async function lookupIp(ip: string): Promise<BuyerPlace | null> {
  const cached = memory().ip.get(ip);
  if (cached && Date.now() - cached.at < LOOKUP_TTL) return cached.place;
  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(2500),
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const place = placeFromLookup(await response.json());
    if (!place) return null;
    remember(memory().ip, ip, place);
    return place;
  } catch {
    return null;
  }
}

async function locateFromNetwork(): Promise<BuyerPlace> {
  let headers: Headers | null = null;
  try {
    headers = getRequest()?.headers ?? null;
  } catch {
    headers = null;
  }
  if (!headers) return EMPTY_PLACE;
  const ip = firstPublicIp(headerIps(headers));
  if (ip) {
    const looked = await lookupIp(ip);
    if (looked?.continent) return looked;
  }
  const code = headerCountry(headers);
  const place = code ? placeFromCountry(code) : null;
  if (!place) return EMPTY_PLACE;
  return { ...place, countryName: countryByCode(code ?? "")?.name ?? null };
}

/** The connection country only, from an edge header. Null when the network does not say. */
export function detectedIpCountry(): string | null {
  try {
    const headers = getRequest()?.headers;
    if (!headers) return null;
    const code = headerCountry(headers);
    return code && countryByCode(code) ? code : null;
  } catch {
    return null;
  }
}

/**
 * Where this buyer is. A public forwarded address is looked up.
 * An edge country header is next. A browser lookup is used only when neither exists.
 * The raw address is never returned.
 */
export async function locateBuyer(userId: string): Promise<BuyerPlace> {
  const network = await locateFromNetwork();
  if (network.continent) return network;
  const saved = memory().visitor.get(userId);
  if (saved && Date.now() - saved.at < LOOKUP_TTL) {
    if (!network.country || saved.place.country === network.country) return saved.place;
  }
  if (network.country) return network;
  return EMPTY_PLACE;
}

export async function adoptVisitorPlace(
  userId: string,
  input: { countryCode: string; continentCode: string; city: string; countryName: string },
): Promise<BuyerPlace> {
  const network = await locateFromNetwork();
  if (network.continent) return network;
  const place = placeFromVisitor(input);
  if (!place) return network.country ? network : EMPTY_PLACE;
  if (network.country && place.country !== network.country) return network;
  remember(memory().visitor, userId, place);
  return place;
}

/** IP is a suggestion only. The buyer's delivery country is chosen on the form. */
export function detectBuyerCountry(accountCountry: string | null): { code: string; source: SuggestionSource } {
  let headers: Headers | null = null;
  try {
    headers = getRequest()?.headers ?? null;
  } catch {
    headers = null;
  }
  const ip = headers ? headerCountry(headers) : null;
  if (ip && countryByCode(ip)) return { code: ip, source: "ip" };
  const named = countryFromName(accountCountry);
  if (named) return { code: named, source: "account" };
  const fromLanguage = headers ? languageCountry(headers.get("accept-language") ?? "") : null;
  if (fromLanguage) return { code: fromLanguage, source: "language" };
  return { code: "US", source: "default" };
}
