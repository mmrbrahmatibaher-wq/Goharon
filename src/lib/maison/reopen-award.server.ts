import { getSql } from "@/lib/db";

const SALE_ID = "sale-award-rahmati";

/**
 * Puts the named win back to awaiting payment, once.
 * The audit row stops a later visit from undoing a test the buyer just finished.
 */
export async function reopenAwardOnce(): Promise<void> {
  const flag = globalThis as { __goharonReopenOnce__?: "done" };
  if (flag.__goharonReopenOnce__ === "done") return;
  try {
    const sql = await getSql();
    const seen = await sql.query<{ id: string }>(
      `select id from audit_log where action = 'sale.reopen-test' and target = $1 limit 1`,
      [SALE_ID],
    );
    if (seen[0]) {
      flag.__goharonReopenOnce__ = "done";
      return;
    }
    const sales = await sql.query<{ id: string; user_id: string }>(
      `select id, user_id from sale_results where id = $1`,
      [SALE_ID],
    );
    const sale = sales[0];
    if (!sale) return;
    await sql.query(`delete from sandbox_payments where sale_id = $1`, [SALE_ID]);
    await sql.query(
      `update sale_results
          set paid_at = null,
              forfeited_at = null,
              fulfillment = 'awaiting_payment',
              pay_due_at = now() + interval '48 hours'
        where id = $1`,
      [SALE_ID],
    );
    await sql.query(
      `insert into audit_log (id, actor_id, action, target, detail)
       values ($1, $2, 'sale.reopen-test', $3, 'Returned to awaiting payment for another test. No money was taken.')`,
      [crypto.randomUUID(), sale.user_id, SALE_ID],
    );
    flag.__goharonReopenOnce__ = "done";
    console.log("[house] named award reopened for a test payment");
  } catch (err) {
    console.error("[house] reopen skipped", err instanceof Error ? err.message : "unknown");
  }
}
