import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { FaceScan } from "@/components/face-scan";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

export const Route = createFileRoute("/capture-face")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token.slice(0, 200) : "",
  }),
  component: CaptureFacePage,
});

function CaptureFacePage() {
  const { token } = Route.useSearch();
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("This link is not valid.");
      return;
    }
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    void fetch(`${prefix}/api/identity/face-link?token=${encodeURIComponent(token)}`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((body: { ok?: boolean; ready?: boolean; error?: string }) => {
        if (!body?.ok) {
          setError(body?.error || "This link has expired.");
          return;
        }
        if (body.ready) {
          setDone(true);
          return;
        }
        setReady(true);
      })
      .catch(() => setError("The house could not be reached."));
  }, [token]);

  return (
    <Shell>
      <div className={ready && !done && !error ? "" : "mx-auto max-w-xl px-4 py-10"}>
        {done ? (
          <p className="text-center text-sm leading-6">The face scans are saved. Return to the computer where you are creating the account.</p>
        ) : error ? (
          <p className="text-center text-sm text-wine">{error}</p>
        ) : ready ? (
          <FaceScan phoneToken={token} />
        ) : (
          <p className="text-center text-sm">Opening the camera…</p>
        )}
      </div>
    </Shell>
  );
}
