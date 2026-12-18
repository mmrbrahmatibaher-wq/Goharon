import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { FaceScan } from "@/components/face-scan";

export const Route = createFileRoute("/verify-face")({
  component: VerifyFacePage,
});

function VerifyFacePage() {
  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <FaceScan />
      </div>
    </Shell>
  );
}
