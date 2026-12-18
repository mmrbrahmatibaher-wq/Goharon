import { useEffect, useRef, useState } from "react";
import { DOCUMENT_ASPECT, looksReadable, type DocumentKind } from "@/lib/maison/document-scan";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

function housePath(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${prefix}${path}`;
}

async function openCamera(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  const modes = ["environment", "user"] as const;
  for (const facingMode of modes) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode, width: { ideal: 1600 }, height: { ideal: 1200 } },
      });
    } catch {
      /* try the other camera */
    }
  }
  return null;
}

function cropToFrame(video: HTMLVideoElement, frame: HTMLElement): HTMLCanvasElement | null {
  const videoBox = video.getBoundingClientRect();
  const frameBox = frame.getBoundingClientRect();
  if (video.videoWidth < 2 || videoBox.width < 2 || frameBox.width < 2) return null;
  const sx = ((frameBox.left - videoBox.left) / videoBox.width) * video.videoWidth;
  const sy = ((frameBox.top - videoBox.top) / videoBox.height) * video.videoHeight;
  const sw = (frameBox.width / videoBox.width) * video.videoWidth;
  const sh = (frameBox.height / videoBox.height) * video.videoHeight;
  if (sx < -2 || sy < -2 || sw < 20 || sh < 20) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = Math.max(2, Math.round(1000 / (sw / sh)));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function DocumentCapture({
  kind,
  email,
  token,
  onDone,
  onClose,
  onNoCamera,
}: {
  kind: DocumentKind;
  email: string;
  /** Set on the phone page. The desktop signup leaves this empty. */
  token?: string;
  onDone: (id: string) => void;
  onClose?: () => void;
  onNoCamera?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [streamOn, setStreamOn] = useState(false);
  const [noCamera, setNoCamera] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [mailed, setMailed] = useState("");
  const aspect = DOCUMENT_ASPECT[kind];
  const label = kind === "id_card" ? "identity card" : "passport photo page";

  useEffect(() => {
    if (token) return;
    let dead = false;
    let stream: MediaStream | null = null;
    void openCamera().then(async (next) => {
      if (dead) {
        next?.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = next;
      if (!next || !videoRef.current) {
        if (onNoCamera) onNoCamera();
        else setNoCamera(true);
        return;
      }
      videoRef.current.srcObject = next;
      await videoRef.current.play().catch(() => undefined);
      setStreamOn(true);
    });
    return () => {
      dead = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let dead = false;
    let stream: MediaStream | null = null;
    void (async () => {
      const probe = await fetch(housePath(`/api/identity/doc-link?token=${encodeURIComponent(token)}`), { credentials: "same-origin" });
      const body = (await probe.json().catch(() => null)) as { ok?: boolean; ready?: boolean; error?: string } | null;
      if (dead) return;
      if (!probe.ok || !body?.ok) {
        setNote(body?.error || "This link has expired.");
        return;
      }
      if (body.ready) {
        setNote("This photograph was already received. You can return to the other device.");
        return;
      }
      stream = await openCamera();
      if (dead) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!stream || !videoRef.current) {
        setNoCamera(true);
        setNote("This phone has no camera the page can use.");
        return;
      }
      videoRef.current.srcObject = stream;
      await videoRef.current.play().catch(() => undefined);
      setStreamOn(true);
    })();
    return () => {
      dead = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [token]);

  useEffect(() => {
    if (!mailed) return;
    let dead = false;
    const timer = window.setInterval(() => {
      void fetch(housePath(`/api/identity/doc-link?token=${encodeURIComponent(mailed)}`), { credentials: "same-origin" })
        .then((res) => res.json())
        .then((body: { ok?: boolean; ready?: boolean; id?: string }) => {
          if (dead || !body?.ok || !body.ready || !body.id) return;
          dead = true;
          window.clearInterval(timer);
          onDoneRef.current(body.id);
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [mailed]);

  async function capture() {
    const video = videoRef.current;
    const frame = frameRef.current;
    if (!video || !frame) return;
    const canvas = cropToFrame(video, frame);
    if (!canvas) {
      setNote("Place the full document inside the frame. If the text cannot be read, capture it again.");
      return;
    }
    const sample = document.createElement("canvas");
    sample.width = 160;
    sample.height = Math.max(2, Math.round(160 / (canvas.width / canvas.height)));
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
    const pixels = ctx.getImageData(0, 0, sample.width, sample.height);
    if (!looksReadable(pixels.data, sample.width, sample.height)) {
      setNote("Place the full document inside the frame. If the text cannot be read, capture it again.");
      return;
    }
    const jpeg = canvas.toDataURL("image/jpeg", 0.86);
    setBusy(true);
    setNote("");
    try {
      const response = await fetch(housePath(token ? "/api/identity/doc-link" : "/api/identity/document"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(token ? { token, jpeg } : { kind, jpeg, email }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; id?: string; error?: string } | null;
      if (!response.ok || !body?.ok || !body.id) {
        setNote(body?.error || "The photograph was not saved.");
        return;
      }
      onDoneRef.current(body.id);
    } catch {
      setNote("The house could not be reached. Take the photograph again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendLink() {
    const to = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(to)) {
      setNote("Enter your email on the form first. The link is sent there.");
      return;
    }
    setBusy(true);
    setNote("");
    try {
      const response = await fetch(housePath("/api/identity/doc-link"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: to, kind }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; token?: string; error?: string } | null;
      if (!response.ok || !body?.ok || !body.token) {
        setNote(body?.error || "The link could not be emailed.");
        return;
      }
      setMailed(body.token);
    } catch {
      setNote("The house could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-black text-white">
      <div className="relative">
        <video ref={videoRef} autoPlay playsInline muted className={`w-full bg-neutral-900 ${streamOn ? "" : "aspect-[3/4]"}`} />
        {streamOn ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div ref={frameRef} className="w-[86%] max-w-md rounded-2xl border-2 border-white" style={{ aspectRatio: String(aspect) }} />
          </div>
        ) : (
          <div className="absolute inset-0 bg-neutral-900" />
        )}
      </div>
      <div className="px-4 py-5 text-center">
        {mailed ? (
          <p className="text-sm leading-6">A link is on its way to your email. Open it on your phone, photograph the {label}, and the picture will appear on this device.</p>
        ) : noCamera && !token ? (
          <p className="text-sm leading-6">This device has no camera. A link can be emailed so you can photograph the {label} with your phone. The picture comes back to this page.</p>
        ) : (
          <p className="text-sm leading-6">Place the full document inside the frame. If the text cannot be read, capture it again.</p>
        )}
        {note ? <p className="mt-3 text-sm text-[#e7c3c3]">{note}</p> : null}
        <div className="mt-5 flex justify-center gap-3">
          {streamOn && !mailed ? (
            <button type="button" disabled={busy} onClick={() => void capture()} className="bg-white px-8 py-3 text-[11px] uppercase tracking-[0.18em] text-black disabled:opacity-40">
              Capture
            </button>
          ) : null}
          {noCamera && !token && !mailed ? (
            <button type="button" disabled={busy} onClick={() => void sendLink()} className="bg-white px-8 py-3 text-[11px] uppercase tracking-[0.18em] text-black disabled:opacity-40">
              Email a phone link
            </button>
          ) : null}
          {onClose ? (
            <button type="button" onClick={onClose} className="border border-white px-8 py-3 text-[11px] uppercase tracking-[0.18em]">
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
