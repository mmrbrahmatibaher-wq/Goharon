import { createFileRoute } from "@tanstack/react-router";

/**
 * Scheduler hook (GitHub Actions, cron-job.org, or any caller that can POST).
 * Requires "Authorization: Bearer $CRON_SECRET". Anonymous calls get 401 and
 * do nothing; with CRON_SECRET unset the endpoint is disabled (503).
 * GET is never accepted, even with a bearer token. Vercel Cron sends GET, so
 * use a scheduler that can POST.
 */
async function run(request: Request): Promise<Response> {
  const { cronAuthorized, json } = await import("@/lib/maison/route-guard.server");
  const gate = cronAuthorized(request);
  if (gate === "disabled") return json({ ok: false, error: "CRON_SECRET is not configured." }, 503);
  if (gate !== "ok") return json({ ok: false, error: "Unauthorized" }, 401);
  const { finalizeDue } = await import("@/lib/maison/lifecycle.server");
  const finalized = await finalizeDue({ force: true, limit: 200 });
  return json({ ok: true, finalized });
}

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
    status: 405,
    headers: { "content-type": "application/json; charset=utf-8", allow: "POST", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/cron/finalize")({
  server: {
    handlers: {
      POST: ({ request }) => run(request),
      GET: () => methodNotAllowed(),
    },
  },
});
