import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { emailCanReceive, emailShape } from "@/lib/maison/email-check.server";

const DESK_EMAIL = "goharon.team@gmail.com";

function rebuild(request: Request, raw: string): Request {
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, {
    method: request.method,
    headers,
    body: raw.length ? raw : undefined,
  });
}

async function gate(request: Request, raw: string): Promise<{ request: Request } | { error: string }> {
  const path = new URL(request.url).pathname;
  const signingIn = path.endsWith("/sign-in/email");
  const signingUp = path.endsWith("/sign-up/email");
  if (!signingIn && !signingUp) return { request: rebuild(request, raw) };
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { error: "Enter a valid email address." };
  }
  const headerToken = request.headers.get("x-goharon-recaptcha") || request.headers.get("x-goharon-turnstile") || "";
  const bodyToken = typeof data.recaptchaToken === "string" ? data.recaptchaToken : "";
  const token = (bodyToken || headerToken).trim();
  delete data.recaptchaToken;
  // The checkbox token travels in the JSON body. A proxy that drops the
  // custom header must not turn a real tick into a robot error.
  const markedHuman = request.headers.get("x-goharon-human") === "1" || bodyToken.trim().length >= 20;
  if (!markedHuman || !token) {
    return { error: "Confirm you are not a robot." };
  }
  const { verifyTurnstile } = await import("@/lib/maison/turnstile.server");
  // Do not send the proxy IP. Google rejects a valid tick when remoteip
  // does not match the browser that solved the checkbox.
  const ok = await verifyTurnstile(token, null);
  if (!ok) return { error: "Confirm you are not a robot." };
  let email = String(data.email ?? "").trim().toLowerCase();
  if (signingIn && (email === "goharon" || email === "goharon.team")) email = DESK_EMAIL;
  if (!emailShape(email)) return { error: "Enter a valid email address." };
  if (signingUp) {
    const live = await emailCanReceive(email);
    if (!live.ok) return { error: live.error };
  }
  data.email = email;
  return { request: rebuild(request, JSON.stringify(data)) };
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => auth.handler(request),
      POST: async ({ request }) => {
        const raw = await request.text();
        const path = new URL(request.url).pathname;
        const signingUp = path.endsWith("/sign-up/email");
        const gated = await gate(request, raw);
        if ("error" in gated) {
          return new Response(JSON.stringify({ message: gated.error }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }
        const response = await auth.handler(gated.request);
        if (signingUp && response.ok) {
          let email = "";
          try {
            email = String((JSON.parse(raw) as { email?: string }).email ?? "").trim().toLowerCase();
          } catch {
            email = "";
          }
          if (email) {
            const { markSignupPending } = await import("@/lib/maison/review.server");
            await markSignupPending(email).catch((err: unknown) => {
              console.error(
                JSON.stringify({
                  level: "error",
                  event: "review.pending_failed",
                  message: err instanceof Error ? err.message : "pending failed",
                }),
              );
            });
          }
        }
        if (path.endsWith("/sign-in/email") && response.ok) {
          let email = "";
          try {
            email = String((JSON.parse(raw) as { email?: string }).email ?? "").trim().toLowerCase();
          } catch {
            email = "";
          }
          if (email === "goharon" || email === "goharon.team") email = "goharon.team@gmail.com";
          if (email) {
            const { accountGate } = await import("@/lib/maison/review.server");
            const gateStatus = await accountGate(email).catch(() => "approved" as const);
            if (gateStatus === "pending" || gateStatus === "rejected") {
              const { getSql } = await import("@/lib/db");
              const sql = await getSql();
              await sql.query(`delete from "session" where "userId" = (select id from "user" where lower(email) = $1)`, [
                email,
              ]);
              const message =
                gateStatus === "pending"
                  ? "Your information is under review. We will email you the result."
                  : "The house did not approve this account.";
              return new Response(JSON.stringify({ message }), {
                status: 403,
                headers: { "content-type": "application/json" },
              });
            }
          }
        }
        return response;
      },
    },
  },
});
