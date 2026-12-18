import { getSql, withTransaction, type Sql } from "@/lib/db";
import { usd } from "@/lib/maison/format";
import { enqueueLetter } from "@/lib/maison/mail/outbox.server";
import { paymentLetter } from "@/lib/maison/mail/templates";
import { canonicalOrigin } from "@/lib/maison/origin.server";
import { isAllowedMediaPath } from "@/lib/maison/media-paths";
import {
  MERCHANT_COUNTRY,
  MERCHANT_NOTE,
  SUGGESTION_NOTE,
  countryByCode,
  countryOptions,
  formatMinor,
  merchantName,
  methodLabel,
  quoteFor,
} from "@/lib/maison/payments/catalog";
import { payChoice, type PayChoiceId } from "@/lib/maison/payments/choices";
import { decidePayment, type InstrumentInput } from "@/lib/maison/payments/decide";
import { detectBuyerCountry, locateBuyer } from "@/lib/maison/payments/detect.server";
import { gatewayAccepts, gatewayForContinent } from "@/lib/maison/payments/geo";
import type { CheckoutDesk, DeliveryView, SandboxPaymentAdmin, SandboxPaymentView, SandboxResult, SandboxStatus } from "@/lib/maison/payments/view";
import type { Action, Payable } from "@/lib/maison/types";

type Row = Record<string, unknown>;

const STATUS_LABEL: Record<SandboxStatus, string> = {
  pending: "Waiting",
  success: "Confirmed",
  failed: "Declined",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

const BRAND_LABEL: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  cartes_bancaires: "Cartes Bancaires",
};

export type SandboxAttempt = {
  saleId: string;
  billingCountry: string;
  shippingCountry: string;
  method: string;
  /** Set only when the buyer picked one of the seven methods. */
  choice?: PayChoiceId;
  idempotencyKey: string;
  instrument: InstrumentInput;
};

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function text(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

function statusOf(value: unknown): SandboxStatus {
  const status = String(value);
  if (status === "pending" || status === "success" || status === "failed" || status === "cancelled" || status === "refunded") {
    return status;
  }
  return "failed";
}

function toView(row: Row): SandboxPaymentView {
  const brand = text(row.brand);
  const last4 = text(row.last4);
  const currency = text(row.currency) ?? "USD";
  const displayAmount = num(row.display_amount) ?? 0;
  const billing = text(row.billing_country) ?? "";
  return {
    id: String(row.id),
    saleId: String(row.sale_id),
    status: statusOf(row.status),
    statusLabel: STATUS_LABEL[statusOf(row.status)],
    method: text(row.method) ?? "",
    methodLabel: methodLabel(text(row.method) ?? ""),
    billingCountry: billing,
    billingCountryName: countryByCode(billing)?.name ?? billing,
    shippingCountry: text(row.shipping_country),
    currency,
    amountCents: num(row.amount_cents) ?? 0,
    invoiceLabel: usd(num(row.amount_cents) ?? 0),
    displayAmount,
    displayLabel: formatMinor(displayAmount, currency),
    instrumentLabel: brand && last4 ? `${BRAND_LABEL[brand] ?? brand} ending ${last4}` : null,
    payerLabel: text(row.payer_label),
    failureReason: text(row.failure_reason),
    createdAt: iso(row.created_at),
    decidedAt: row.decided_at ? iso(row.decided_at) : null,
  };
}

function toPayable(row: Row, serverNow: string): Payable {
  const image = text(row.image);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    lotNo: text(row.lot_no),
    amount: num(row.amount) ?? 0,
    image: image && isAllowedMediaPath(image) ? image : null,
    endedAt: iso(row.ended_at),
    payDueAt: row.pay_due_at ? iso(row.pay_due_at) : iso(row.ended_at),
    paidAt: row.paid_at ? iso(row.paid_at) : null,
    forfeited: Boolean(row.forfeited_at),
    mine: true,
    serverNow,
  };
}

async function clock(sql: Sql): Promise<string> {
  const rows = await sql.query<Row>(`select now() as n`);
  return iso(rows[0]?.n);
}

async function saleRow(sql: Sql, saleId: string, lock: boolean): Promise<Row | null> {
  const rows = await sql.query<Row>(
    `select id, lot_id, user_id, title, lot_no, amount, image, ended_at, pay_due_at, paid_at, forfeited_at, legacy_duplicate,
            (forfeited_at is null and legacy_duplicate = false and paid_at is null
              and (pay_due_at is null or pay_due_at > now())) as can_pay
       from sale_results where id = $1${lock ? " for update" : ""}`,
    [saleId],
  );
  return rows[0] ?? null;
}

async function paymentsFor(sql: Sql, userId: string, saleId: string): Promise<SandboxPaymentView[]> {
  const rows = await sql.query<Row>(
    `select * from sandbox_payments where sale_id = $1 and user_id = $2 order by created_at desc, id desc limit 20`,
    [saleId, userId],
  );
  return rows.map(toView);
}

async function resultFor(sql: Sql, userId: string, sale: Row, paymentId: string): Promise<SandboxResult | null> {
  const now = await clock(sql);
  const payments = await paymentsFor(sql, userId, String(sale.id));
  const payment = payments.find((item) => item.id === paymentId) ?? null;
  if (!payment) return null;
  return { payment, sale: toPayable(sale, now), payments };
}

async function markPaid(sql: Sql, userId: string, sale: Row): Promise<boolean> {
  const rows = await sql.query<Row>(
    `update sale_results set paid_at = now(), fulfillment = 'paid'
      where id = $1 and user_id = $2 and paid_at is null and forfeited_at is null and legacy_duplicate = false
        and (pay_due_at is null or pay_due_at > now())
      returning paid_at`,
    [String(sale.id), userId],
  );
  if (!rows[0]) return false;
  sale.paid_at = rows[0].paid_at;
  await sql.query(
    `insert into settlement_intents (lot_id, user_id, note) values ($1, $2, 'Sandbox test payment confirmed. No money was taken.')
     on conflict (lot_id) do update set note = excluded.note`,
    [String(sale.lot_id), userId],
  );
  await sql.query(
    `insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,'sale.pay',$3,$4)`,
    [crypto.randomUUID(), userId, String(sale.id), `Sandbox confirmed ${num(sale.amount) ?? 0}`],
  );
  return true;
}

function closedMessage(sale: Row): string {
  if (sale.legacy_duplicate) return "This sale record is under review by the house. Please contact the desk.";
  return "The 48-hour window has closed. The piece has been released.";
}

export async function openCheckout(userId: string, saleId: string): Promise<CheckoutDesk | null> {
  const { getPayable } = await import("@/lib/maison/queries.server");
  const sale = await getPayable(userId, saleId);
  if (!sale) return null;
  const sql = await getSql();
  const profile = await sql.query<Row>(
    `select first_name, last_name, phone, country from profiles where user_id = $1`,
    [userId],
  );
  const accountCountry = text(profile[0]?.country);
  const place = await locateBuyer(userId);
  const known = place.country && countryByCode(place.country) ? place.country : null;
  const suggestion = known ? { code: known, source: "ip" as const } : detectBuyerCountry(accountCountry);
  const delivery = await readDelivery(sql, userId, saleId);
  const methodCountry = delivery?.country ?? known ?? "US";
  const quote = quoteFor(methodCountry, sale.amount);
  if (!quote) return null;
  const first = text(profile[0]?.first_name);
  const last = text(profile[0]?.last_name);
  return {
    sale,
    merchantCountry: MERCHANT_COUNTRY,
    merchantName: merchantName(),
    merchantNote: MERCHANT_NOTE,
    suggestedCountry: suggestion.code,
    suggestionSource: suggestion.source,
    suggestionNote: SUGGESTION_NOTE[suggestion.source],
    detectedCountry: place.country,
    detectedCountryName: place.countryName ?? (known ? countryByCode(known)?.name ?? null : null),
    detectedCity: place.city,
    continent: place.continent,
    continentName: place.continentName,
    gateway: place.continent ? gatewayForContinent(place.continent) : null,
    accountCountry,
    prefillName: [first, last].filter(Boolean).join(" "),
    prefillPhone: text(profile[0]?.phone) ?? "",
    countries: countryOptions(),
    quote,
    delivery,
    payments: await paymentsFor(sql, userId, saleId),
  };
}

export type DeliveryInput = {
  saleId: string;
  method: "in_person" | "remote";
  recipientName: string;
  phone: string;
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
};

export async function saveDelivery(userId: string, input: DeliveryInput): Promise<Action<DeliveryView>> {
  const method = input.method === "in_person" ? "in_person" : "remote";
  const recipientName = input.recipientName.trim().replace(/\s+/g, " ");
  const phone = input.phone.trim();
  if (recipientName.length < 2) return { ok: false, error: "Enter the recipient's name." };
  if (phone.replace(/\D/g, "").length < 8) return { ok: false, error: "Enter a phone number." };

  let line1 = "";
  let line2: string | null = null;
  let city = "";
  let region: string | null = null;
  let postalCode = "";
  let country = "US";
  if (method === "remote") {
    country = String(input.country ?? "").toUpperCase();
    if (!countryByCode(country)) return { ok: false, error: "Choose a country for the delivery." };
    line1 = String(input.line1 ?? "").trim();
    line2 = input.line2?.trim() || null;
    city = String(input.city ?? "").trim();
    region = input.region?.trim() || null;
    postalCode = String(input.postalCode ?? "").trim();
    if (line1.length < 4) return { ok: false, error: "Enter the street address." };
    if (city.length < 2) return { ok: false, error: "Enter the city." };
    if (postalCode.length < 2) return { ok: false, error: "Enter the postal code." };
  } else {
    const detected = (await locateBuyer(userId)).country;
    country = detected && countryByCode(detected) ? detected : "US";
  }

  const { getPayable } = await import("@/lib/maison/queries.server");
  const sale = await getPayable(userId, input.saleId);
  if (!sale) return { ok: false, error: "This payment is not on your account." };
  if (sale.forfeited) return { ok: false, error: "The 48-hour window has closed. The piece has been released." };

  const detected = (await locateBuyer(userId)).country;
  const sql = await getSql();
  await ensureDeliveryTable(sql);
  await sql.query(
    `insert into sale_delivery (
       sale_id, user_id, recipient_name, phone, line1, line2, city, region, postal_code, country, detected_country, method, updated_at
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
     on conflict (sale_id) do update set
       recipient_name = excluded.recipient_name,
       phone = excluded.phone,
       line1 = excluded.line1,
       line2 = excluded.line2,
       city = excluded.city,
       region = excluded.region,
       postal_code = excluded.postal_code,
       country = excluded.country,
       detected_country = excluded.detected_country,
       method = excluded.method,
       updated_at = now()
     where sale_delivery.user_id = excluded.user_id`,
    [input.saleId, userId, recipientName, phone, line1, line2, city, region, postalCode, country, detected, method],
  );
  const saved = await readDelivery(sql, userId, input.saleId);
  if (!saved) return { ok: false, error: "The delivery details could not be saved." };
  return { ok: true, data: saved };
}

async function ensureDeliveryTable(sql: Sql): Promise<void> {
  await sql.query(
    `create table if not exists sale_delivery (
       sale_id text primary key references sale_results(id),
       user_id text not null references "user"(id),
       recipient_name text not null,
       phone text not null,
       line1 text not null,
       line2 text,
       city text not null,
       region text,
       postal_code text not null,
       country text not null,
       detected_country text,
       method text not null default 'remote',
       updated_at timestamptz not null default now()
     )`,
  );
  await sql.query(`alter table sale_delivery add column if not exists method text not null default 'remote'`);
}

async function readDelivery(sql: Sql, userId: string, saleId: string): Promise<DeliveryView | null> {
  await ensureDeliveryTable(sql);
  const rows = await sql.query<Row>(
    `select recipient_name, phone, line1, line2, city, region, postal_code, country, method
       from sale_delivery where sale_id = $1 and user_id = $2`,
    [saleId, userId],
  );
  const row = rows[0];
  if (!row) return null;
  const country = String(row.country);
  return {
    method: String(row.method) === "in_person" ? "in_person" : "remote",
    recipientName: String(row.recipient_name),
    phone: String(row.phone),
    line1: String(row.line1),
    line2: text(row.line2),
    city: String(row.city),
    region: text(row.region),
    postalCode: String(row.postal_code),
    country,
    countryName: countryByCode(country)?.name ?? country,
  };
}

export async function quoteCheckout(
  userId: string,
  saleId: string,
  billingCountry: string,
): Promise<Action<CheckoutDesk["quote"]>> {
  const { getPayable } = await import("@/lib/maison/queries.server");
  const sale = await getPayable(userId, saleId);
  if (!sale) return { ok: false, error: "This payment is not on your account." };
  const quote = quoteFor(billingCountry, sale.amount);
  if (!quote) return { ok: false, error: "That billing country is not on the test desk." };
  return { ok: true, data: quote };
}

export async function submitSandboxPayment(userId: string, input: SandboxAttempt): Promise<Action<SandboxResult>> {
  const shipping = countryByCode(input.shippingCountry) ? input.shippingCountry : input.billingCountry;
  const choice = input.choice ? payChoice(input.choice) : null;
  if (input.choice && !choice) return { ok: false, error: "That payment method is not offered." };
  if (choice && choice.method !== input.method) return { ok: false, error: "That payment method is not offered." };

  let gatewayId: ReturnType<typeof gatewayForContinent>["id"] | null = null;
  if (!choice) {
    const place = await locateBuyer(userId);
    const gateway = place.continent ? gatewayForContinent(place.continent) : null;
    if (gateway && !gatewayAccepts(gateway.id, input.method)) {
      return { ok: false, error: "This connection uses a different gateway." };
    }
    gatewayId = gateway?.id ?? null;
  }
  const decision = decidePayment({
    method: input.method,
    billingCountry: input.billingCountry,
    instrument: input.instrument,
    gateway: gatewayId,
    choice: choice?.id ?? null,
  });
  if (!decision.ok) return decision;

  const outside = await getSql();
  const profile = await outside.query<Row>(`select country from profiles where user_id = $1`, [userId]);
  const suggestion = detectBuyerCountry(text(profile[0]?.country));

  const result = await withTransaction(async (sql): Promise<Action<SandboxResult>> => {
    const sale = await saleRow(sql, input.saleId, true);
    if (!sale || String(sale.user_id) !== userId) return { ok: false, error: "This payment is not on your account." };

    const existingKey = await sql.query<Row>(`select * from sandbox_payments where idempotency_key = $1`, [input.idempotencyKey]);
    if (existingKey[0]) {
      if (String(existingKey[0].user_id) !== userId || String(existingKey[0].sale_id) !== input.saleId) {
        return { ok: false, error: "This confirmation was already used." };
      }
      const again = await resultFor(sql, userId, sale, String(existingKey[0].id));
      return again ? { ok: true, data: again } : { ok: false, error: "This confirmation was already used." };
    }

    if (sale.paid_at) {
      const previous = await sql.query<Row>(
        `select id from sandbox_payments where sale_id = $1 and user_id = $2 and status = 'success' order by created_at desc limit 1`,
        [input.saleId, userId],
      );
      if (!previous[0]) return { ok: false, error: "Payment is already recorded." };
      const again = await resultFor(sql, userId, sale, String(previous[0].id));
      return again ? { ok: true, data: again } : { ok: false, error: "Payment is already recorded." };
    }
    if (!sale.can_pay) return { ok: false, error: closedMessage(sale) };

    const waiting = await sql.query<Row>(
      `select id from sandbox_payments where sale_id = $1 and user_id = $2 and status = 'pending' limit 1`,
      [input.saleId, userId],
    );
    if (waiting[0]) {
      const again = await resultFor(sql, userId, sale, String(waiting[0].id));
      return again
        ? { ok: false, error: "A test payment is still waiting. Check it with the desk, or cancel it, before starting another." }
        : { ok: false, error: "A test payment is still waiting." };
    }

    const amount = num(sale.amount) ?? 0;
    const quote = quoteFor(input.billingCountry, amount);
    if (!quote) return { ok: false, error: "That billing country is not on the test desk." };
    const id = `pay-${crypto.randomUUID()}`;
    await sql.query(
      `insert into sandbox_payments (
         id, sale_id, user_id, status, method, billing_country, shipping_country,
         suggested_country, suggestion_source, merchant_country, currency,
         amount_cents, display_amount, idempotency_key, brand, last4, payer_label,
         failure_reason, resolve_at, resolve_to, decided_at
       ) values (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
         case when $4 = 'pending' then now() + interval '15 seconds' else null end,
         $19,
         case when $4 = 'pending' then null else now() end
       )`,
      [
        id,
        input.saleId,
        userId,
        decision.status,
        input.method,
        input.billingCountry,
        shipping,
        suggestion.code,
        suggestion.source,
        MERCHANT_COUNTRY,
        quote.currency,
        amount,
        quote.displayAmount,
        input.idempotencyKey,
        decision.brand,
        decision.last4,
        decision.payerLabel,
        decision.reason,
        decision.resolveTo,
      ],
    );

    if (decision.status === "success") {
      const paid = await markPaid(sql, userId, sale);
      if (!paid) {
        await sql.query(
          `update sandbox_payments set status = 'failed', failure_reason = $2, decided_at = now(), updated_at = now(), resolve_to = null where id = $1`,
          [id, "The sale could not be marked paid."],
        );
      }
    }

    const out = await resultFor(sql, userId, sale, id);
    if (!out) return { ok: false, error: "The test desk could not record this payment." };
    return { ok: true, data: out };
  });
  if (result.ok) await mailDecidedPayment(userId, result.data.payment.id, result.data.payment.status);
  return result;
}

async function mailDecidedPayment(userId: string, paymentId: string, status: string): Promise<void> {
  if (status !== "success" && status !== "failed") return;
  try {
    const queued = await withTransaction(async (sql) => {
      const rows = await sql.query<Row>(
        `select p.status, s.title, s.amount, u.email, u.name, pr.first_name
           from sandbox_payments p
           join sale_results s on s.id = p.sale_id
           join "user" u on u.id = p.user_id
           left join profiles pr on pr.user_id = p.user_id
          where p.id = $1 and p.user_id = $2`,
        [paymentId, userId],
      );
      const row = rows[0];
      if (!row) return false;
      const decided = String(row.status);
      if (decided !== "success" && decided !== "failed") return false;
      const to = text(row.email);
      if (!to) return false;
      let origin = "https://goharon.grok.me";
      try {
        origin = canonicalOrigin();
      } catch {
        origin = "https://goharon.grok.me";
      }
      const amount = num(row.amount) ?? 0;
      return enqueueLetter(sql, {
        dedupeKey: `pay-${paymentId}`,
        kind: "payment",
        userId,
        to,
        letter: paymentLetter({
          firstName: String(row.first_name ?? String(row.name ?? "").split(" ")[0] ?? ""),
          title: String(row.title ?? ""),
          amountText: usd(amount),
          succeeded: decided === "success",
          origin,
        }),
        link: `${origin}/account`,
      });
    });
    if (!queued) return;
    const { runMailWorker } = await import("@/lib/maison/mail/outbox.server");
    await runMailWorker({ limit: 5 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "payment_mail",
        message: err instanceof Error ? err.message : "payment mail failed",
      }),
    );
  }
}

export async function refreshSandboxPayment(userId: string, paymentId: string): Promise<Action<SandboxResult>> {
  const result = await withTransaction(async (sql): Promise<Action<SandboxResult>> => {
    const found = await sql.query<Row>(`select sale_id, user_id from sandbox_payments where id = $1`, [paymentId]);
    if (!found[0] || String(found[0].user_id) !== userId) {
      return { ok: false, error: "This test payment is not on your account." };
    }
    const sale = await saleRow(sql, String(found[0].sale_id), true);
    if (!sale) return { ok: false, error: "This payment is not on your account." };
    const locked = await sql.query<Row>(`select * from sandbox_payments where id = $1 for update`, [paymentId]);
    const row = locked[0];
    if (!row) return { ok: false, error: "This test payment is not on your account." };
    if (String(row.status) === "pending") {
      const due = await sql.query<Row>(
        `select resolve_at <= now() as ready, resolve_to from sandbox_payments where id = $1`,
        [paymentId],
      );
      const ready = Boolean(due[0]?.ready);
      const resolveTo = text(due[0]?.resolve_to);
      if (ready && (resolveTo === "success" || resolveTo === "failed")) {
        if (resolveTo === "success" && sale.can_pay) {
          await sql.query(
            `update sandbox_payments
                set status = 'success', decided_at = now(), updated_at = now(), resolve_at = null, resolve_to = null
              where id = $1`,
            [paymentId],
          );
          const paid = await markPaid(sql, userId, sale);
          if (!paid) {
            await sql.query(
              `update sandbox_payments set status = 'failed', failure_reason = $2, updated_at = now() where id = $1`,
              [paymentId, "The sale could not be marked paid."],
            );
          }
        } else if (resolveTo === "success") {
          await sql.query(
            `update sandbox_payments
                set status = 'failed', failure_reason = $2, decided_at = now(), updated_at = now(), resolve_at = null, resolve_to = null
              where id = $1`,
            [paymentId, sale.paid_at ? "A payment is already confirmed." : closedMessage(sale)],
          );
        } else {
          await sql.query(
            `update sandbox_payments
                set status = 'failed', failure_reason = $2, decided_at = now(), updated_at = now(), resolve_at = null, resolve_to = null
              where id = $1`,
            [paymentId, "The test desk declined this payment after review."],
          );
        }
      }
    }
    const fresh = await saleRow(sql, String(sale.id), false);
    const out = await resultFor(sql, userId, fresh ?? sale, paymentId);
    if (!out) return { ok: false, error: "This test payment is not on your account." };
    return { ok: true, data: out };
  });
  if (result.ok) await mailDecidedPayment(userId, result.data.payment.id, result.data.payment.status);
  return result;
}

export async function cancelSandboxPayment(userId: string, paymentId: string): Promise<Action<SandboxResult>> {
  return withTransaction(async (sql): Promise<Action<SandboxResult>> => {
    const found = await sql.query<Row>(`select sale_id, user_id from sandbox_payments where id = $1`, [paymentId]);
    if (!found[0] || String(found[0].user_id) !== userId) {
      return { ok: false, error: "This test payment is not on your account." };
    }
    const sale = await saleRow(sql, String(found[0].sale_id), true);
    if (!sale) return { ok: false, error: "This payment is not on your account." };
    const updated = await sql.query<Row>(
      `update sandbox_payments
          set status = 'cancelled', decided_at = now(), updated_at = now(), resolve_at = null, resolve_to = null
        where id = $1 and user_id = $2 and status = 'pending'
        returning id`,
      [paymentId, userId],
    );
    if (!updated[0]) return { ok: false, error: "Only a payment that is still waiting can be cancelled." };
    const out = await resultFor(sql, userId, sale, paymentId);
    if (!out) return { ok: false, error: "This test payment is not on your account." };
    return { ok: true, data: out };
  });
}

async function requireAdmin(userId: string): Promise<void> {
  const sql = await getSql();
  const rows = await sql.query<Row>(`select role, suspended from profiles where user_id = $1`, [userId]);
  if (rows[0]?.role !== "admin" || rows[0]?.suspended) throw new Error("Only a house administrator can do that.");
}

export async function listSandboxPayments(userId: string): Promise<SandboxPaymentAdmin[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select p.*, u.email, s.title, s.lot_no
       from sandbox_payments p
       join "user" u on u.id = p.user_id
       join sale_results s on s.id = p.sale_id
      order by p.created_at desc, p.id desc
      limit 100`,
  );
  return rows.map((row) => ({
    ...toView(row),
    email: text(row.email) ?? "",
    title: text(row.title) ?? "",
    lotNo: text(row.lot_no),
    merchantCountry: text(row.merchant_country) ?? "",
    suggestedCountry: text(row.suggested_country),
  }));
}

export async function refundSandboxPayment(
  userId: string,
  paymentId: string,
  reason: string,
): Promise<Action<{ payment: SandboxPaymentView }>> {
  await requireAdmin(userId);
  const why = reason.trim();
  if (why.length < 5) return { ok: false, error: "Give a reason of at least 5 characters. It is kept in the audit log." };
  return withTransaction(async (sql): Promise<Action<{ payment: SandboxPaymentView }>> => {
    const found = await sql.query<Row>(`select sale_id from sandbox_payments where id = $1`, [paymentId]);
    if (!found[0]) return { ok: false, error: "That test payment was not found." };
    const sale = await saleRow(sql, String(found[0].sale_id), true);
    if (!sale) return { ok: false, error: "That test payment was not found." };
    if (sale.forfeited_at) return { ok: false, error: "A released sale cannot be refunded here." };
    const updated = await sql.query<Row>(
      `update sandbox_payments
          set status = 'refunded', failure_reason = $2, decided_at = now(), updated_at = now(), resolve_at = null, resolve_to = null
        where id = $1 and status = 'success'
        returning *`,
      [paymentId, why.slice(0, 300)],
    );
    if (!updated[0]) return { ok: false, error: "Only a confirmed test payment can be refunded." };
    await sql.query(
      `update sale_results set paid_at = null, fulfillment = 'awaiting_payment'
        where id = $1 and forfeited_at is null`,
      [String(sale.id)],
    );
    sale.paid_at = null;
    await sql.query(
      `insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,'sale.refund',$3,$4)`,
      [crypto.randomUUID(), userId, paymentId, why.slice(0, 300)],
    );
    return { ok: true, data: { payment: toView(updated[0]) } };
  });
}
