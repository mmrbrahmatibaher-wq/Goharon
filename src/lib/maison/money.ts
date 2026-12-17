/**
 * Strict money parsing shared by client and server (QA M2, L1).
 *
 * Amounts are integer US cents. One ceiling applies everywhere — opening bid,
 * increment, reserve, estimate and bids — so a lot can never be created that
 * nobody is allowed to bid on. Scientific notation ("1e3"), more than two
 * decimals ("1130.005"), negatives, NaN and Infinity are rejected rather than
 * silently rounded.
 */
export const MAX_CENTS = 5_000_000_000; // US$50,000,000
export const MAX_DOLLARS = MAX_CENTS / 100;

const MONEY_RE = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/;

export type MoneyResult = { ok: true; cents: number } | { ok: false; error: string };

export function parseMoney(input: unknown, opts: { allowZero?: boolean } = {}): MoneyResult {
  let text: string;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) return { ok: false, error: "Enter an amount in US dollars." };
    text = String(input);
  } else if (typeof input === "string") {
    text = input.trim().replace(/^\$/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  } else {
    return { ok: false, error: "Enter an amount in US dollars." };
  }
  if (!MONEY_RE.test(text)) {
    return { ok: false, error: "Use a plain dollar amount with at most two decimals (for example 1250 or 1250.50)." };
  }
  const [whole, frac = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return { ok: false, error: "That amount is too large." };
  if (cents === 0 && !opts.allowZero) return { ok: false, error: "The amount must be above zero." };
  if (cents > MAX_CENTS) {
    return { ok: false, error: `The maximum amount is $${MAX_DOLLARS.toLocaleString("en-US")}.` };
  }
  return { ok: true, cents };
}

/** Optional money field: empty → null, otherwise strict. */
export function parseOptionalMoney(input: unknown): MoneyResult | { ok: true; cents: null } {
  if (input == null || (typeof input === "string" && input.trim() === "")) return { ok: true, cents: null };
  return parseMoney(input);
}
