import { createFileRoute } from "@tanstack/react-router";
import { GuideBody } from "@/components/guide";
import { Shell } from "@/components/shell";

export const Route = createFileRoute("/guide")({
  component: () => (
    <Shell>
      <GuideBody />
    </Shell>
  ),
});
