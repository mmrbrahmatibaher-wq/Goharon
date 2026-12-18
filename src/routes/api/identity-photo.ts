import { createFileRoute } from "@tanstack/react-router";

/** Desk only. The three face scans and the document photograph, after they are claimed. */
export const Route = createFileRoute("/api/identity-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { sameSiteOk, sessionUserId, isAdmin } = await import("@/lib/maison/route-guard.server");
        if (!sameSiteOk(request)) return new Response("Forbidden", { status: 403 });
        const userId = await sessionUserId(request);
        if (!userId || !(await isAdmin(userId))) return new Response("Unauthorized", { status: 401 });
        const url = new URL(request.url);
        const id = url.searchParams.get("id") ?? "";
        const slot = url.searchParams.get("slot");
        if (slot !== "document" && slot !== "right" && slot !== "front" && slot !== "left") {
          return new Response("Not found", { status: 404 });
        }
        const { readCaptureImage } = await import("@/lib/maison/identity.server");
        const image = await readCaptureImage(id, slot);
        if (!image) return new Response("Not found", { status: 404 });
        return new Response(new Uint8Array(image), {
          status: 200,
          headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
        });
      },
    },
  },
});
