import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/identity/doc-link")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { json } = await import("@/lib/maison/route-guard.server");
        const token = new URL(request.url).searchParams.get("token") ?? "";
        const { pollDocLink } = await import("@/lib/maison/identity.server");
        const result = await pollDocLink(token);
        if (!result.ok) return json({ ok: false, error: result.error }, result.status);
        return json({ ok: true, ready: result.ready, id: result.id ?? null, kind: result.kind });
      },
      POST: async ({ request }) => {
        const { json, sameSiteOk } = await import("@/lib/maison/route-guard.server");
        if (!sameSiteOk(request)) return json({ ok: false, error: "Cross-site upload blocked." }, 403);
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (declared && declared > 900_000) return json({ ok: false, error: "The photograph is too large." }, 413);
        let body: { email?: unknown; kind?: unknown; token?: unknown; jpeg?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return json({ ok: false, error: "The request could not be read." }, 400);
        }
        const { completeDocLink, createDocLink } = await import("@/lib/maison/identity.server");
        const { pageOrigin } = await import("@/lib/maison/origin.server");
        try {
          if (typeof body.token === "string" && body.token) {
            const saved = await completeDocLink(body.token, body.jpeg);
            if (!saved.ok) return json({ ok: false, error: saved.error }, saved.status);
            return json({ ok: true, id: saved.id });
          }
          const kind = body.kind === "passport" ? "passport" : body.kind === "id_card" ? "id_card" : null;
          if (!kind || typeof body.email !== "string") {
            return json({ ok: false, error: "Enter your email, then ask for the phone link." }, 400);
          }
          const created = await createDocLink(body.email, kind, pageOrigin(request));
          if (!created.ok) return json({ ok: false, error: created.error }, created.status);
          return json({ ok: true, token: created.token });
        } catch {
          return json({ ok: false, error: "The camera link could not be emailed. Try again in a moment." }, 422);
        }
      },
    },
  },
});
