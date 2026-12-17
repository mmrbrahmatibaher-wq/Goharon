import { useEffect, useRef, useState } from "react";

/** Pull a YouTube id out of a watch, embed, shorts, or bare-id URL. Search pages are not films. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/,
  );
  return match?.[1] ?? null;
}

type Host = "nocookie" | "youtube";

function embedSrc(videoId: string, host: Host): string {
  const q = new URLSearchParams({
    autoplay: "1",
    mute: "1",
    loop: "1",
    playlist: videoId,
    controls: "0",
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    disablekb: "1",
    fs: "0",
    cc_load_policy: "0",
    cc_lang_pref: "en",
    hl: "en",
    iv_load_policy: "3",
    enablejsapi: "1",
  });
  const base = host === "youtube" ? "https://www.youtube.com" : "https://www.youtube-nocookie.com";
  return `${base}/embed/${encodeURIComponent(videoId)}?${q}`;
}

/**
 * Muted, caption-off, looping YouTube film. The iframe is in the first paint.
 * If YouTube refuses the embed (private, deleted, or embedding disabled), the
 * block is removed so a broken player never sits on the page. Pass
 * fallback="poster" to keep the still when the film cannot play.
 */
export function SilentFilm({
  videoId,
  title,
  className,
  poster,
  fallback = "remove",
}: {
  videoId: string;
  title: string;
  className: string;
  poster?: string | null;
  fallback?: "remove" | "poster";
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [host, setHost] = useState<Host>("nocookie");
  const [hidden, setHidden] = useState(false);
  const [alive, setAlive] = useState(false);

  useEffect(() => {
    setHidden(false);
    setAlive(false);
    setHost("nocookie");
  }, [videoId]);

  useEffect(() => {
    if (hidden) return;
    const node = frame.current;
    if (!node) return;
    let cancelled = false;
    let sawReady = false;
    setAlive(false);
    const fail = () => {
      if (cancelled) return;
      if (host === "nocookie") setHost("youtube");
      else setHidden(true);
    };
    const command = (func: string, args: unknown[] = []) => {
      node.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
    };
    const silence = () => {
      command("mute");
      command("playVideo");
      command("unloadModule", ["captions"]);
      command("setOption", ["captions", "track", {}]);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== node.contentWindow) return;
      const raw = typeof event.data === "string" ? event.data : "";
      if (!raw || raw[0] !== "{") return;
      let data: { event?: string; info?: number | string };
      try {
        data = JSON.parse(raw) as { event?: string; info?: number | string };
      } catch {
        return;
      }
      if (data.event === "onReady" || data.event === "initialDelivery") {
        silence();
      }
      if (data.event === "onStateChange") {
        const state = Number(data.info);
        // Only uncover once the film is actually playing. onReady also fires
        // for a player that then paints "Video unavailable".
        if (state === 1) {
          sawReady = true;
          setAlive(true);
        }
        if (state === 0) silence();
      }
      if (data.event === "onError") {
        const code = Number(data.info);
        if (code === 2 || code === 5 || code === 100 || code === 101 || code === 150 || code === 153) fail();
      }
    };
    const hello = () => {
      node.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      silence();
    };
    const onLoad = () => {
      hello();
    };
    window.addEventListener("message", onMessage);
    node.addEventListener("load", onLoad);
    hello();
    const giveUp = window.setTimeout(() => {
      if (!sawReady) fail();
    }, 6000);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
      node.removeEventListener("load", onLoad);
      window.clearTimeout(giveUp);
    };
  }, [videoId, host, hidden]);

  if (hidden) {
    if (fallback === "poster" && poster) return <img src={poster} alt="" className={`${className} object-cover`} />;
    return null;
  }

  return (
    <div className={`relative overflow-hidden bg-paper ${className}`}>
      {poster && !alive ? (
        <img src={poster} alt="" className="absolute inset-0 z-20 h-full w-full object-cover" />
      ) : null}
      <iframe
        key={`${host}:${videoId}`}
        ref={frame}
        title={title}
        src={embedSrc(videoId, host)}
        className={`pointer-events-none absolute inset-0 h-full w-full border-0 ${alive ? "opacity-100" : "opacity-0"}`}
        allow="autoplay; encrypted-media; picture-in-picture; compute-pressure"
        referrerPolicy="strict-origin-when-cross-origin"
        loading="eager"
      />
      {/* Swallow taps so YouTube never opens its pause, title or share chrome. */}
      <div className="absolute inset-0 z-30" aria-hidden="true" />
    </div>
  );
}
