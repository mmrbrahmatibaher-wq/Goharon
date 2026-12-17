import { createFileRoute } from "@tanstack/react-router";

/**
 * Admin-only raw upload: POST /api/media?kind=image|video|model&credit=…&license=…&source=…&exact=0|1
 * Body = the file bytes. Same-origin only, admin session required, size capped
 * BEFORE the body is read, content validated by magic bytes server-side.
 */
export const Route = createFileRoute("/api/media")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { json, sameSiteOk, sessionUserId, isAdmin } = await import("@/lib/maison/route-guard.server");
        const { MEDIA_LIMITS } = await import("@/lib/maison/media-limits");
        if (!sameSiteOk(request)) return json({ ok: false, error: "Cross-site upload blocked." }, 403);
        const userId = await sessionUserId(request);
        if (!userId) return json({ ok: false, error: "Sign in as the house administrator." }, 401);
        if (!(await isAdmin(userId))) return json({ ok: false, error: "Only a house administrator can upload." }, 403);
        const { allowRate } = await import("@/lib/maison/rate.server");
        if (!(await allowRate(`media:${userId}`, 40, 60 * 60 * 1000))) {
          return json({ ok: false, error: "Too many uploads. Wait and try again." }, 429);
        }
        const url = new URL(request.url);
        const kind = url.searchParams.get("kind");
        if (kind !== "image" && kind !== "video" && kind !== "model") return json({ ok: false, error: "Unknown media kind." }, 400);
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (!declared || declared > MEDIA_LIMITS[kind]) return json({ ok: false, error: "File too large or length missing." }, 413);
        const buf = new Uint8Array(await request.arrayBuffer());
        const clean = (v: string | null, max: number) => (v ? v.trim().slice(0, max) || null : null);
        const exact = url.searchParams.get("exact") === "1";
        const { storeUpload } = await import("@/lib/maison/media.server");
        const result = await storeUpload(
          buf,
          {
            expectKind: kind,
            credit: clean(url.searchParams.get("credit"), 200),
            license: clean(url.searchParams.get("license"), 120),
            sourceUrl: clean(url.searchParams.get("source"), 500),
            exactScan: exact,
            provenance: kind === "model" && !exact ? "illustrative" : "owner_upload",
          },
          userId,
        );
        return result.ok ? json(result, 201) : json(result, result.status);
      },
    },
  },
});
