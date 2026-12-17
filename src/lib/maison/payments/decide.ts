import { cardBrandsFor, methodKind, methodOffered, type CardBrand } from "@/lib/maison/payments/catalog";
import { payChoice, type PayChoiceId } from "@/lib/maison/payments/choices";
import { gatewayAccepts, type GatewayId } from "@/lib/maison/payments/geo";

export type InstrumentInput = {
  number?: string;
  expiry?: string;
  cvc?: string;
  name?: string;
  email?: string;
  walletCode?: string;
  reference?: string;
};

export type PaymentDecision =
  | { ok: false; error: string }
  | {
      ok: true;
      status: "success" | "failed" | "pending";
      reason: string | null;
      brand: string | null;
      last4: string | null;
      payerLabel: string | null;
      resolveTo: "success" | "failed" | null;
    };

type CardRule = {
  brand: string;
  outcome: "success" | "failed" | "pending";
  resolveTo: "success" | "failed" | null;
  reason: string | null;
  methods: Array<"card" | "cartes_bancaires">;
  /** Country must offer this brand. Ignored for Cartes Bancaires. */
  needsBrand: "visa" | "mastercard" | "amex" | "discover" | null;
};

const CARDS: Record<string, CardRule> = {
  "4242424242424242": { brand: "visa", outcome: "success", resolveTo: null, reason: null, methods: ["card"], needsBrand: "visa" },
  "5555555555554444": { brand: "mastercard", outcome: "success", resolveTo: null, reason: null, methods: ["card"], needsBrand: "mastercard" },
  "378282246310005": { brand: "amex", outcome: "success", resolveTo: null, reason: null, methods: ["card"], needsBrand: "amex" },
  "6011111111111117": { brand: "discover", outcome: "success", resolveTo: null, reason: null, methods: ["card"], needsBrand: "discover" },
  "4000000000000077": {
    brand: "cartes_bancaires",
    outcome: "success",
    resolveTo: null,
    reason: null,
    methods: ["cartes_bancaires"],
    needsBrand: null,
  },
  "4000000000000002": {
    brand: "visa",
    outcome: "failed",
    resolveTo: null,
    reason: "The test desk declined this card.",
    methods: ["card", "cartes_bancaires"],
    needsBrand: "visa",
  },
  "4000000000009995": {
    brand: "visa",
    outcome: "failed",
    resolveTo: null,
    reason: "The test desk reported insufficient funds.",
    methods: ["card"],
    needsBrand: "visa",
  },
  "4000000000000119": {
    brand: "visa",
    outcome: "pending",
    resolveTo: "success",
    reason: null,
    methods: ["card"],
    needsBrand: "visa",
  },
  "4000000000000341": {
    brand: "visa",
    outcome: "pending",
    resolveTo: "failed",
    reason: null,
    methods: ["card"],
    needsBrand: "visa",
  },
};

const PAYPAL: Record<string, { status: "success" | "failed" | "pending"; resolveTo: "success" | "failed" | null; reason: string | null }> = {
  "buyer@sandbox.goharon.test": { status: "success", resolveTo: null, reason: null },
  "fail@sandbox.goharon.test": { status: "failed", resolveTo: null, reason: "The sandbox PayPal account was declined." },
  "pending@sandbox.goharon.test": { status: "pending", resolveTo: "success", reason: null },
};

const WALLET: Record<string, { status: "success" | "failed" | "pending"; resolveTo: "success" | "failed" | null; reason: string | null }> = {
  "TEST-OK": { status: "success", resolveTo: null, reason: null },
  "TEST-FAIL": { status: "failed", resolveTo: null, reason: "The sandbox wallet was declined." },
  "TEST-WAIT": { status: "pending", resolveTo: "success", reason: null },
};

const REFERENCE: Record<string, { status: "success" | "failed" | "pending"; resolveTo: "success" | "failed" | null; reason: string | null }> = {
  "SANDBOX-OK": { status: "success", resolveTo: null, reason: null },
  "SANDBOX-FAIL": { status: "failed", resolveTo: null, reason: "The sandbox reference was declined." },
  "SANDBOX-WAIT": { status: "pending", resolveTo: "success", reason: null },
};

const REFUSED = "Only published test numbers are accepted. Real card numbers are refused and nothing is stored.";

function cleanName(raw: string | undefined): string | null {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) return null;
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(name)) return null;
  return name;
}

function parseExpiry(raw: string | undefined): { ok: true; expired: boolean } | { ok: false } {
  const match = String(raw ?? "").trim().match(/^(0[1-9]|1[0-2])\s*\/\s*(\d{2}|\d{4})$/);
  if (!match) return { ok: false };
  const month = Number(match[1]);
  let year = Number(match[2]);
  if (year < 100) year += 2000;
  const end = Date.UTC(year, month, 1);
  return { ok: true, expired: end <= Date.now() };
}

export function decidePayment(input: {
  method: string;
  billingCountry: string;
  instrument: InstrumentInput;
  /** Set only by the server, from the connection's continent. Never from the browser. */
  gateway?: GatewayId | null;
  /** Buyer-picked method from the fixed list. When set, the country matrix is not used. */
  choice?: PayChoiceId | null;
}): PaymentDecision {
  const choice = input.choice ? payChoice(input.choice) : null;
  if (input.choice && !choice) return { ok: false, error: "That payment method is not offered." };
  if (choice) {
    if (choice.method !== input.method) return { ok: false, error: "That payment method is not offered." };
  } else if (input.gateway) {
    if (!gatewayAccepts(input.gateway, input.method)) {
      return { ok: false, error: "This connection uses a different gateway." };
    }
  } else if (!methodOffered(input.billingCountry, input.method)) {
    return { ok: false, error: "That method is not offered for the billing country." };
  }
  const kind = methodKind(input.method);
  if (kind === "card") return decideCard(input.method, input.billingCountry, input.instrument, input.gateway, choice?.id ?? null);
  if (kind === "paypal") return decidePaypal(input.instrument);
  if (kind === "wallet") return decideWallet(input.instrument);
  if (kind === "reference") return decideReference(input.instrument);
  return { ok: false, error: "That method is not offered for the billing country." };
}

function brandsFor(billingCountry: string, gateway?: GatewayId | null, choice?: PayChoiceId | null): CardBrand[] {
  if (choice === "visa" || choice === "mastercard" || choice === "amex") return [choice];
  if (gateway === "visa") return ["visa"];
  if (gateway === "amex") return ["amex"];
  return cardBrandsFor(billingCountry);
}

function decideCard(
  method: string,
  billingCountry: string,
  instrument: InstrumentInput,
  gateway?: GatewayId | null,
  choice?: PayChoiceId | null,
): PaymentDecision {
  const digits = String(instrument.number ?? "").replace(/\D/g, "");
  const rule = CARDS[digits];
  if (!rule || !rule.methods.includes(method as "card" | "cartes_bancaires")) {
    if (rule && method === "card" && rule.methods.includes("cartes_bancaires")) {
      return { ok: false, error: "That test number belongs to Cartes Bancaires. Nothing was stored." };
    }
    return { ok: false, error: REFUSED };
  }
  if (method === "card" && rule.needsBrand && !brandsFor(billingCountry, gateway, choice).includes(rule.needsBrand)) {
    if (choice === "mastercard" || choice === "visa" || choice === "amex") {
      const label = choice === "mastercard" ? "Mastercard" : choice === "amex" ? "American Express" : "Visa";
      return { ok: false, error: `This page accepts the published ${label} test number only. Nothing was stored.` };
    }
    if (gateway === "amex") {
      return { ok: false, error: "This gateway accepts the published American Express test number only. Nothing was stored." };
    }
    if (gateway === "visa") {
      return { ok: false, error: "This gateway accepts the published Visa test numbers only. Nothing was stored." };
    }
    const name =
      rule.needsBrand === "amex" ? "American Express" : rule.needsBrand === "discover" ? "Discover" : "That card";
    return { ok: false, error: `${name} is not offered for this billing country. Nothing was stored.` };
  }
  const name = cleanName(instrument.name);
  if (!name) return { ok: false, error: "Enter the name as it should appear on the test receipt." };
  const expiry = parseExpiry(instrument.expiry);
  if (!expiry.ok) return { ok: false, error: "Enter an expiry as MM/YY. Nothing was stored." };
  const cvc = String(instrument.cvc ?? "").trim();
  const cvcLength = rule.brand === "amex" ? 4 : 3;
  if (!new RegExp(`^\\d{${cvcLength}}$`).test(cvc)) {
    return { ok: false, error: `Enter the ${cvcLength}-digit test code. Nothing was stored.` };
  }
  const last4 = digits.slice(-4);
  if (expiry.expired) {
    return { ok: true, status: "failed", reason: "The test expiry date is in the past.", brand: rule.brand, last4, payerLabel: name, resolveTo: null };
  }
  if (/^0+$/.test(cvc)) {
    return { ok: true, status: "failed", reason: "The test security code was refused.", brand: rule.brand, last4, payerLabel: name, resolveTo: null };
  }
  return {
    ok: true,
    status: rule.outcome,
    reason: rule.outcome === "pending" ? null : rule.reason,
    brand: rule.brand,
    last4,
    payerLabel: name,
    resolveTo: rule.outcome === "pending" ? rule.resolveTo : null,
  };
}

function decidePaypal(instrument: InstrumentInput): PaymentDecision {
  const email = String(instrument.email ?? "").trim().toLowerCase();
  const rule = PAYPAL[email];
  if (!rule) {
    return { ok: false, error: "Use one of the published sandbox PayPal addresses. Other addresses are refused and not stored." };
  }
  return {
    ok: true,
    status: rule.status,
    reason: rule.reason,
    brand: null,
    last4: null,
    payerLabel: email,
    resolveTo: rule.status === "pending" ? rule.resolveTo : null,
  };
}

function decideWallet(instrument: InstrumentInput): PaymentDecision {
  const code = String(instrument.walletCode ?? "").trim().toUpperCase();
  const rule = WALLET[code];
  if (!rule) return { ok: false, error: "Use TEST-OK, TEST-FAIL, or TEST-WAIT. Nothing was stored." };
  return {
    ok: true,
    status: rule.status,
    reason: rule.reason,
    brand: null,
    last4: null,
    payerLabel: "Sandbox wallet",
    resolveTo: rule.status === "pending" ? rule.resolveTo : null,
  };
}

function decideReference(instrument: InstrumentInput): PaymentDecision {
  const name = cleanName(instrument.name);
  if (!name) return { ok: false, error: "Enter the name for the test receipt." };
  const code = String(instrument.reference ?? "").trim().toUpperCase();
  const rule = REFERENCE[code];
  if (!rule) return { ok: false, error: "Use SANDBOX-OK, SANDBOX-FAIL, or SANDBOX-WAIT. Account numbers are refused and not stored." };
  return {
    ok: true,
    status: rule.status,
    reason: rule.reason,
    brand: null,
    last4: null,
    payerLabel: name,
    resolveTo: rule.status === "pending" ? rule.resolveTo : null,
  };
}
