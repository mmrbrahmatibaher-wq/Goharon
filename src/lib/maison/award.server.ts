import { withTransaction } from "@/lib/db";

/**
 * One desk award: the cheapest open lot, and only the named account.
 * The sale id is stable so a restart cannot award a second piece.
 */
const BUYER_EMAIL = "mmrb.rahmatibaher@gmail.com";
const AWARD_SALE_ID = "sale-award-rahmati";
const AWARD_BID_ID = "bid-award-rahmati";

const g = globalThis as {
  __goharonNamedAward__?: "done" | "no-lot";
  __goharonAwardSeen__?: string;
};

export async function ensureNamedAward(): Promise<void> {
  if (g.__goharonNamedAward__) return;
  try {
    const result = await awardNamedBuyer();
    if (result === "awarded" || result === "already") g.__goharonNamedAward__ = "done";
    else if (result === "no-lot") g.__goharonNamedAward__ = "no-lot";
    if (g.__goharonAwardSeen__ !== result) {
      g.__goharonAwardSeen__ = result;
      console.log(`[house] named award: ${result}`);
    }
  } catch (err) {
    console.error("[house] named award skipped", err instanceof Error ? err.message : "unknown");
  }
}

/** Once: put the named win back to awaiting payment so the desk can be tried again. */
export async function reopenNamedAwardPayment(): Promise<void> {
  const flag = globalThis as { __goharonAwardReopen__?: "done" };
  if (flag.__goharonAwardReopen__ === "done") return;
  try {
    const result = await withTransaction(async (tx) => {
      const seen = await tx.query<{ id: string }>(
        `select id from audit_log where action = 'sale.reopen-test' and target = $1 limit 1`,
        [AWARD_SALE_ID],
      );
      if (seen[0]) return "done" as const;
      const sales = await tx.query<{ id: string; user_id: string }>(
        `select id, user_id from sale_results where id = $1`,
        [AWARD_SALE_ID],
      );
      const sale = sales[0];
      if (!sale) return "missing" as const;
      await tx.query(`delete from sandbox_payments where sale_id = $1`, [AWARD_SALE_ID]);
      await tx.query(
        `update sale_results
            set paid_at = null,
                forfeited_at = null,
                fulfillment = 'awaiting_payment',
                pay_due_at = now() + interval '48 hours'
          where id = $1`,
        [AWARD_SALE_ID],
      );
      await tx.query(
        `insert into audit_log (id, actor_id, action, target, detail)
         values ($1, $2, 'sale.reopen-test', $3, 'Returned to awaiting payment for another test. No money was taken.')`,
        [crypto.randomUUID(), sale.user_id, AWARD_SALE_ID],
      );
      return "reopened" as const;
    });
    if (result === "done" || result === "reopened") flag.__goharonAwardReopen__ = "done";
    if (result === "reopened") console.log("[house] named award reopened for a test payment");
  } catch (err) {
    console.error("[house] reopen skipped", err instanceof Error ? err.message : "unknown");
  }
}

/** Once more: give the named win another 48 hours to pay. A finished payment is left as it is. */
export async function extendNamedAwardDeadline(): Promise<void> {
  const flag = globalThis as { __goharonAwardExtend4__?: "done" };
  if (flag.__goharonAwardExtend4__ === "done") return;
  try {
    const result = await withTransaction(async (tx) => {
      const seen = await tx.query<{ id: string }>(
        `select id from audit_log where action = 'sale.extend-deadline' and target = $1 limit 1`,
        [AWARD_SALE_ID],
      );
      if (seen[0]) return "done" as const;
      const sales = await tx.query<{ id: string; user_id: string; lot_id: string; paid_at: string | null }>(
        `select id, user_id, lot_id, paid_at from sale_results where id = $1`,
        [AWARD_SALE_ID],
      );
      const sale = sales[0];
      if (!sale) return "missing" as const;
      await tx.query(`update sale_results set pay_due_at = now() + interval '48 hours' where id = $1`, [AWARD_SALE_ID]);
      if (!sale.paid_at) {
        await tx.query(`update lots set award_voided = false where id = $1`, [sale.lot_id]);
      }
      await tx.query(
        `insert into audit_log (id, actor_id, action, target, detail)
         values ($1, $2, 'sale.extend-deadline', $3, 'Payment window extended by 48 hours for the named award.')`,
        [crypto.randomUUID(), sale.user_id, AWARD_SALE_ID],
      );
      return sale.paid_at ? ("extended-paid" as const) : ("extended" as const);
    });
    if (result === "done" || result === "extended" || result === "extended-paid") flag.__goharonAwardExtend4__ = "done";
    if (result === "extended" || result === "extended-paid") {
      console.log(`[house] named award payment window: ${result}`);
    }
  } catch (err) {
    console.error("[house] deadline extend skipped", err instanceof Error ? err.message : "unknown");
  }
}

export async function awardNamedBuyer(): Promise<"awarded" | "already" | "missing-user" | "no-lot"> {
  return withTransaction(async (tx) => {
    const users = await tx.query<{ id: string }>(`select id from "user" where lower(email) = $1 limit 1`, [BUYER_EMAIL]);
    const userId = users[0]?.id;
    if (!userId) return "missing-user";

    const existing = await tx.query<{ id: string }>(`select id from sale_results where id = $1`, [AWARD_SALE_ID]);
    if (existing[0]) return "already";

    await tx.query(
      `insert into profiles (user_id, display_name, country)
       values ($1, 'Member', 'Iran')
       on conflict (user_id) do update
         set country = case
           when profiles.country is null or btrim(profiles.country) = '' then 'Iran'
           else profiles.country
         end`,
      [userId],
    );

    const lots = await tx.query<{
      id: string;
      title: string;
      image: string | null;
      lot_no: string | null;
      slug: string | null;
      starting_price: number;
    }>(
      `select id, title, image, lot_no, slug, starting_price
         from lots
        where status = 'published'
          and archived_at is null
          and finalized_at is null
          and starts_at <= now()
          and ends_at > now()
          and coalesce(bid_count, 0) = 0
          and not exists (select 1 from sale_results s where s.lot_id = lots.id)
          and not exists (select 1 from bids b where b.lot_id = lots.id)
        order by starting_price asc, id asc
        limit 1
        for update`,
    );
    const lot = lots[0];
    if (!lot) return "no-lot";

    await tx.query(`select set_config('goharon.lifecycle', 'place-bid', true)`);
    const updated = await tx.query<{ id: string; amount: number; seq: number }>(
      `update lots set
         current_bid = starting_price,
         bid_count = bid_count + 1,
         bid_seq = bid_seq + 1,
         high_bidder_id = $2,
         ends_at = now(),
         finalized_at = now(),
         outcome = 'sold'
       where id = $1
         and status = 'published'
         and archived_at is null
         and finalized_at is null
         and starts_at <= now()
         and ends_at > now()
         and coalesce(bid_count, 0) = 0
       returning id, starting_price as amount, bid_seq as seq`,
      [lot.id, userId],
    );
    const won = updated[0];
    if (!won) return "no-lot";

    await tx.query(
      `insert into bids (id, lot_id, user_id, amount, seq, idempotency_key)
       values ($1, $2, $3, $4, $5, 'award-rahmati')`,
      [AWARD_BID_ID, won.id, userId, won.amount, won.seq],
    );

    const image = String(lot.image ?? "");
    const safeImage = image.startsWith("/maison/") || image.startsWith("/media/") ? image : null;
    await tx.query(
      `insert into sale_results (
         id, lot_id, user_id, title, image, lot_no, slug, amount, ended_at, pay_due_at, fulfillment
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, now(), now() + interval '48 hours', 'awaiting_payment'
       )`,
      [AWARD_SALE_ID, won.id, userId, lot.title, safeImage, lot.lot_no, lot.slug, won.amount],
    );
    await tx.query(
      `insert into audit_log (id, actor_id, action, target, detail)
       values ($1, $2, 'sale.award', $3, $4)`,
      [crypto.randomUUID(), userId, AWARD_SALE_ID, `Lowest open lot ${won.id} awarded only to ${BUYER_EMAIL}`],
    );
    return "awarded";
  });
}

/** Put the named award back on the floor as a live sale for six minutes. */
export async function restoreNamedAwardLive(): Promise<void> {
  const flag = globalThis as { __goharonAwardSix3__?: "done" };
  if (flag.__goharonAwardSix3__ === "done") return;
  try {
    const { getSql } = await import("@/lib/db");
    const { finalizeLot, relistLot } = await import("./lifecycle.server");
    const sql = await getSql();
    const sales = await sql.query<{ lot_id: string }>(`select lot_id from sale_results where id = $1`, [AWARD_SALE_ID]);
    let id = sales[0]?.lot_id;
    if (!id) return;
    for (let step = 0; step < 8; step += 1) {
      const next = await sql.query<{ relisted_to: string | null }>(`select relisted_to from lots where id = $1`, [id]);
      if (!next[0]?.relisted_to) break;
      id = next[0].relisted_to;
    }
    const rows = await sql.query<{
      bid_count: number;
      finalized_at: string | null;
      ends_at: string;
      lot_no: string | null;
    }>(`select bid_count, finalized_at, ends_at, lot_no from lots where id = $1`, [id]);
    const lot = rows[0];
    if (!lot) return;
    const open = !lot.finalized_at && new Date(lot.ends_at).getTime() > Date.now();
    if (open && Number(lot.bid_count) === 0) {
      await withTransaction(async (tx) => {
        await tx.query(
          `update lots set ends_at = now() + interval '6 minutes', starts_at = least(starts_at, now())
            where id = $1 and bid_count = 0 and finalized_at is null`,
          [id],
        );
      });
      flag.__goharonAwardSix3__ = "done";
      console.log(`[house] named award clock set to 6 minutes (${lot.lot_no})`);
      return;
    }
    if (Number(lot.bid_count) === 0) {
      if (!lot.finalized_at) await finalizeLot(id);
      const opened = await withTransaction(async (tx) => {
        await tx.query(`select set_config('goharon.lifecycle', 'extend-unsold', true)`);
        return tx.query(
          `update lots set ends_at = now() + interval '6 minutes', starts_at = least(starts_at, now()),
                  finalized_at = null, outcome = null
            where id = $1 and outcome = 'unsold' and bid_count = 0 and current_bid is null and high_bidder_id is null
            returning id`,
          [id],
        );
      });
      if (opened[0]) {
        flag.__goharonAwardSix3__ = "done";
        console.log(`[house] named award back on the floor for 6 minutes (${lot.lot_no})`);
        return;
      }
    }
    const admins = await sql.query<{ user_id: string }>(`select user_id from profiles where role = 'admin' limit 1`);
    const actor = admins[0]?.user_id;
    if (!actor) return;
    if (!lot.finalized_at) await finalizeLot(id);
    const restored = await relistLot(actor, id, { hours: 6 / 60 });
    if (!restored.ok) {
      console.error(`[house] named award restore skipped: ${restored.error}`);
      return;
    }
    flag.__goharonAwardSix3__ = "done";
    console.log(`[house] named award back on the floor for 6 minutes as ${restored.data.lotNo}`);
  } catch (err) {
    console.error("[house] named award restore skipped", err instanceof Error ? err.message : "unknown");
  }
}
