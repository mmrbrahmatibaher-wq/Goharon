import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/media/legacy/$lot/$field/$idx")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { serveLegacy } = await import("@/lib/maison/media.server");
        return serveLegacy(params.lot, params.field, Number(params.idx));
      },
    },
  },
});
