import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { DocumentCapture } from "@/components/document-capture";
import type { DocumentKind } from "@/lib/maison/document-scan";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

export const Route = createFileRoute("/capture-doc")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token.slice(0, 200) : "",
  }),
  component: CaptureDocPage,
});

function CaptureDocPage() {
  const { token } = Route.useSearch();
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("This link is not valid.");
      return;
    }
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    void fetch(`${prefix}/api/identity/doc-link?token=${encodeURIComponent(token)}`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((body: { ok?: boolean; kind?: string; error?: string; ready?: boolean }) => {
        if (!body?.ok) {
          setError(body?.error || "This link has expired.");
          return;
        }
        if (body.ready) {
          setDone(true);
          return;
        }
        setKind(body.kind === "passport" ? "passport" : "id_card");
      })
      .catch(() => setError("The house could not be reached."));
  }, [token]);

  return (
    <Shell>
      <div className="mx-auto max-w-xl px-4 py-10">
        <p className="mb-6 text-center font-display text-3xl italic">Goharon</p>
        {done ? (
          <p className="text-center text-sm leading-6">The photograph is saved. Return to the device where you are creating the account.</p>
        ) : error ? (
          <p className="text-center text-sm text-wine">{error}</p>
        ) : kind ? (
          <DocumentCapture kind={kind} email="" token={token} onDone={() => setDone(true)} />
        ) : (
          <p className="text-center text-sm">Opening the camera…</p>
        )}
      </div>
    </Shell>
  );
}
