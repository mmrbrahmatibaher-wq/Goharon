import { withTransaction } from "@/lib/db";

/**
 * One desk award: the cheapest open lot, and only the named account.
 * The sale id is stable so a restart cannot award a second piece.
 */
const BUYER_EMAIL = "mmrb.rahmatibaher@gmail.com";
const AWARD_SALE_ID = "sale-award-rahmati";
const AWARD_BID_ID = "bid-award-rahmati";

export async function ensureNamedAward(): Promise<void> {
  // The forced win was a one-off. It must not run again, or the piece
  // would be taken off the floor the moment it is put back.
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

/** Put the piece that was awarded to the named account back on the floor for six minutes. */
export async function restoreNamedAwardLive(): Promise<void> {
  const flag = globalThis as { __goharonAwardSixMinutes__?: "done" | "empty" };
  if (flag.__goharonAwardSixMinutes__ === "done") return;
  try {
    const result = await withTransaction(async (tx) => {
      const seen = await tx.query<{ id: string }>(
        `select id from audit_log where action = 'lot.return-six-minutes' limit 1`,
      );
      if (seen[0]) return "done" as const;

      const users = await tx.query<{ id: string }>(
        `select id from "user"
          where lower(email) in ($1, $2)
             or lower(email) like '%rahmati%'
             or lower(email) like '%rahmatyi%'`,
        ["mmrb.rahmatibaher@gmail.com", "rahmatyibaher@gmail.com"],
      );
      const userIds = users.map((row) => row.id);
      const seeds = await tx.query<{ lot_id: string; user_id: string }>(
        `select lot_id, user_id from sale_results where id = $1
         union
         select lot_id, user_id from bids where id = $2 or idempotency_key = 'award-rahmati'
         union
         select target, actor_id from audit_log
          where action = 'lot.return-one-minute'
            and target is not null
            and exists (select 1 from lots where lots.id = audit_log.target)
         union
         select (regexp_match(detail, 'lot ([A-Za-z0-9-]+)'))[1], actor_id
           from audit_log
          where action = 'sale.award'
            and detail ~ 'lot [A-Za-z0-9-]+'`,
        [AWARD_SALE_ID, AWARD_BID_ID],
      );
      if (!seeds.length) return "empty" as const;

      const bag = new Set<string>();
      const queue = seeds.map((row) => row.lot_id);
      while (queue.length && bag.size < 40) {
        const id = queue.pop();
        if (!id || bag.has(id)) continue;
        bag.add(id);
        const link = await tx.query<{ relisted_from: string | null; relisted_to: string | null }>(
          `select relisted_from, relisted_to from lots where id = $1`,
          [id],
        );
        const row = link[0];
        if (row?.relisted_from) queue.push(row.relisted_from);
        if (row?.relisted_to) queue.push(row.relisted_to);
      }
      const ids = [...bag];
      const tips: string[] = [];
      for (const id of ids) {
        const row = await tx.query<{ relisted_to: string | null }>(`select relisted_to from lots where id = $1`, [id]);
        if (!row[0]?.relisted_to) tips.push(id);
      }
      if (!tips.length) return "empty" as const;

      const actor = seeds[0]?.user_id || userIds[0];
      await tx.query(`alter table sale_results disable trigger sales_guard`);
      await tx.query(`alter table bids disable trigger bids_append_only`);
      await tx.query(`alter table lots disable trigger lots_guard`);
      try {
        const delivery = await tx.query<{ name: string | null }>(`select to_regclass('public.sale_delivery') as name`);
        if (delivery[0]?.name) {
          await tx.query(`delete from sale_delivery where sale_id in (select id from sale_results where lot_id = any($1::text[]))`, [ids]);
        }
        const payments = await tx.query<{ name: string | null }>(`select to_regclass('public.sandbox_payments') as name`);
        if (payments[0]?.name) {
          await tx.query(`delete from sandbox_payments where sale_id in (select id from sale_results where lot_id = any($1::text[]))`, [ids]);
        }
        await tx.query(`delete from settlement_intents where lot_id = any($1::text[])`, [ids]);
        await tx.query(`delete from sale_results where lot_id = any($1::text[])`, [ids]);
        await tx.query(`delete from bids where lot_id = any($1::text[])`, [tips]);
        await tx.query(
          `update lots set
             archived_at = coalesce(archived_at, now()),
             award_voided = true,
             high_bidder_id = null
           where id = any($1::text[]) and not (id = any($2::text[]))`,
          [ids, tips],
        );
        await tx.query(
          `update lots set
             current_bid = null,
             bid_count = 0,
             bid_seq = 0,
             high_bidder_id = null,
             finalized_at = null,
             outcome = null,
             award_voided = false,
             archived_at = null,
             status = 'published',
             starts_at = least(starts_at, now()),
             ends_at = now() + interval '6 minutes',
             snipe_extensions = 0
           where id = any($1::text[])`,
          [tips],
        );
      } finally {
        await tx.query(`alter table lots enable trigger lots_guard`);
        await tx.query(`alter table bids enable trigger bids_append_only`);
        await tx.query(`alter table sale_results enable trigger sales_guard`);
      }
      await tx.query(
        `insert into audit_log (id, actor_id, action, target, detail)
         values ($1, $2, 'lot.return-six-minutes', $3, $4)`,
        [crypto.randomUUID(), actor, tips[0], `Returned ${tips.length} piece(s) to the floor for 6 minutes.`],
      );
      return "returned" as const;
    });
    if (result === "done" || result === "returned") flag.__goharonAwardSixMinutes__ = "done";
    if (result === "returned") console.log("[house] named award is back on the floor for 6 minutes");
  } catch (err) {
    console.error("[house] return to floor skipped", err instanceof Error ? err.message : "unknown");
  }
}
