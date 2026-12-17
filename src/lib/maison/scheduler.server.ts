/**
 * Optional in-process scheduler for long-running Node servers (local copy,
 * a VM, `npm start`). Serverless deployments use the cron routes instead
 * (/api/cron/finalize, /api/cron/mail with CRON_SECRET). Enabled only when
 * SCHEDULER_INTERVAL_MS is set (>= 5000). Each tick is idempotent and locked
 * in the database, so several processes can run it safely.
 */
const g = globalThis as typeof globalThis & { __goharonScheduler__?: ReturnType<typeof setInterval> };

export function startScheduler(): void {
  const raw = process.env.SCHEDULER_INTERVAL_MS?.trim();
  const ms = raw ? Number(raw) : process.env.NODE_ENV === "test" ? 0 : 60_000;
  if (!Number.isFinite(ms) || ms < 5000 || g.__goharonScheduler__) return;
  let busy = false;
  g.__goharonScheduler__ = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const { finalizeDue } = await import("./lifecycle.server");
      const { runMailWorker } = await import("./mail/outbox.server");
      const finalized = await finalizeDue({ force: true, limit: 100 });
      const mail = await runMailWorker({ limit: 25 });
      if (finalized || mail.sent || mail.failed) {
        console.log(JSON.stringify({ level: "info", event: "scheduler.tick", finalized, ...mail }));
      }
    } catch (err) {
      console.error(JSON.stringify({ level: "error", event: "scheduler.error", message: (err as Error).message }));
    } finally {
      busy = false;
    }
  }, ms);
  g.__goharonScheduler__.unref?.();
}
