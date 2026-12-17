import { useEffect, useRef, useState } from "react";

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Interactive 3D viewer (self-hosted @google/model-viewer, no CDN — QA SEC-16).
 * Loads only after the visitor asks for it (lazy), shows the photo as poster,
 * and falls back to the photo when WebGL is unavailable (QA FE-08).
 */
export function JewelStage({
  src,
  poster,
  illustrative,
}: {
  src: string;
  poster: string;
  illustrative: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "nogl" | "error">("idle");

  useEffect(() => {
    const node = frame.current;
    if (!node || state !== "idle") return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setState("loading");
    });
    seen.observe(node);
    return () => seen.disconnect();
  }, [state]);

  useEffect(() => {
    if (state !== "loading") return;
    if (!hasWebGL()) {
      setState("nogl");
      return;
    }
    let cancelled = false;
    import("@google/model-viewer")
      .then(() => {
        const node = host.current;
        if (cancelled || !node) return;
        const viewer = document.createElement("model-viewer");
        viewer.setAttribute("src", src);
        viewer.setAttribute("poster", poster);
        viewer.setAttribute("alt", illustrative ? "Illustrative 3D model" : "3D model of the lot");
        viewer.setAttribute("camera-controls", "");
        viewer.setAttribute("touch-action", "pan-y");
        viewer.setAttribute("shadow-intensity", "0.7");
        viewer.setAttribute("exposure", "1.1");
        viewer.setAttribute("loading", "eager");
        viewer.setAttribute("crossorigin", "anonymous");
        viewer.style.width = "100%";
        viewer.style.height = "100%";
        viewer.style.background = "#f4f1ec";
        viewer.addEventListener("error", () => setState("error"));
        node.appendChild(viewer);
        setState("ready");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [state, src, poster, illustrative]);

  return (
    <div ref={frame} className="relative mb-3 aspect-[3/4] w-full max-h-[68vh] overflow-hidden bg-[#f4f1ec] sm:aspect-[4/5] sm:max-h-[64vh] lg:max-h-[78vh]">
      {/* React owns the poster; the viewer host below is filled imperatively and
          never has React children, so the two never fight over the DOM. */}
      {state !== "ready" ? (
        <img
          src={poster}
          alt=""
          className="absolute inset-0 h-full w-full object-contain object-center"
          loading="lazy"
        />
      ) : null}
      <div ref={host} className="absolute inset-0" hidden={state !== "ready"} />
      {state === "idle" ? (
        <button
          type="button"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-ink px-4 py-2 text-sm text-white"
          onClick={() => setState("loading")}
        >
          View in 3D
        </button>
      ) : null}
      {state === "loading" ? (
        <p className="absolute bottom-3 left-3 bg-white/90 px-2 py-1 text-xs">Loading 3D…</p>
      ) : null}
      {state === "nogl" || state === "error" ? (
        <p className="absolute bottom-3 left-3 bg-white/90 px-2 py-1 text-xs" role="status">
          3D view is not available on this device; showing the photograph.
        </p>
      ) : null}
      {illustrative ? (
        <p className="absolute right-2 top-2 bg-white/90 px-2 py-1 text-[11px] uppercase tracking-wide">
          Illustrative model — not a scan of this piece
        </p>
      ) : null}
    </div>
  );
}
