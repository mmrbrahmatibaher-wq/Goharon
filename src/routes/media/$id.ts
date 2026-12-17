import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/media/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { serveMedia } = await import("@/lib/maison/media.server");
        return serveMedia(params.id);
      },
    },
  },
});
