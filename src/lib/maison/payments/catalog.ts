/**
 * Buyer-country rules for the sandbox desk.
 * The house account country does not choose the methods. These offers are
 * labels for a test, not a contract with any payment provider.
 */
import { usd } from "@/lib/maison/format";

export type MethodKind = "card" | "paypal" | "wallet" | "reference";
export type CardBrand = "visa" | "mastercard" | "amex" | "discover";
export type MethodId =
  | "card"
  | "cartes_bancaires"
  | "paypal"
  | "apple_pay"
  | "google_pay"
  | "sepa"
  | "uk_bank"
  | "ach"
  | "ideal"
  | "bancontact"
  | "sofort"
  | "klarna"
  | "przelewy24"
  | "blik"
  | "bizum"
  | "eps"
  | "multibanco"
  | "mbway"
  | "swish"
  | "vipps"
  | "mobilepay"
  | "twint"
  | "paynow"
  | "upi"
  | "pix"
  | "spei"
  | "unionpay"
  | "alipay"
  | "wechat"
  | "mada"
  | "interac"
  | "fps"
  | "local_transfer";

export type SuggestionSource = "ip" | "account" | "language" | "default";

export type MethodOffer = {
  id: MethodId;
  label: string;
  detail: string;
  kind: MethodKind;
  hints: string[];
};

export type CheckoutQuote = {
  billingCountry: string;
  countryName: string;
  countryNote: string | null;
  currency: string;
  invoiceCents: number;
  invoiceLabel: string;
  displayAmount: number;
  displayLabel: string;
  rateNote: string;
  methods: MethodOffer[];
};

type Country = {
  code: string;
  name: string;
  currency: string;
  methods: MethodId[];
  cardBrands: CardBrand[];
  note: string | null;
};

/** Placeholder until the house chooses a home. Not the buyer's country. */
export const MERCHANT_COUNTRY = "GB";

export const MERCHANT_NOTE =
  "Placeholder house account: United Kingdom. It does not choose your methods. Nothing is sent to a bank.";

export const RATE_NOTE =
  "Illustrative rate for this test desk, not a live market rate. The amount of record stays in US dollars.";

const CARD_HINTS = [
  "4242 4242 4242 4242 confirms (Visa).",
  "5555 5555 5555 4444 confirms (Mastercard).",
  "3782 822463 10005 confirms only where American Express is offered.",
  "6011 1111 1111 1117 confirms only for a United States billing country.",
  "4000 0000 0000 0002 is declined.",
  "4000 0000 0000 9995 is insufficient funds.",
  "4000 0000 0000 0119 waits, then confirms.",
  "4000 0000 0000 0341 waits, then declines.",
  "Any future expiry, written MM/YY. 01/20 is expired. Any code except 000. American Express uses 4 digits.",
];

const CB_HINTS = [
  "4000 0000 0000 0077 confirms.",
  "4000 0000 0000 0002 is declined.",
  "Any future expiry, written MM/YY. Any 3-digit code except 000.",
];

const PAYPAL_HINTS = [
  "buyer@sandbox.goharon.test confirms.",
  "fail@sandbox.goharon.test is declined.",
  "pending@sandbox.goharon.test waits, then confirms.",
];

const WALLET_HINTS = [
  "TEST-OK confirms.",
  "TEST-FAIL is declined.",
  "TEST-WAIT waits, then confirms.",
  "This does not open Apple or Google.",
];

const REFERENCE_HINTS = [
  "SANDBOX-OK confirms.",
  "SANDBOX-FAIL is declined.",
  "SANDBOX-WAIT waits, then confirms.",
  "Do not enter a real account number. Only these references are accepted.",
];

const METHODS: Record<MethodId, Omit<MethodOffer, "id">> = {
  card: {
    label: "Credit or debit card",
    detail: "Visa and Mastercard. American Express or Discover only where this billing country offers them.",
    kind: "card",
    hints: CARD_HINTS,
  },
  cartes_bancaires: {
    label: "Cartes Bancaires",
    detail: "French bank card. A published test number only. No network is contacted.",
    kind: "card",
    hints: CB_HINTS,
  },
  paypal: {
    label: "PayPal",
    detail: "Sandbox address only. PayPal is not connected.",
    kind: "paypal",
    hints: PAYPAL_HINTS,
  },
  apple_pay: {
    label: "Apple Pay",
    detail: "Sandbox code only. Apple Pay is not connected.",
    kind: "wallet",
    hints: WALLET_HINTS,
  },
  google_pay: {
    label: "Google Pay",
    detail: "Sandbox code only. Google Pay is not connected.",
    kind: "wallet",
    hints: WALLET_HINTS,
  },
  sepa: { label: "SEPA transfer", detail: "Sandbox reference only. No transfer is sent.", kind: "reference", hints: REFERENCE_HINTS },
  uk_bank: { label: "UK bank transfer", detail: "Sandbox reference only. No transfer is sent.", kind: "reference", hints: REFERENCE_HINTS },
  ach: { label: "ACH transfer", detail: "Sandbox reference only. No transfer is sent.", kind: "reference", hints: REFERENCE_HINTS },
  ideal: { label: "iDEAL", detail: "Dutch bank label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  bancontact: { label: "Bancontact", detail: "Belgian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  sofort: { label: "Sofort", detail: "Sandbox reference only. No bank is opened.", kind: "reference", hints: REFERENCE_HINTS },
  klarna: { label: "Klarna", detail: "Sandbox reference only. Klarna is not connected.", kind: "reference", hints: REFERENCE_HINTS },
  przelewy24: { label: "Przelewy24", detail: "Polish label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  blik: { label: "BLIK", detail: "Polish label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  bizum: { label: "Bizum", detail: "Spanish label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  eps: { label: "EPS", detail: "Austrian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  multibanco: { label: "Multibanco", detail: "Portuguese label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  mbway: { label: "MB WAY", detail: "Portuguese label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  swish: { label: "Swish", detail: "Swedish label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  vipps: { label: "Vipps", detail: "Norwegian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  mobilepay: { label: "MobilePay", detail: "Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  twint: { label: "TWINT", detail: "Swiss label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  paynow: { label: "PayNow", detail: "Singapore label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  upi: { label: "UPI", detail: "Indian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  pix: { label: "Pix", detail: "Brazilian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  spei: { label: "SPEI", detail: "Mexican label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  unionpay: { label: "UnionPay", detail: "Sandbox reference only. UnionPay is not connected.", kind: "reference", hints: REFERENCE_HINTS },
  alipay: { label: "Alipay", detail: "Sandbox reference only. Alipay is not connected.", kind: "reference", hints: REFERENCE_HINTS },
  wechat: { label: "WeChat Pay", detail: "Sandbox reference only. WeChat is not connected.", kind: "reference", hints: REFERENCE_HINTS },
  mada: { label: "mada", detail: "Saudi label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  interac: { label: "Interac", detail: "Canadian label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  fps: { label: "FPS", detail: "Hong Kong label. Sandbox reference only.", kind: "reference", hints: REFERENCE_HINTS },
  local_transfer: {
    label: "Sandbox transfer",
    detail: "The only test method for this billing country. No bank is contacted.",
    kind: "reference",
    hints: REFERENCE_HINTS,
  },
};

const FX: Record<string, { perUsd: number; digits: number }> = {
  USD: { perUsd: 1, digits: 2 },
  EUR: { perUsd: 0.92, digits: 2 },
  GBP: { perUsd: 0.78, digits: 2 },
  CAD: { perUsd: 1.36, digits: 2 },
  CHF: { perUsd: 0.88, digits: 2 },
  PLN: { perUsd: 4, digits: 2 },
  SEK: { perUsd: 10.5, digits: 2 },
  NOK: { perUsd: 10.8, digits: 2 },
  DKK: { perUsd: 6.8, digits: 2 },
  AED: { perUsd: 3.67, digits: 2 },
  SAR: { perUsd: 3.75, digits: 2 },
  QAR: { perUsd: 3.64, digits: 2 },
  KWD: { perUsd: 0.307, digits: 3 },
  BHD: { perUsd: 0.376, digits: 3 },
  TRY: { perUsd: 34, digits: 2 },
  INR: { perUsd: 84, digits: 2 },
  JPY: { perUsd: 150, digits: 0 },
  CNY: { perUsd: 7.2, digits: 2 },
  HKD: { perUsd: 7.8, digits: 2 },
  SGD: { perUsd: 1.34, digits: 2 },
  AUD: { perUsd: 1.52, digits: 2 },
  BRL: { perUsd: 5.7, digits: 2 },
  MXN: { perUsd: 20, digits: 2 },
  ZAR: { perUsd: 18, digits: 2 },
};

const IRAN_NOTE =
  "International cards are not offered when the billing country is Iran. PayPal here is a sandbox label, not a live PayPal account. The invoice stays in US dollars.";

const CHINA_NOTE = "The methods for China are sandbox labels. Nothing is sent to a wallet or a bank.";

function country(
  code: string,
  name: string,
  currency: string,
  methods: MethodId[],
  cardBrands: CardBrand[] = ["visa", "mastercard"],
  note: string | null = null,
): Country {
  return { code, name, currency, methods, cardBrands, note };
}

const COUNTRIES: Country[] = [
  country("US", "United States", "USD", ["card", "paypal", "apple_pay", "google_pay", "ach"], ["visa", "mastercard", "amex", "discover"]),
  country("CA", "Canada", "CAD", ["card", "paypal", "apple_pay", "google_pay", "interac"], ["visa", "mastercard", "amex"]),
  country("GB", "United Kingdom", "GBP", ["card", "paypal", "apple_pay", "google_pay", "uk_bank"], ["visa", "mastercard", "amex"]),
  country("IE", "Ireland", "EUR", ["card", "paypal", "apple_pay", "google_pay", "sepa"]),
  country("FR", "France", "EUR", ["card", "cartes_bancaires", "paypal", "apple_pay", "google_pay", "sepa"], ["visa", "mastercard", "amex"]),
  country("DE", "Germany", "EUR", ["card", "paypal", "apple_pay", "google_pay", "sofort", "klarna", "sepa"], ["visa", "mastercard", "amex"]),
  country("NL", "Netherlands", "EUR", ["card", "paypal", "apple_pay", "google_pay", "ideal", "sepa"], ["visa", "mastercard", "amex"]),
  country("BE", "Belgium", "EUR", ["card", "paypal", "apple_pay", "google_pay", "bancontact", "sepa"]),
  country("LU", "Luxembourg", "EUR", ["card", "paypal", "apple_pay", "google_pay", "sepa"]),
  country("AT", "Austria", "EUR", ["card", "paypal", "apple_pay", "google_pay", "eps", "sepa"]),
  country("ES", "Spain", "EUR", ["card", "paypal", "apple_pay", "google_pay", "bizum", "sepa"], ["visa", "mastercard", "amex"]),
  country("PT", "Portugal", "EUR", ["card", "paypal", "apple_pay", "google_pay", "multibanco", "mbway"]),
  country("IT", "Italy", "EUR", ["card", "paypal", "apple_pay", "google_pay", "sepa"], ["visa", "mastercard", "amex"]),
  country("CH", "Switzerland", "CHF", ["card", "paypal", "apple_pay", "google_pay", "twint"], ["visa", "mastercard", "amex"]),
  country("SE", "Sweden", "SEK", ["card", "paypal", "apple_pay", "google_pay", "swish", "klarna"], ["visa", "mastercard", "amex"]),
  country("NO", "Norway", "NOK", ["card", "paypal", "apple_pay", "google_pay", "vipps"]),
  country("DK", "Denmark", "DKK", ["card", "paypal", "apple_pay", "google_pay", "mobilepay"]),
  country("FI", "Finland", "EUR", ["card", "paypal", "apple_pay", "google_pay", "mobilepay", "sepa"]),
  country("PL", "Poland", "PLN", ["card", "paypal", "apple_pay", "google_pay", "przelewy24", "blik"]),
  country("AE", "United Arab Emirates", "AED", ["card", "paypal", "apple_pay", "google_pay"], ["visa", "mastercard", "amex"]),
  country("SA", "Saudi Arabia", "SAR", ["card", "mada", "apple_pay", "google_pay"]),
  country("QA", "Qatar", "QAR", ["card", "apple_pay", "google_pay"]),
  country("KW", "Kuwait", "KWD", ["card", "apple_pay"]),
  country("BH", "Bahrain", "BHD", ["card", "apple_pay"]),
  country("TR", "Turkey", "TRY", ["card", "paypal", "apple_pay", "google_pay"]),
  country("IR", "Iran", "USD", ["paypal", "local_transfer"], [], IRAN_NOTE),
  country("IN", "India", "INR", ["card", "upi", "google_pay"]),
  country("JP", "Japan", "JPY", ["card", "paypal", "apple_pay", "google_pay"], ["visa", "mastercard", "amex"]),
  country("CN", "China", "CNY", ["unionpay", "alipay", "wechat"], [], CHINA_NOTE),
  country("HK", "Hong Kong", "HKD", ["card", "paypal", "apple_pay", "google_pay", "fps"], ["visa", "mastercard", "amex"]),
  country("SG", "Singapore", "SGD", ["card", "paypal", "apple_pay", "google_pay", "paynow"], ["visa", "mastercard", "amex"]),
  country("AU", "Australia", "AUD", ["card", "paypal", "apple_pay", "google_pay"], ["visa", "mastercard", "amex"]),
  country("BR", "Brazil", "BRL", ["card", "paypal", "pix"]),
  country("MX", "Mexico", "MXN", ["card", "paypal", "apple_pay", "google_pay", "spei"]),
  country("ZA", "South Africa", "ZAR", ["card", "paypal"]),
];

const ALIASES: Record<string, string> = {
  uk: "GB",
  "great britain": "GB",
  britain: "GB",
  england: "GB",
  usa: "US",
  "united states of america": "US",
  america: "US",
  uae: "AE",
  emirates: "AE",
  holland: "NL",
  persia: "IR",
  ایران: "IR",
  "islamic republic of iran": "IR",
  ksa: "SA",
};

export const SUGGESTION_NOTE: Record<SuggestionSource, string> = {
  ip: "Suggested from the connection. Change it if the billing country is different.",
  account: "Suggested from the country saved on your account. Change it if you are paying from somewhere else.",
  language: "Suggested from your language. Change it if the billing country is different.",
  default: "No country was detected. Choose the billing country. A connection is only a suggestion.",
};

export function countryByCode(code: string): Country | null {
  return COUNTRIES.find((item) => item.code === code) ?? null;
}

export function countryFromName(value: string | null | undefined): string | null {
  const key = String(value ?? "").trim().toLowerCase();
  if (!key) return null;
  if (ALIASES[key]) return ALIASES[key];
  return COUNTRIES.find((item) => item.name.toLowerCase() === key)?.code ?? null;
}

export function countryOptions(): { code: string; name: string }[] {
  return [...COUNTRIES]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ code, name }) => ({ code, name }));
}

export function merchantName(): string {
  return countryByCode(MERCHANT_COUNTRY)?.name ?? MERCHANT_COUNTRY;
}

export function isMethodId(id: string): id is MethodId {
  return Object.prototype.hasOwnProperty.call(METHODS, id);
}

export function methodKind(id: string): MethodKind | null {
  return isMethodId(id) ? METHODS[id].kind : null;
}

export function methodLabel(id: string): string {
  return isMethodId(id) ? METHODS[id].label : id;
}

export function cardBrandsFor(countryCode: string): CardBrand[] {
  return countryByCode(countryCode)?.cardBrands ?? [];
}

export function methodOffered(countryCode: string, method: string): boolean {
  const item = countryByCode(countryCode);
  return Boolean(item && isMethodId(method) && item.methods.includes(method));
}

export function displayMinor(usdCents: number, currency: string): number {
  const fx = FX[currency];
  if (!fx) throw new Error("Unknown currency");
  const factor = 10 ** fx.digits;
  return Math.round((usdCents / 100) * fx.perUsd * factor);
}

export function formatMinor(minor: number, currency: string): string {
  const digits = FX[currency]?.digits ?? 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}

export function quoteFor(countryCode: string, usdCents: number): CheckoutQuote | null {
  const item = countryByCode(countryCode);
  if (!item || !FX[item.currency] || !Number.isInteger(usdCents) || usdCents <= 0) return null;
  const displayAmount = displayMinor(usdCents, item.currency);
  return {
    billingCountry: item.code,
    countryName: item.name,
    countryNote: item.note,
    currency: item.currency,
    invoiceCents: usdCents,
    invoiceLabel: usd(usdCents),
    displayAmount,
    displayLabel: formatMinor(displayAmount, item.currency),
    rateNote: RATE_NOTE,
    methods: item.methods.map((id) => ({ id, ...METHODS[id] })),
  };
}
