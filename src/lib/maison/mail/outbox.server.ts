/**
 * Transactional outbox (QA H2/H3).
 *
 * - Letters are INSERTed with a unique dedupe key (house_letters.sale_id):
 *   `signin-<sessionId>` (one per new session) or `win-<lotId>` (one per
 *   finalized lot). A second enqueue is a no-op. Legacy rows keep their keys.
 * - Only the worker sends. It is invoked by the authenticated cron route
 *   (/api/cron/mail, CRON_SECRET) or by the opt-in in-process interval.
 *   No page view, GET or anonymous request ever sends mail.
 * - Claiming uses FOR UPDATE SKIP LOCKED inside a transaction and flips the
 *   row to 'sending' with a lease, so concurrent workers never pick the same
 *   letter. The provider also receives Idempotency-Key = letter id.
 * - Failures back off exponentially (1, 2, 4, 8 min) and give up after
 *   MAX_ATTEMPTS as 'failed'. A missing configuration does not burn attempts.
 */
import { getSql, withTransaction, type Sql } from "@/lib/db";
import { sendMail } from "./transport.server";
import type { Letter } from "./templates";

export const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 120;

export async function enqueueLetter(
  sql: Sql,
  input: {
    dedupeKey: string;
    kind: "signin" | "win" | "forfeit" | "verify" | "welcome" | "approved" | "payment";
    userId: string;
    to: string;
    letter: Letter;
    link: string;
  },
): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `insert into house_letters (id, sale_id, kind, user_id, to_email, subject, body_text, body_html, pay_url, status, next_attempt_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending', now())
     on conflict (sale_id) do nothing
     returning id`,
    [
      crypto.randomUUID(),
      input.dedupeKey,
      input.kind,
      input.userId,
      input.to,
      input.letter.subject,
      input.letter.text,
      input.letter.html,
      input.link,
    ],
  );
  return Boolean(rows[0]);
}

type Claimed = {
  id: string;
  kind: string;
  to_email: string;
  subject: string;
  body_text: string;
  body_html: string;
  attempts: number;
};

export async function claimLetters(limit: number): Promise<Claimed[]> {
  return withTransaction(async (tx) =>
    tx.query<Claimed>(
      `update house_letters h
          set status = 'sending', locked_until = now() + ($2::int * interval '1 second'), attempts = h.attempts + 1
        where h.id in (
          select id from house_letters
           where (status = 'pending' and next_attempt_at <= now())
              or (status = 'sending' and locked_until < now())
           order by created_at asc, id asc
           for update skip locked
           limit $1)
        returning h.id, h.kind, h.to_email, h.subject, h.body_text, h.body_html, h.attempts`,
      [limit, LEASE_SECONDS],
    ),
  );
}

export type WorkerReport = {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  skipped: number;
  pending: number;
};

export async function runMailWorker(opts: { limit?: number } = {}): Promise<WorkerReport> {
  const sql = await getSql();
  const claimed = await claimLetters(Math.min(Math.max(opts.limit ?? 10, 1), 50));
  const report: WorkerReport = {
    claimed: claimed.length,
    sent: 0,
    retried: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
  };
  for (const letter of claimed) {
    let result: Awaited<ReturnType<typeof sendMail>>;
    try {
      result = await sendMail({
        id: letter.id,
        kind: letter.kind,
        to: letter.to_email,
        subject: letter.subject,
        html: letter.body_html,
        text: letter.body_text,
      });
    } catch (err) {
      result = {
        ok: false,
        error: err instanceof Error ? err.message.slice(0, 300) : "Transport error",
        retry: true,
      };
    }
    if (result.ok) {
      report.sent += 1;
      await sql.query(
        `update house_letters set status = 'sent', sent_at = now(), error = null, locked_until = null, provider_id = $2
          where id = $1 and status = 'sending'`,
        [letter.id, result.providerId],
      );
      continue;
    }
    if ("skipped" in result) {
      // Not configured: hand the letter back without spending an attempt.
      report.skipped += 1;
      await sql.query(
        `update house_letters set status = 'pending', attempts = greatest(attempts - 1, 0), locked_until = null,
                error = $2, next_attempt_at = now() + interval '5 minutes'
          where id = $1 and status = 'sending'`,
        [letter.id, result.error],
      );
      continue;
    }
    const giveUp = !result.retry || letter.attempts >= MAX_ATTEMPTS;
    if (giveUp) report.failed += 1;
    else report.retried += 1;
    await sql.query(
      `update house_letters
          set status = case when $3 then 'failed' else 'pending' end,
              error = $2, locked_until = null,
              next_attempt_at = now() + (power(2, greatest(attempts - 1, 0))::int * interval '1 minute')
        where id = $1 and status = 'sending'`,
      [letter.id, result.error, giveUp],
    );
  }
  const left = await sql.query<{ n: number }>(
    `select count(*)::int as n from house_letters where status in ('pending','sending')`,
  );
  report.pending = Number(left[0]?.n ?? 0);
  return report;
}

/** Opt-in in-process worker for long-running Node servers (MAIL_WORKER_INTERVAL_MS). */
const workerFlag = globalThis as { __goharonMailWorker__?: ReturnType<typeof setInterval> };
export function startMailWorkerInterval(): void {
  const ms = Number(process.env.MAIL_WORKER_INTERVAL_MS ?? "0");
  if (!Number.isFinite(ms) || ms < 5000 || workerFlag.__goharonMailWorker__) return;
  workerFlag.__goharonMailWorker__ = setInterval(() => {
    void runMailWorker().catch((err) =>
      console.error("[mail-worker]", err instanceof Error ? err.message : err),
    );
  }, ms);
}
