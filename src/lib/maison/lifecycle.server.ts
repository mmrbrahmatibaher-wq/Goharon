/**
 * Auction lifecycle — every state change is ONE transaction with a row lock,
 * and the database triggers in migrations/0005 back it up (QA C3/C4, #5, #8).
 *
 *   live ──ends_at──▶ ended ──finalizeLot()──▶ finalized (sold | unsold)
 *   finalized(unsold, 0 bids) ──extendUnsold()──▶ live again (same id; nothing to lose)
 *   finalized(any) ──relistLot()──▶ NEW lot id (relisted_from), old lot untouched
 *   draft | finalized ──archiveLot()──▶ archived (soft; history kept)
 *
 * A sale result is written exactly once per lot (unique index) and is never
 * updated except for payment / forfeit timestamps.
 */
import { getSql, withTransaction, type Sql } from "@/lib/db";
import { canonicalOrigin } from "./origin.server";
import { enqueueLetter } from "./mail/outbox.server";
import { forfeitLetter, winnerLetter } from "./mail/templates";
import { usd } from "./format";

type Row = Record<string, unknown>;

export const PAY_WINDOW_HOURS = 48;
export const MAX_EXTEND_HOURS = 90 * 24;

const money = (cents: number): string => usd(cents);

async function audit(
  tx: Sql,
  actor: string,
  action: string,
  target: string,
  detail: string,
  before?: unknown,
  after?: unknown,
) {
  await tx.query(
    `insert into audit_log (id, actor_id, action, target, detail, before_state, after_state) values ($1,$2,$3,$4,$5,$6,$7)`,
    [
      crypto.randomUUID(),
      actor,
      action,
      target,
      detail,
      before === undefined ? null : JSON.stringify(before),
      after === undefined ? null : JSON.stringify(after),
    ],
  );
}

/** Finalize one lot if (and only if) it has ended and is not yet finalized. */
export async function finalizeLot(lotId: string): Promise<"sold" | "unsold" | null> {
  const outcome = await withTransaction(async (tx) => {
    const rows = await tx.query<Row>(
      `select l.id, l.title, l.image, l.lot_no, l.slug, l.brand, l.current_bid, l.bid_count, l.high_bidder_id, l.reserve_price,
              l.award_voided, l.ends_at, u.email, u.name, p.first_name
         from lots l left join "user" u on u.id = l.high_bidder_id left join profiles p on p.user_id = l.high_bidder_id
        where l.id = $1 and l.status = 'published' and l.finalized_at is null and l.ends_at <= now()
        for update of l skip locked`,
      [lotId],
    );
    const lot = rows[0];
    if (!lot) return null;
    const current = lot.current_bid == null ? null : Number(lot.current_bid);
    const reserve = lot.reserve_price == null ? null : Number(lot.reserve_price);
    const sold =
      Number(lot.bid_count) > 0 &&
      lot.high_bidder_id != null &&
      current != null &&
      !lot.award_voided &&
      (reserve == null || current >= reserve);
    let saleId: string | null = null;
    if (sold) {
      saleId = `sale-${crypto.randomUUID()}`;
      const inserted = await tx.query<{ id: string; pay_due_at: unknown }>(
        `insert into sale_results (id, lot_id, user_id, title, image, lot_no, slug, amount, ended_at, pay_due_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9, greatest($9::timestamptz, now()) + ($10::int * interval '1 hour'))
         on conflict do nothing
         returning id, pay_due_at`,
        [
          saleId,
          lot.id,
          lot.high_bidder_id,
          lot.title,
          String(lot.image ?? "").startsWith("data:") ? null : lot.image,
          lot.lot_no,
          lot.slug,
          current,
          lot.ends_at,
          PAY_WINDOW_HOURS,
        ],
      );
      if (!inserted[0]) throw new Error(`A sale is already recorded for lot ${String(lot.id)}`);
      if (lot.email) {
        const origin = canonicalOrigin();
        await enqueueLetter(tx, {
          // Unique winner-event key: one winner letter per lot, ever, written in
          // the same transaction as the unique sale result.
          dedupeKey: `win-${String(lot.id)}`,
          kind: "win",
          userId: String(lot.high_bidder_id),
          to: String(lot.email),
          letter: winnerLetter({
            firstName: String(lot.first_name ?? String(lot.name ?? "").split(" ")[0] ?? ""),
            email: String(lot.email),
            title: String(lot.title),
            lotNo: String(lot.lot_no ?? ""),
            amountText: money(current),
            saleId,
            origin,
            brand: lot.brand == null ? null : String(lot.brand),
          }),
          link: `${origin}/account`,
        });
      }
    }
    const outcome = sold ? "sold" : "unsold";
    await tx.query(`update lots set finalized_at = now(), outcome = $2 where id = $1`, [
      lot.id,
      outcome,
    ]);
    await audit(
      tx,
      "system",
      "lot.finalize",
      String(lot.id),
      sold ? `Sold for ${money(current ?? 0)} (${saleId})` : "Unsold",
    );
    return outcome;
  });
  if (outcome === "sold") {
    try {
      const { runMailWorker } = await import("./mail/outbox.server");
      await runMailWorker({ limit: 5 });
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "winner_mail.flush_failed",
          message: err instanceof Error ? err.message : "flush failed",
        }),
      );
    }
  }
  return outcome;
}

const throttle = globalThis as {
  __goharonFinalizeAt__?: number;
  __goharonFinalizing__?: Promise<number>;
};

/** Finalize every lot whose clock has run out. Safe under concurrency. */
export async function finalizeDue(opts: { force?: boolean; limit?: number } = {}): Promise<number> {
  const now = Date.now();
  if (
    !opts.force &&
    throttle.__goharonFinalizeAt__ &&
    now - throttle.__goharonFinalizeAt__ < 1000
  ) {
    return throttle.__goharonFinalizing__ ?? Promise.resolve(0);
  }
  throttle.__goharonFinalizeAt__ = now;
  const job = (async () => {
    const sql = await getSql();
    const due = await sql.query<{ id: string }>(
      `select id from lots where status = 'published' and finalized_at is null and ends_at <= now()
        order by ends_at asc limit $1`,
      [Math.min(opts.limit ?? 50, 200)],
    );
    let n = 0;
    for (const row of due) {
      try {
        if (await finalizeLot(row.id)) n += 1;
      } catch (err) {
        console.error("[finalize]", row.id, err instanceof Error ? err.message : err);
      }
    }
    await processForfeits(sql);
    try {
      const { runMailWorker } = await import("./mail/outbox.server");
      await runMailWorker({ limit: 8 });
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "mail.flush_failed",
          message: err instanceof Error ? err.message : "flush failed",
        }),
      );
    }
    return n;
  })();
  throttle.__goharonFinalizing__ = job;
  return job;
}

/** Winners who did not pay within 48 hours lose the piece. It leaves their cart,
 * and one letter (with the brand name and mark) is queued from the house. */
export async function processForfeits(_sql: Sql): Promise<void> {
  const queued = await withTransaction(async (tx) => {
    const due = await tx.query<{
      id: string;
      lot_id: string;
      user_id: string;
      title: string;
      lot_no: string | null;
      amount: unknown;
      brand: string | null;
      email: string | null;
      name: string | null;
      first_name: string | null;
    }>(
      `select r.id, r.lot_id, r.user_id, r.title, r.lot_no, r.amount, l.brand,
              u.email, u.name, p.first_name
         from sale_results r
         join lots l on l.id = r.lot_id
         left join "user" u on u.id = r.user_id
         left join profiles p on p.user_id = r.user_id
        where r.paid_at is null and r.forfeited_at is null
          and r.pay_due_at is not null and r.pay_due_at <= now()
          and r.legacy_duplicate = false
        for update of r`,
    );
    if (!due.length) return 0;
    let origin = "";
    try {
      origin = canonicalOrigin();
    } catch {
      origin = "";
    }
    let n = 0;
    for (const row of due) {
      const marked = await tx.query(
        `update sale_results set forfeited_at = now(), fulfillment = 'forfeited' where id = $1 and forfeited_at is null returning id`,
        [row.id],
      );
      if (!marked[0]) continue;
      await tx.query(`update lots set award_voided = true where id = $1`, [row.lot_id]);
      if (!row.email || !origin) continue;
      const amount = Number(row.amount);
      const queuedLetter = await enqueueLetter(tx, {
        dedupeKey: `forfeit-${row.lot_id}`,
        kind: "forfeit",
        userId: String(row.user_id),
        to: String(row.email),
        letter: forfeitLetter({
          firstName: String(row.first_name ?? String(row.name ?? "").split(" ")[0] ?? ""),
          title: String(row.title ?? ""),
          lotNo: String(row.lot_no ?? ""),
          amountText: money(Number.isFinite(amount) ? amount : 0),
          origin,
          brand: row.brand,
        }),
        link: `${origin}/account`,
      });
      if (queuedLetter) n += 1;
    }
    return n;
  });
  if (!queued) return;
  try {
    const { runMailWorker } = await import("./mail/outbox.server");
    await runMailWorker({ limit: 10 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "forfeit_mail.flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
}

export type LifecycleResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function spanHours(amount: number, unit: string): number | null {
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 1) return null;
  const hours = unit === "days" ? amount * 24 : unit === "hours" ? amount : unit === "minutes" ? amount / 60 : NaN;
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_EXTEND_HOURS) return null;
  return hours;
}

export async function extendUnsold(
  actor: string,
  lotId: string,
  hours: number,
): Promise<LifecycleResult<{ endsAt: string }>> {
  await finalizeLot(lotId).catch(() => null);
  return withTransaction(async (tx) => {
    const rows = await tx.query<Row>(
      `select l.*, (select count(*) from bids b where b.lot_id = l.id)::int as real_bids,
              (select count(*) from sale_results s where s.lot_id = l.id)::int as sales
         from lots l where l.id = $1 for update`,
      [lotId],
    );
    const lot = rows[0];
    if (!lot) return { ok: false, error: "Lot not found." };
    if (lot.archived_at) return { ok: false, error: "This lot is archived." };
    if (lot.relisted_to) return { ok: false, error: "This lot was already relisted as a new lot." };
    if (lot.outcome !== "unsold" || !lot.finalized_at) {
      return { ok: false, error: "Only an ended, unsold lot can be extended." };
    }
    if (Number(lot.bid_count) > 0 || Number(lot.real_bids) > 0 || Number(lot.sales) > 0) {
      return {
        ok: false,
        error: "This lot received bids, so it cannot be extended. Relist it as a new lot instead.",
      };
    }
    await tx.query(`select set_config('goharon.lifecycle', 'extend-unsold', true)`);
    const minutes = Math.max(1, Math.round(hours * 60));
    const updated = await tx.query<{ ends_at: unknown }>(
      `update lots set ends_at = now() + ($2::int * interval '1 minute'), finalized_at = null, outcome = null,
              extend_count = extend_count + 1, snipe_extensions = 0
        where id = $1 returning ends_at`,
      [lotId, minutes],
    );
    const endsAt = new Date(
      String(
        updated[0]?.ends_at instanceof Date
          ? (updated[0].ends_at as Date).toISOString()
          : updated[0]?.ends_at,
      ),
    ).toISOString();
    await audit(
      tx,
      actor,
      "lot.extend",
      lotId,
      `${minutes} minutes`,
      { endsAt: lot.ends_at, outcome: lot.outcome },
      { endsAt },
    );
    return { ok: true, data: { endsAt } };
  });
}

function randomLotNo(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900000;
  return `GH-R${String(100000 + n)}`;
}

export async function relistLot(
  actor: string,
  lotId: string,
  opts: { hours: number; startsAt?: string | null },
): Promise<LifecycleResult<{ id: string; slug: string; lotNo: string }>> {
  await finalizeLot(lotId).catch(() => null);
  return withTransaction(async (tx) => {
    const rows = await tx.query<Row>(`select * from lots where id = $1 for update`, [lotId]);
    const old = rows[0];
    if (!old) return { ok: false, error: "Lot not found." };
    if (!old.finalized_at) return { ok: false, error: "Only a finished sale can be relisted." };
    if (old.relisted_to) return { ok: false, error: "This lot was already relisted." };
    if (old.archived_at)
      return { ok: false, error: "Restore the lot from the archive before relisting." };
    const start = opts.startsAt ? new Date(opts.startsAt) : new Date();
    if (Number.isNaN(start.getTime())) return { ok: false, error: "The start time is not valid." };
    if (start.getTime() < Date.now() - 60_000)
      return { ok: false, error: "The new start time is in the past." };
    const end = new Date(start.getTime() + opts.hours * 3600_000);
    const id = crypto.randomUUID();
    const base = String(old.slug)
      .replace(/-r[0-9a-f]{6}$/, "")
      .slice(0, 60);
    const slug = `${base}-r${id.slice(0, 6)}`;
    let lotNo = randomLotNo();
    for (let i = 0; i < 5; i += 1) {
      const clash = await tx.query(`select 1 from lots where lot_no = $1`, [lotNo]);
      if (!clash[0]) break;
      lotNo = randomLotNo();
    }
    await tx.query(
      `insert into lots (
         id, slug, lot_no, title, title_en, category, subcategory, summary, description,
         metal, karat, metal_weight_g, gemstone, gem_weight_ct, gem_nature, treatment, laboratory, certificate_no,
         cert_status, brand, condition, ring_size, chain_length, era, provenance, set_pieces, high_jewelry,
         image, gallery, video, model, billboard, starting_price, min_increment, reserve_price, estimate_low, estimate_high,
         buyer_premium_bps, starts_at, ends_at, status, created_by, relisted_from,
         authenticity_status, image_kind, image_credit, image_license, image_source_url, model_kind,
         verified_by, verified_at, verification_note)
       select $2, $3, $4, title, title_en, category, subcategory, summary, description,
         metal, karat, metal_weight_g, gemstone, gem_weight_ct, gem_nature, treatment, laboratory, certificate_no,
         cert_status, brand, condition, ring_size, chain_length, era, provenance, set_pieces, high_jewelry,
         image, gallery, video, model, false, starting_price, min_increment, reserve_price, estimate_low, estimate_high,
         buyer_premium_bps, $5, $6, 'published', $7, id,
         authenticity_status, image_kind, image_credit, image_license, image_source_url, model_kind,
         verified_by, verified_at, verification_note
       from lots where id = $1`,
      [lotId, id, slug, lotNo, start.toISOString(), end.toISOString(), actor],
    );
    await tx.query(`update lots set relisted_to = $2, billboard = false where id = $1`, [
      lotId,
      id,
    ]);
    await audit(
      tx,
      actor,
      "lot.relist",
      lotId,
      `Relisted as ${lotNo} (${id})`,
      { id: lotId, outcome: old.outcome },
      { id, slug, lotNo, startsAt: start.toISOString(), endsAt: end.toISOString() },
    );
    return { ok: true, data: { id, slug, lotNo } };
  });
}

export async function archiveLot(
  actor: string,
  lotId: string,
  archive: boolean,
): Promise<LifecycleResult<{ archived: boolean }>> {
  await finalizeLot(lotId).catch(() => null);
  return withTransaction(async (tx) => {
    const rows = await tx.query<Row>(
      `select id, status, finalized_at, archived_at, starts_at, ends_at, bid_count from lots where id = $1 for update`,
      [lotId],
    );
    const lot = rows[0];
    if (!lot) return { ok: false, error: "Lot not found." };
    if (archive) {
      const endsAt = new Date(
        String(lot.ends_at instanceof Date ? (lot.ends_at as Date).toISOString() : lot.ends_at),
      ).getTime();
      const running = lot.status === "published" && !lot.finalized_at && endsAt > Date.now();
      if (running && Number(lot.bid_count) > 0)
        return {
          ok: false,
          error:
            "This auction is running with bids. Close it first; archiving never hides a live sale.",
        };
      await tx.query(
        `update lots set archived_at = now(), billboard = false where id = $1 and archived_at is null`,
        [lotId],
      );
      // A published lot that never started or has no bids and is archived before
      // its end simply leaves the floor; its row (and any history) is kept.
    } else {
      await tx.query(`update lots set archived_at = null where id = $1`, [lotId]);
    }
    await audit(
      tx,
      actor,
      archive ? "lot.archive" : "lot.unarchive",
      lotId,
      archive ? "Archived (soft)" : "Restored from archive",
      { archivedAt: lot.archived_at },
      { archived: archive },
    );
    return { ok: true, data: { archived: archive } };
  });
}
