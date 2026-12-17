import { describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { MERCHANT_COUNTRY, quoteFor } from "@/lib/maison/payments/catalog";
import { decidePayment } from "@/lib/maison/payments/decide";
import {
  cancelSandboxPayment,
  refreshSandboxPayment,
  refundSandboxPayment,
  submitSandboxPayment,
} from "@/lib/maison/payments/sandbox.server";
import { paySale } from "@/lib/maison/queries.server";

const card = {
  name: "A. Buyer",
  expiry: "12/30",
  cvc: "123",
};

async function makeUser(role: "member" | "admin" = "member") {
  const sql = await getSql();
  const id = crypto.randomUUID();
  const email = `${role}-${id.slice(0, 8)}@sandbox.test`;
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, 'Buyer', $2, true, now(), now())`,
    [id, email],
  );
  await sql.query(
    `insert into profiles (user_id, role, display_name, first_name, last_name, phone, occupation) values ($1, $2, 'Buyer', 'A', 'Buyer', '+1 555', 'Collector')`,
    [id, role],
  );
  return id;
}

async function makeSale(userId: string, hours = 48) {
  const sql = await getSql();
  const lotId = crypto.randomUUID();
  const saleId = `sale-${crypto.randomUUID()}`;
  await sql.query(
    `insert into lots (id, slug, lot_no, title, category, image, starting_price, min_increment, starts_at, ends_at, status)
     values ($1, $2, $3, 'Test ring', 'rings', '/media/sandbox-test.jpg', 100, 100, now() - interval '1 hour', now() + interval '1 hour', 'published')`,
    [lotId, `slug-${lotId.slice(0, 8)}`, `lot-${lotId.slice(0, 8)}`],
  );
  await sql.query(
    `insert into sale_results (id, lot_id, user_id, title, lot_no, amount, ended_at, pay_due_at, fulfillment)
     values ($1, $2, $3, 'Test ring', 'GH-1', 1250000, now(), now() + ($4::int * interval '1 hour'), 'awaiting_payment')`,
    [saleId, lotId, userId, hours],
  );
  return { saleId, lotId };
}

describe("sandbox country rules", () => {
  it("follows the billing country, not the house account", () => {
    const france = quoteFor("FR", 1_250_000);
    const america = quoteFor("US", 1_250_000);
    const iran = quoteFor("IR", 1_250_000);
    expect(MERCHANT_COUNTRY).toBe("GB");
    expect(france?.currency).toBe("EUR");
    expect(france?.displayLabel).toBe("€11,500.00");
    expect(france?.methods.map((item) => item.id)).toEqual(
      expect.arrayContaining(["card", "cartes_bancaires", "sepa"]),
    );
    expect(france?.methods.map((item) => item.id)).not.toContain("ideal");
    expect(america?.methods.map((item) => item.id)).toContain("ach");
    expect(america?.methods.map((item) => item.id)).not.toContain("cartes_bancaires");
    expect(iran?.methods.map((item) => item.id)).toEqual(["paypal", "local_transfer"]);
    expect(iran?.methods.map((item) => item.id)).not.toContain("card");
    expect(iran?.currency).toBe("USD");
    const paypal = decidePayment({
      method: "paypal",
      billingCountry: "IR",
      instrument: { email: "buyer@sandbox.goharon.test" },
    });
    expect(paypal).toMatchObject({ ok: true, status: "success" });
  });

  it("accepts only published test instruments and stores no number", () => {
    const visa = decidePayment({
      method: "card",
      billingCountry: "FR",
      instrument: { ...card, number: "4242 4242 4242 4242" },
    });
    expect(visa).toMatchObject({ ok: true, status: "success", last4: "4242", brand: "visa" });
    expect(JSON.stringify(visa)).not.toContain("4242424242424242");

    const real = decidePayment({
      method: "card",
      billingCountry: "US",
      instrument: { ...card, number: "4111111111111111" },
    });
    expect(real.ok).toBe(false);
    if (!real.ok) expect(real.error).not.toContain("4111");

    expect(
      decidePayment({
        method: "card",
        billingCountry: "PL",
        instrument: { ...card, number: "378282246310005", cvc: "1234" },
      }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "cartes_bancaires",
        billingCountry: "FR",
        instrument: { ...card, number: "4000000000000077" },
      }),
    ).toMatchObject({ ok: true, status: "success", brand: "cartes_bancaires" });
    expect(
      decidePayment({ method: "ideal", billingCountry: "US", instrument: { name: "A. Buyer", reference: "SANDBOX-OK" } }).ok,
    ).toBe(false);
    expect(
      decidePayment({ method: "paypal", billingCountry: "FR", instrument: { email: "person@example.com" } }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "card",
        billingCountry: "US",
        instrument: { ...card, number: "4000000000000119" },
      }),
    ).toMatchObject({ ok: true, status: "pending", resolveTo: "success" });
  });
});

describe("sandbox desk", () => {
  it("marks a sale paid only after the server confirms", async () => {
    const userId = await makeUser();
    const adminId = await makeUser("admin");
    const { saleId } = await makeSale(userId);

    const refused = await paySale(userId, saleId);
    expect(refused.ok).toBe(false);

    const unknown = await submitSandboxPayment(userId, {
      saleId,
      billingCountry: "FR",
      shippingCountry: "DE",
      method: "card",
      idempotencyKey: crypto.randomUUID(),
      instrument: { ...card, number: "4111111111111111" },
    });
    expect(unknown.ok).toBe(false);
    const sql = await getSql();
    const none = await sql.query(`select id from sandbox_payments where sale_id = $1`, [saleId]);
    expect(none).toHaveLength(0);

    const key = crypto.randomUUID();
    const paid = await submitSandboxPayment(userId, {
      saleId,
      billingCountry: "FR",
      shippingCountry: "DE",
      method: "card",
      idempotencyKey: key,
      instrument: { ...card, number: "4242424242424242" },
    });
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;
    expect(paid.data.payment.status).toBe("success");
    expect(paid.data.payment.instrumentLabel).toBe("Visa ending 4242");
    expect(paid.data.sale.paidAt).toBeTruthy();
    expect(JSON.stringify(paid.data)).not.toContain("4242424242424242");
    const stored = await sql.query<Record<string, unknown>>(`select * from sandbox_payments where sale_id = $1`, [saleId]);
    expect(JSON.stringify(stored)).not.toContain("4242424242424242");
    expect(stored[0]?.merchant_country).toBe("GB");
    expect(stored[0]?.billing_country).toBe("FR");
    expect(stored[0]?.currency).toBe("EUR");

    const replay = await submitSandboxPayment(userId, {
      saleId,
      billingCountry: "FR",
      shippingCountry: "FR",
      method: "card",
      idempotencyKey: key,
      instrument: { ...card, number: "4242424242424242" },
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) expect(replay.data.payment.id).toBe(paid.data.payment.id);

    const letters = await sql.query<Record<string, unknown>>(
      `select subject, body_text from house_letters where sale_id = $1`,
      [`pay-${paid.data.payment.id}`],
    );
    expect(letters).toHaveLength(1);
    expect(String(letters[0]?.body_text)).toContain("was successful");
    expect(String(letters[0]?.body_text)).toContain("Test ring");
    expect(String(letters[0]?.body_text)).toContain("$12,500");

    const declinedSale = await makeSale(userId);
    const declined = await submitSandboxPayment(userId, {
      saleId: declinedSale.saleId,
      billingCountry: "FR",
      shippingCountry: "FR",
      method: "card",
      idempotencyKey: crypto.randomUUID(),
      instrument: { ...card, number: "4000000000000002" },
    });
    expect(declined.ok).toBe(true);
    if (!declined.ok) return;
    expect(declined.data.payment.status).toBe("failed");
    const failedMail = await sql.query<Record<string, unknown>>(
      `select body_text from house_letters where sale_id = $1`,
      [`pay-${declined.data.payment.id}`],
    );
    expect(String(failedMail[0]?.body_text)).toContain("was not successful");

    const refund = await refundSandboxPayment(adminId, paid.data.payment.id, "Sandbox refund for the test desk");
    expect(refund.ok).toBe(true);
    const after = await sql.query<Record<string, unknown>>(`select paid_at from sale_results where id = $1`, [saleId]);
    expect(after[0]?.paid_at).toBeNull();
  });

  it("keeps a waiting payment unpaid until the desk answers, and cancel does not pay", async () => {
    const userId = await makeUser();
    const waitingSale = await makeSale(userId);
    const pending = await submitSandboxPayment(userId, {
      saleId: waitingSale.saleId,
      billingCountry: "NL",
      shippingCountry: "NL",
      method: "ideal",
      idempotencyKey: crypto.randomUUID(),
      instrument: { name: "A. Buyer", reference: "SANDBOX-WAIT" },
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok) return;
    expect(pending.data.payment.status).toBe("pending");
    expect(pending.data.sale.paidAt).toBeNull();

    const early = await refreshSandboxPayment(userId, pending.data.payment.id);
    expect(early.ok).toBe(true);
    if (!early.ok) return;
    expect(early.data.payment.status).toBe("pending");
    expect(early.data.sale.paidAt).toBeNull();

    const sql = await getSql();
    await sql.query(`update sandbox_payments set resolve_at = now() - interval '1 second' where id = $1`, [
      pending.data.payment.id,
    ]);
    const later = await refreshSandboxPayment(userId, pending.data.payment.id);
    expect(later.ok).toBe(true);
    if (!later.ok) return;
    expect(later.data.payment.status).toBe("success");
    expect(later.data.sale.paidAt).toBeTruthy();

    const other = await makeSale(userId);
    const hold = await submitSandboxPayment(userId, {
      saleId: other.saleId,
      billingCountry: "US",
      shippingCountry: "US",
      method: "card",
      idempotencyKey: crypto.randomUUID(),
      instrument: { ...card, number: "4000000000000119" },
    });
    expect(hold.ok).toBe(true);
    if (!hold.ok) return;
    const cancelled = await cancelSandboxPayment(userId, hold.data.payment.id);
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.data.payment.status).toBe("cancelled");
    expect(cancelled.data.sale.paidAt).toBeNull();
  });
});
