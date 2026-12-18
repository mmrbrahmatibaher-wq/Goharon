import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/identity/document")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { json, sameSiteOk } = await import("@/lib/maison/route-guard.server");
        if (!sameSiteOk(request)) return json({ ok: false, error: "Cross-site upload blocked." }, 403);
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (declared && declared > 900_000) return json({ ok: false, error: "The photograph is too large." }, 413);
        let body: { kind?: unknown; jpeg?: unknown; email?: unknown };
        try {
          body = (await request.json()) as { kind?: unknown; jpeg?: unknown; email?: unknown };
        } catch {
          return json({ ok: false, error: "The photograph could not be read." }, 400);
        }
        const kind = body.kind === "passport" ? "passport" : body.kind === "id_card" ? "id_card" : null;
        if (!kind) return json({ ok: false, error: "Choose a country first so the house knows which document to expect." }, 400);
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : null;
        const { storeDocument } = await import("@/lib/maison/identity.server");
        const result = await storeDocument(kind, body.jpeg, email);
        if (!result.ok) return json({ ok: false, error: result.error }, result.status);
        return json({ ok: true, id: result.id });
      },
    },
  },
});
