import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/identity/face-link")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { json } = await import("@/lib/maison/route-guard.server");
        const token = new URL(request.url).searchParams.get("token") ?? "";
        const { pollFaceLink } = await import("@/lib/maison/identity.server");
        const result = await pollFaceLink(token);
        if (!result.ok) return json({ ok: false, error: result.error }, result.status);
        return json({
          ok: true,
          ready: result.ready,
          id: result.id ?? null,
          human: result.human ?? null,
          age: result.age ?? null,
          status: result.status ?? null,
        });
      },
      POST: async ({ request }) => {
        const { json, sameSiteOk } = await import("@/lib/maison/route-guard.server");
        if (!sameSiteOk(request)) return json({ ok: false, error: "Cross-site upload blocked." }, 403);
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (declared && declared > 8_000_000) return json({ ok: false, error: "The scans are too large." }, 413);
        let body: { email?: unknown; token?: unknown; frames?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return json({ ok: false, error: "The request could not be read." }, 400);
        }
        const { completeFaceLink, createFaceLink } = await import("@/lib/maison/identity.server");
        const { pageOrigin } = await import("@/lib/maison/origin.server");
        try {
          if (typeof body.token === "string" && body.token) {
            const saved = await completeFaceLink(body.token, body);
            if (!saved.ok) return json({ ok: false, error: saved.error }, saved.status);
            return json({ ok: true, id: saved.id, status: saved.status });
          }
          if (typeof body.email !== "string") return json({ ok: false, error: "Enter the email you will use to sign in." }, 400);
          const created = await createFaceLink(body.email, pageOrigin(request));
          if (!created.ok) return json({ ok: false, error: created.error }, created.status);
          return json({ ok: true, token: created.token });
        } catch {
          return json({ ok: false, error: "The camera link could not be emailed. Try again in a moment." }, 422);
        }
      },
    },
  },
});
