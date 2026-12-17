/**
 * Continent → one sandbox gateway, and IP parsing.
 * Nothing here contacts a network or keeps an address.
 */

export type ContinentCode = "EU" | "NA" | "SA" | "AS" | "AF" | "OC" | "AN";

export type GatewayId = "paypal" | "visa" | "amex" | "apple_pay";

export type GatewayOffer = {
  id: GatewayId;
  method: "paypal" | "card" | "apple_pay";
  label: string;
  continent: ContinentCode;
  continentName: string;
};

export type BuyerPlace = {
  country: string | null;
  countryName: string | null;
  city: string | null;
  continent: ContinentCode | null;
  continentName: string | null;
  source: "ip" | "edge" | "visitor" | null;
};

export const EMPTY_PLACE: BuyerPlace = {
  country: null,
  countryName: null,
  city: null,
  continent: null,
  continentName: null,
  source: null,
};

export const CONTINENT_NAME: Record<ContinentCode, string> = {
  EU: "Europe",
  NA: "North America",
  SA: "South America",
  AS: "Asia",
  AF: "Africa",
  OC: "Oceania",
  AN: "Antarctica",
};

const GATEWAY: Record<ContinentCode, Omit<GatewayOffer, "continent" | "continentName">> = {
  EU: { id: "paypal", method: "paypal", label: "PayPal" },
  NA: { id: "amex", method: "card", label: "American Express" },
  SA: { id: "visa", method: "card", label: "Visa" },
  AS: { id: "apple_pay", method: "apple_pay", label: "Apple Pay" },
  AF: { id: "visa", method: "card", label: "Visa" },
  OC: { id: "apple_pay", method: "apple_pay", label: "Apple Pay" },
  AN: { id: "visa", method: "card", label: "Visa" },
};

export function isContinent(value: string): value is ContinentCode {
  return Object.prototype.hasOwnProperty.call(CONTINENT_NAME, value);
}

export function isGatewayId(value: string): value is GatewayId {
  return value === "paypal" || value === "visa" || value === "amex" || value === "apple_pay";
}

export function gatewayForContinent(code: ContinentCode): GatewayOffer {
  return { ...GATEWAY[code], continent: code, continentName: CONTINENT_NAME[code] };
}

export function gatewayAccepts(id: GatewayId, method: string): boolean {
  if (id === "paypal") return method === "paypal";
  if (id === "apple_pay") return method === "apple_pay";
  return method === "card";
}

function assign(into: Record<string, ContinentCode>, continent: ContinentCode, codes: string) {
  for (const code of codes.split(/\s+/)) {
    if (code) into[code] = continent;
  }
}

/** Country code → continent. Used only when a lookup did not return a continent. */
export const CONTINENT_BY_COUNTRY: Record<string, ContinentCode> = {};

assign(
  CONTINENT_BY_COUNTRY,
  "EU",
  `AL AD AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK`,
);
assign(
  CONTINENT_BY_COUNTRY,
  "NA",
  `AG AI AW BB BM BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI`,
);
assign(CONTINENT_BY_COUNTRY, "SA", `AR BO BR CL CO EC FK GF GY PE PY SR UY VE`);
assign(
  CONTINENT_BY_COUNTRY,
  "AS",
  `AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE`,
);
assign(
  CONTINENT_BY_COUNTRY,
  "AF",
  `AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW`,
);
assign(CONTINENT_BY_COUNTRY, "OC", `AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS`);
assign(CONTINENT_BY_COUNTRY, "AN", `AQ`);

// These country codes spell a continent code. Keep them on the right continent.
CONTINENT_BY_COUNTRY.AF = "AS";
CONTINENT_BY_COUNTRY.AS = "OC";
CONTINENT_BY_COUNTRY.NA = "AF";

export function cleanLabel(value: unknown, max = 80): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/[\u0000-\u001f<>]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, max);
  return text || null;
}

export function placeFromLookup(data: unknown): BuyerPlace | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (row.success === false) return null;
  const country = typeof row.country_code === "string" ? row.country_code.trim().toUpperCase() : "";
  const continent = typeof row.continent_code === "string" ? row.continent_code.trim().toUpperCase() : "";
  if (!/^[A-Z]{2}$/.test(country) || !isContinent(continent)) return null;
  return {
    country,
    countryName: cleanLabel(row.country),
    city: cleanLabel(row.city),
    continent,
    continentName: CONTINENT_NAME[continent],
    source: "ip",
  };
}

export function placeFromCountry(code: string): BuyerPlace | null {
  const country = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return null;
  const continent = CONTINENT_BY_COUNTRY[country] ?? null;
  return {
    country,
    countryName: null,
    city: null,
    continent,
    continentName: continent ? CONTINENT_NAME[continent] : null,
    source: "edge",
  };
}

export function placeFromVisitor(input: {
  countryCode: string;
  continentCode: string;
  city: string;
  countryName: string;
}): BuyerPlace | null {
  const country = input.countryCode.trim().toUpperCase();
  const claimed = input.continentCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return null;
  const mapped = CONTINENT_BY_COUNTRY[country] ?? null;
  const continent = mapped ?? (isContinent(claimed) ? claimed : null);
  if (!continent) return null;
  return {
    country,
    countryName: cleanLabel(input.countryName),
    city: cleanLabel(input.city),
    continent,
    continentName: CONTINENT_NAME[continent],
    source: "visitor",
  };
}

function normalizeIp(raw: string): string | null {
  let text = raw.trim().replace(/^"|"$/g, "");
  if (!text || text.toLowerCase() === "unknown") return null;
  if (text.startsWith("[")) {
    const end = text.indexOf("]");
    if (end > 1) text = text.slice(1, end);
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(text)) text = text.slice(0, text.lastIndexOf(":"));
  if (text.toLowerCase().startsWith("::ffff:")) {
    const mapped = text.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(mapped)) text = mapped;
  }
  return text;
}

function isPublicIpv4(ip: string): boolean {
  const match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return false;
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a >= 224) return false;
  return true;
}

function isPublicIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (!/^[0-9a-f:]+$/.test(lower) || !lower.includes(":")) return false;
  if (lower === "::" || lower === "::1") return false;
  const head = (lower.split(":")[0] ?? "").padStart(4, "0");
  if (head.startsWith("fc") || head.startsWith("fd")) return false;
  if (/^fe[89ab]/.test(head)) return false;
  return true;
}

export function isPublicIp(ip: string): boolean {
  return ip.includes(":") ? isPublicIpv6(ip) : isPublicIpv4(ip);
}

/** First public address in header order. Private and loopback hops are skipped. */
export function firstPublicIp(values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    if (!value) continue;
    for (const part of value.split(",")) {
      const ip = normalizeIp(part);
      if (ip && isPublicIp(ip)) return ip;
    }
  }
  return null;
}
