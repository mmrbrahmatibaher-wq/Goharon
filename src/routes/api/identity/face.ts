import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/identity/face")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { json, sameSiteOk } = await import("@/lib/maison/route-guard.server");
        if (!sameSiteOk(request)) return json({ ok: false, error: "Cross-site upload blocked." }, 403);
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (declared && declared > 8_000_000) return json({ ok: false, error: "The scans are too large." }, 413);
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return json({ ok: false, error: "The scans could not be read." }, 400);
        }
        const { storeAngleCapture } = await import("@/lib/maison/identity.server");
        const result = await storeAngleCapture(body);
        if (!result.ok) return json({ ok: false, error: result.error }, result.status);
        return json({ ok: true, id: result.id, status: result.status });
      },
    },
  },
});
