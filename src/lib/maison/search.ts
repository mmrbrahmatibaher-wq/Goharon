export type AuctionSearch = {
  phase: "live" | "upcoming" | "past";
  metal: string;
  gem: string;
  brand: string;
  q: string;
};

export type JewelrySearch = {
  metal: string;
  karat: string;
  gem: string;
  brand: string;
  condition: string;
  cert: string;
  phase: string;
  tier: string;
  min: string;
  max: string;
  q: string;
};

function str(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 80) : "";
}

export function auctionSearch(partial?: Partial<AuctionSearch>): AuctionSearch {
  return { phase: "live", metal: "", gem: "", brand: "", q: "", ...partial };
}

export function jewelrySearch(partial?: Partial<JewelrySearch>): JewelrySearch {
  return {
    metal: "",
    karat: "",
    gem: "",
    brand: "",
    condition: "",
    cert: "",
    phase: "",
    tier: "",
    min: "",
    max: "",
    q: "",
    ...partial,
  };
}

export function parseAuctionSearch(search: Record<string, unknown>): AuctionSearch {
  const phase = search.phase === "upcoming" || search.phase === "past" ? search.phase : "live";
  return auctionSearch({
    phase,
    metal: str(search.metal),
    gem: str(search.gem),
    brand: str(search.brand),
    q: str(search.q),
  });
}

export function parseJewelrySearch(search: Record<string, unknown>): JewelrySearch {
  const phase =
    search.phase === "live" || search.phase === "upcoming" || search.phase === "past"
      ? search.phase
      : "";
  const tier = search.tier === "high" ? "high" : "";
  return jewelrySearch({
    metal: str(search.metal),
    karat: str(search.karat),
    gem: str(search.gem),
    brand: str(search.brand),
    condition: str(search.condition),
    cert: str(search.cert),
    phase,
    tier,
    min: str(search.min),
    max: str(search.max),
    q: str(search.q),
  });
}

/**
 * Same-origin path only (QA SEC-03). Browsers treat "/\\evil.example" like
 * "//evil.example", so backslashes, control characters and anything that
 * resolves to another origin are rejected.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== "string" || value.length > 200) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return "/";
  }
  try {
    const base = "https://goharon.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
