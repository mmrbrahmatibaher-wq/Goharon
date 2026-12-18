import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import type { LotPayload, LotQuery } from "@/lib/maison/types";

/**
 * Every server function validates its input with a zod schema (QA SEC-10 /
 * M3). Malformed input is rejected with a generic message instead of a
 * TypeError 500 that leaks internals. Strings are length-capped (PERF-03).
 */
function parse<T>(schema: z.ZodType<T>) {
  return (input: unknown): T => {
    const result = schema.safeParse(input);
    if (!result.success) throw new Error("Invalid request.");
    return result.data;
  };
}

const id = z.string().min(1).max(120);
const short = (max = 200) => z.string().max(max);
const lotQuery = z
  .object({
    category: short(40), metal: short(40), karat: short(20), gem: short(40), brand: short(40),
    condition: short(20), cert: short(20), phase: short(20), tier: short(10), min: short(20), max: short(20),
    q: short(80), limit: z.number().int().min(1).max(60),
  })
  .partial()
  .strict();

const lotPayload = z
  .object({
    title: short(160), titleEn: short(160), category: short(40), subcategory: short(60), summary: short(400),
    description: short(8000), metal: short(40), karat: short(20), metalWeightG: short(20), gemstone: short(40),
    gemWeightCt: short(20), gemNature: short(40), treatment: short(40), laboratory: short(60), certificateNo: short(60),
    certStatus: short(20), brand: short(40), condition: short(20), ringSize: short(20), chainLength: short(20),
    era: short(60), provenance: short(1000), setPieces: short(200), highJewelry: z.boolean(), billboard: z.boolean(),
    billboardSlot: z.number().int().min(0).max(4).optional(),
    images: z.array(short(300)).min(1).max(8), video: short(300), model: short(300),
    modelKind: short(20).optional(), imageKind: short(30).optional(), imageCredit: short(200).optional(),
    imageLicense: short(120).optional(), imageSourceUrl: short(500).optional(), authenticity: short(30).optional(),
    verificationNote: short(600).optional(),
    startingPrice: short(20), minIncrement: short(20), reservePrice: short(20), estimateLow: short(20),
    estimateHigh: short(20), buyerPremium: short(10), startsAt: short(40), endsAt: short(40), publish: z.boolean(),
  })
  .strict() satisfies z.ZodType<LotPayload>;

const span = z.object({ id, amount: z.number().int().min(1).max(129600), unit: z.enum(["minutes", "hours", "days"]) });

export const requestResetCode = createServerFn({ method: "POST" })
  .validator(parse(z.string().trim().min(6).max(254)))
  .handler(async ({ data }) => {
    const { requestResetCode: send } = await import("./password-reset.server");
    return send(data);
  });

export const checkResetCode = createServerFn({ method: "POST" })
  .validator(
    parse(
      z.object({
        email: z.string().trim().min(6).max(254),
        code: z.string().trim().regex(/^\d{6}$/),
      }).strict(),
    ),
  )
  .handler(async ({ data }) => {
    const { checkResetCode: check } = await import("./password-reset.server");
    return check(data.email, data.code);
  });

export const resetPasswordWithCode = createServerFn({ method: "POST" })
  .validator(
    parse(
      z.object({
        email: z.string().trim().min(6).max(254),
        code: z.string().trim().regex(/^\d{6}$/),
        password: z.string().min(8).max(200),
      }).strict(),
    ),
  )
  .handler(async ({ data }) => {
    const { resetPasswordWithCode: reset } = await import("./password-reset.server");
    return reset(data.email, data.code, data.password);
  });

export const confirmEmail = createServerFn({ method: "POST" })
  .validator(parse(z.string().min(20).max(200)))
  .handler(async ({ data }) => {
    const { confirmEmailToken } = await import("./verify-mail.server");
    return confirmEmailToken(data);
  });

export const resendVerification = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { resendForUser } = await import("./verify-mail.server");
    return resendForUser(context.userId);
  });

export const warmHouse = createServerFn({ method: "POST" }).handler(async () => {
  const { warm } = await import("./queries.server");
  return warm();
});

export const noteVisit = createServerFn({ method: "POST" })
  .validator(parse(z.object({ category: z.string().max(40), visitor: z.string().min(8).max(80) }).strict()))
  .handler(async ({ data }) => {
    const { noteVisit: note } = await import("./desk.server");
    await note(data.category, data.visitor);
    return { ok: true as const };
  });

export const postSupport = createServerFn({ method: "POST" })
  .validator(parse(z.object({ clientKey: z.string().min(8).max(80), email: z.string().max(254), body: z.string().max(2000) }).strict()))
  .handler(async ({ data }) => {
    const { postSupport: post } = await import("./desk.server");
    return post(data);
  });

export const mySupport = createServerFn({ method: "GET" })
  .validator(parse(z.object({ clientKey: z.string().min(8).max(80) }).strict()))
  .handler(async ({ data }) => {
    const { mySupport: load } = await import("./desk.server");
    return load(data.clientKey);
  });

export const listSupport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listSupport: load } = await import("./desk.server");
    return load(context.userId);
  });

export const replySupport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, reply: z.string().max(2000) }).strict()))
  .handler(async ({ data, context }) => {
    const { replySupport: reply } = await import("./desk.server");
    return reply(context.userId, data.id, data.reply);
  });

export const houseArchive = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { houseArchive: load } = await import("./desk.server");
    return load(context.userId);
  });

export const houseBooks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { houseBooks: load } = await import("./books.server");
    return load(context.userId);
  });

export const setHouseBudget = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), dollars: z.string().max(20), note: z.string().max(200) }).strict()))
  .handler(async ({ data, context }) => {
    const { setHouseBudget: save } = await import("./books.server");
    return save(context.userId, data.month, data.dollars, data.note);
  });

export const getHome = createServerFn({ method: "GET" }).handler(async () => {
  const { reopenAwardOnce } = await import("./reopen-award.server");
  await reopenAwardOnce();
  const { getHomeData } = await import("./queries.server");
  return getHomeData();
});

export const listLots = createServerFn({ method: "GET" })
  .validator(parse(lotQuery.optional().default({})))
  .handler(async ({ data }) => {
    const { queryLots } = await import("./queries.server");
    return queryLots(data as LotQuery);
  });

export const getLot = createServerFn({ method: "GET" })
  .validator(parse(short(200)))
  .handler(async ({ data }) => {
    const { getLotBySlug } = await import("./queries.server");
    return getLotBySlug(data);
  });

/** Small polling payload: price, clock, phase, serverNow. */
export const getLotLive = createServerFn({ method: "GET" })
  .validator(parse(id))
  .handler(async ({ data }) => {
    const { getLotLive: load } = await import("./queries.server");
    return load(data);
  });

export const getLotBids = createServerFn({ method: "GET" })
  .validator(parse(z.object({ lotId: id, before: z.number().int().min(0).nullable() })))
  .handler(async ({ data }) => {
    const { getLotBids: load } = await import("./queries.server");
    return load(data.lotId, data.before);
  });

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { ensureProfile } = await import("./queries.server");
    return ensureProfile(context.userId);
  });

export const getLotMine = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { getMine } = await import("./queries.server");
    return getMine(context.userId, data);
  });

export const placeBid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parse(
      z.object({
        lotId: id,
        // Strings are parsed strictly by parseMoney ("1e3", "1130.005" rejected).
        amount: z.union([z.string().max(20), z.number()]),
        idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{8,80}$/).nullable().optional(),
      }),
    ),
  )
  .handler(async ({ data, context }) => {
    const { placeBid: bid } = await import("./queries.server");
    const started = Date.now();
    const res = await bid(context.userId, data.lotId, data.amount, data.idempotencyKey ?? null);
    // One structured line per bid decision (QA OPS-01): request id, lot, user,
    // outcome and the sequence number or the reason. No personal data beyond ids.
    console.info(
      JSON.stringify({
        level: "info",
        event: res.ok ? "bid.accepted" : "bid.rejected",
        requestId: crypto.randomUUID(),
        lotId: data.lotId,
        userId: context.userId,
        ...(res.ok ? { bidSeq: res.data.bidSeq, replayed: Boolean(res.data.replayed) } : { reason: res.error }),
        ms: Date.now() - started,
      }),
    );
    return res;
  });

export const toggleWatch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { toggleWatch: toggle } = await import("./queries.server");
    return toggle(context.userId, data);
  });

export const requestSettlement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { requestSettlement: settle } = await import("./queries.server");
    return settle(context.userId, data);
  });

export const getAccount = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getAccount: load } = await import("./queries.server");
    return load(context.userId);
  });

export const createLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(lotPayload))
  .handler(async ({ data, context }) => {
    const { createLot: create } = await import("./queries.server");
    return create(context.userId, data);
  });

export const updateLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, lot: lotPayload })))
  .handler(async ({ data, context }) => {
    const { updateLot: update } = await import("./queries.server");
    return update(context.userId, data.id, data.lot);
  });

export const closeLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, reason: short(300) })))
  .handler(async ({ data, context }) => {
    const { closeLot: close } = await import("./queries.server");
    return close(context.userId, data.id, data.reason);
  });

export const getAdminLot = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { getAdminLot: load } = await import("./queries.server");
    return load(context.userId, data);
  });

export const listAdminLots = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(z.enum(["active", "ended", "archived", "all"]).optional().default("all")))
  .handler(async ({ data, context }) => {
    const { listAdminLots: load } = await import("./queries.server");
    return load(context.userId, data);
  });

export const listPeople = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listPeople: load } = await import("./queries.server");
    return load(context.userId);
  });

export const saveContact = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parse(
      z
        .object({
          firstName: short(60),
          lastName: short(60),
          phone: short(30),
          occupation: short(100),
          monthlyIncome: short(20).optional(),
          country: short(80).optional(),
          address: short(300).optional(),
          cardLast4: short(24).optional(),
          countryCode: z.string().regex(/^[A-Za-z]{2}$/).optional(),
          postalCode: short(16).optional(),
          documentNumber: short(32).optional(),
          faceCaptureId: z.string().uuid().optional(),
          documentCaptureId: z.string().uuid().optional(),
          requireIdentity: z.boolean().optional(),
        })
        .strict(),
    ),
  )
  .handler(async ({ data, context }) => {
    const { saveContact: save } = await import("./queries.server");
    return save(context.userId, data);
  });

/** Extend an ended, UNSOLD lot that never received a bid (same id; nothing is deleted). */
export const extendLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(span))
  .handler(async ({ data, context }) => {
    const { extendLot: extend } = await import("./queries.server");
    return extend(context.userId, data.id, data.amount, data.unit);
  });

/** Relist a finished lot as a NEW lot (new id, slug, lot number); the old record is untouched. */
export const relistLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(span.extend({ startsAt: short(40).nullable() })))
  .handler(async ({ data, context }) => {
    const { relist } = await import("./queries.server");
    return relist(context.userId, data.id, data.amount, data.unit, data.startsAt);
  });

/** Soft archive / restore. A lot with bids is never hidden while it is still live. */
export const archiveLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, archived: z.boolean() })))
  .handler(async ({ data, context }) => {
    const { archive } = await import("./queries.server");
    return archive(context.userId, data.id, data.archived);
  });

/** Erase a lot that has no bids and no sale. Catalogue pieces stay gone. */
export const deleteLot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { deleteHouseLot } = await import("./queries.server");
    return deleteHouseLot(context.userId, data);
  });

export const decideApplication = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, decision: z.enum(["approved", "rejected"]) })))
  .handler(async ({ data, context }) => {
    const { decideApplication: decide } = await import("./review.server");
    return decide(context.userId, data.id, data.decision);
  });

export const getPerson = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { getPerson: load } = await import("./queries.server");
    return load(context.userId, data);
  });

export const setSuspension = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, suspended: z.boolean(), reason: short(300) })))
  .handler(async ({ data, context }) => {
    const { setSuspension: set } = await import("./queries.server");
    return set(context.userId, data.id, data.suspended, data.reason);
  });

export const setFulfillment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, status: z.enum(["awaiting_payment", "paid", "packing", "shipping", "delivered"]), reason: short(300) })))
  .handler(async ({ data, context }) => {
    const { setFulfillment: set } = await import("./queries.server");
    return set(context.userId, data.id, data.status, data.reason);
  });

export const setKyc = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, kyc: z.enum(["none", "pending", "verified", "rejected"]), reason: short(300) })))
  .handler(async ({ data, context }) => {
    const { setKyc: set } = await import("./queries.server");
    return set(context.userId, data.id, data.kyc, data.reason);
  });

export const listAudit = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listAudit: load } = await import("./queries.server");
    return load(context.userId);
  });

export const getHouseLook = createServerFn({ method: "GET" }).handler(async () => {
  const { getHouseLook: load } = await import("./queries.server");
  return load();
});

export const setHouseTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.enum(["classic", "christmas", "noir", "festal"])))
  .handler(async ({ data, context }) => {
    const { setHouseTheme: set } = await import("./queries.server");
    return set(context.userId, data);
  });

export const setBillboard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ id, on: z.boolean() })))
  .handler(async ({ data, context }) => {
    const { setBillboard: set } = await import("./queries.server");
    return set(context.userId, data.id, data.on);
  });

/** Admin-only: run the mail outbox worker once (the cron route does this on a schedule). */
export const runMailNow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { runMailNow: run } = await import("./queries.server");
    return run(context.userId);
  });

export const getMailStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { mailStatus } = await import("./queries.server");
    return mailStatus(context.userId);
  });

export const getDeskPulse = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { deskPulse } = await import("./queries.server");
    return deskPulse(context.userId);
  });

export const getPayable = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { getPayable: load } = await import("./queries.server");
    return load(context.userId, data);
  });

export const paySale = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { paySale: pay } = await import("./queries.server");
    return pay(context.userId, data);
  });

const countryCode = z.string().regex(/^[A-Z]{2}$/);
const instrument = z
  .object({
    number: z.string().max(24).optional(),
    expiry: z.string().max(7).optional(),
    cvc: z.string().max(4).optional(),
    name: z.string().max(80).optional(),
    email: z.string().max(120).optional(),
    walletCode: z.string().max(20).optional(),
    reference: z.string().max(40).optional(),
  })
  .strict();

export const adoptVisitorPlace = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parse(
      z
        .object({
          countryCode,
          continentCode: z.enum(["EU", "NA", "SA", "AS", "AF", "OC", "AN"]),
          city: z.string().max(80),
          countryName: z.string().max(80),
        })
        .strict(),
    ),
  )
  .handler(async ({ data, context }) => {
    const { adoptVisitorPlace: adopt } = await import("./payments/detect.server");
    return adopt(context.userId, data);
  });

export const openCheckout = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(id))
  .handler(async ({ data, context }) => {
    const { openCheckout: open } = await import("./payments/sandbox.server");
    return open(context.userId, data);
  });

export const saveDelivery = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parse(
      z
        .object({
          saleId: id,
          method: z.enum(["in_person", "remote"]),
          recipientName: z.string().min(2).max(80),
          phone: z.string().min(8).max(30),
          line1: z.string().max(120).optional(),
          line2: z.string().max(120).optional(),
          city: z.string().max(80).optional(),
          region: z.string().max(80).optional(),
          postalCode: z.string().max(16).optional(),
          country: z.string().max(8).optional(),
        })
        .strict(),
    ),
  )
  .handler(async ({ data, context }) => {
    const { saveDelivery: save } = await import("./payments/sandbox.server");
    return save(context.userId, data);
  });

export const quoteCheckout = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ saleId: id, billingCountry: countryCode }).strict()))
  .handler(async ({ data, context }) => {
    const { quoteCheckout: quote } = await import("./payments/sandbox.server");
    return quote(context.userId, data.saleId, data.billingCountry);
  });

export const submitSandboxPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parse(
      z
        .object({
          saleId: id,
          billingCountry: countryCode,
          shippingCountry: countryCode,
          method: z.string().min(2).max(40),
          choice: z.enum(["mastercard", "visa", "apple_pay", "amex", "paypal", "ideal", "google_pay"]).optional(),
          idempotencyKey: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
          instrument,
        })
        .strict(),
    ),
  )
  .handler(async ({ data, context }) => {
    const { submitSandboxPayment: submit } = await import("./payments/sandbox.server");
    return submit(context.userId, data);
  });

export const refreshSandboxPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ paymentId: id }).strict()))
  .handler(async ({ data, context }) => {
    const { refreshSandboxPayment: refresh } = await import("./payments/sandbox.server");
    return refresh(context.userId, data.paymentId);
  });

export const cancelSandboxPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ paymentId: id }).strict()))
  .handler(async ({ data, context }) => {
    const { cancelSandboxPayment: cancel } = await import("./payments/sandbox.server");
    return cancel(context.userId, data.paymentId);
  });

export const listSandboxPayments = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listSandboxPayments: list } = await import("./payments/sandbox.server");
    return list(context.userId);
  });

export const refundSandboxPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parse(z.object({ paymentId: id, reason: z.string().min(5).max(500) }).strict()))
  .handler(async ({ data, context }) => {
    const { refundSandboxPayment: refund } = await import("./payments/sandbox.server");
    return refund(context.userId, data.paymentId, data.reason);
  });
