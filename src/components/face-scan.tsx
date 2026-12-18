import { useCallback, useEffect, useRef, useState } from "react";
import { POSE_ORDER, poseAligned, signedPoseYaw, type Pose } from "@/lib/maison/face-check";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

const VISION_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs";
const VISION_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const FACE_KEY = "goharon.face.result";
const MUTE_KEY = "goharon.face.mute";
const STABLE_MS = 1150;
const STABLE_FRAMES = 18;

type Phase = "loading" | "align" | "saving" | "done" | "error";
type Landmark = { x: number; y: number };
type ScanResult = { faceLandmarks?: Landmark[][] };
type Landmarker = { detectForVideo: (video: HTMLVideoElement, timestamp: number) => ScanResult; close?: () => void };
type Shot = { step: Pose; jpeg: string; yaw: number };

const COPY: Record<Pose, { en: string; fa: string; label: string }> = {
  right: { fa: "سرتان را به سمت راست بچرخانید", en: "Turn your head to your right", label: "Right three-quarter" },
  front: { fa: "مستقیم به دوربین نگاه کنید", en: "Look straight at the camera", label: "Front" },
  left: { fa: "سرتان را به سمت چپ بچرخانید", en: "Turn your head to your left", label: "Left three-quarter" },
};

function housePath(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${prefix}${path}`;
}

function brightEnough(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || video.videoWidth < 2) return false;
  ctx.drawImage(video, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
  return sum / (data.length / 4) > 48;
}

function captureFrame(video: HTMLVideoElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = Math.max(1, Math.round((960 * video.videoHeight) / video.videoWidth));
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Could not capture the camera frame.");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.92).replace(/^data:image\/jpeg;base64,/i, "");
}

function HeadGuide({ step }: { step: Pose }) {
  const yaw = step === "right" ? -32 : step === "left" ? 32 : 0;
  return (
    <div className="gh-guide" aria-hidden="true">
      <svg viewBox="0 0 180 190" className="gh-head-svg">
        <g className="gh-head-turn" style={{ transform: `rotateY(${yaw}deg)` }}>
          <path d="M90 18 C48 18 28 48 31 91 C33 125 51 146 78 153 L78 178 L116 178 L116 153 C143 140 151 111 149 77 C147 40 125 18 90 18Z" />
          <path d="M115 73 Q135 66 139 83 Q139 99 124 102" />
          <path d="M82 88 Q92 82 101 89" />
          <path d="M88 121 Q101 128 113 119" />
        </g>
      </svg>
      <div className="gh-direction">{step === "front" ? "↓" : step === "right" ? "←" : "→"}</div>
    </div>
  );
}

/**
 * Three still angles, then the photos are saved. The stills are not a
 * liveness test and they do not estimate age.
 */
export function FaceScan({ phoneToken = "" }: { phoneToken?: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<Landmarker | null>(null);
  const rafRef = useRef(0);
  const stableRef = useRef({ count: 0, since: 0 });
  const busyRef = useRef(false);
  const stepRef = useRef(0);
  const shotsRef = useRef<Shot[]>([]);
  const voiceRef = useRef(true);
  const lightCanvas = useRef<HTMLCanvasElement | null>(null);
  const lastVideoTime = useRef(-1);

  const [phase, setPhase] = useState<Phase>("loading");
  const [stepIndex, setStepIndex] = useState(0);
  const [voice, setVoice] = useState(true);
  const [message, setMessage] = useState("Preparing camera…");
  const [error, setError] = useState("");
  const [lowLight, setLowLight] = useState(false);
  const [saved, setSaved] = useState(0);
  voiceRef.current = voice;
  const step = POSE_ORDER[stepIndex] ?? "right";

  const speak = useCallback((text: string) => {
    if (!voiceRef.current || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "fa-IR";
    utter.rate = 0.92;
    const match = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith("fa"));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  }, []);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    landmarkerRef.current?.close?.();
    landmarkerRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const upload = useCallback(
    async (shots: Shot[]) => {
      setPhase("saving");
      setMessage("سه تصویر ثبت شد. در حال ارسال امن…");
      const frames = shots.map((shot) => ({ pose: shot.step, jpeg: shot.jpeg, yaw: shot.yaw, faces: 1 }));
      const response = await fetch(housePath(phoneToken ? "/api/identity/face-link" : "/api/identity/face"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(phoneToken ? { token: phoneToken, frames } : { frames }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; id?: string; status?: string; error?: string } | null;
      if (!response.ok || !body?.ok || !body.id) throw new Error(body?.error || "ارسال تصاویر انجام نشد. دوباره تلاش کنید.");
      if (!phoneToken) {
        try {
          sessionStorage.setItem(FACE_KEY, JSON.stringify({ id: body.id, status: body.status || "review", at: Date.now() }));
        } catch {
          /* storage blocked */
        }
      }
      stopCamera();
      setPhase("done");
    },
    [phoneToken, stopCamera],
  );

  const loopRef = useRef<(now: number) => void>(() => undefined);
  loopRef.current = (now: number) => {
    const video = videoRef.current;
    const detector = landmarkerRef.current;
    if (!video || !detector || video.readyState < 2 || busyRef.current) {
      rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
      return;
    }
    if (video.currentTime === lastVideoTime.current) {
      rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
      return;
    }
    lastVideoTime.current = video.currentTime;
    try {
      const result = detector.detectForVideo(video, now);
      const faces = result.faceLandmarks ?? [];
      const canvas = lightCanvas.current ?? document.createElement("canvas");
      lightCanvas.current = canvas;
      const bright = brightEnough(video, canvas);
      setLowLight((prev) => (prev === !bright ? prev : !bright));
      const current = POSE_ORDER[stepRef.current] ?? "right";
      if (faces.length !== 1 || !bright) {
        stableRef.current = { count: 0, since: 0 };
      } else {
        const yaw = signedPoseYaw(faces[0]);
        const aligned = yaw != null && poseAligned(current, yaw);
        if (aligned && yaw != null) {
          if (!stableRef.current.since) stableRef.current.since = now;
          stableRef.current.count += 1;
          if (stableRef.current.count >= STABLE_FRAMES && now - stableRef.current.since >= STABLE_MS && !busyRef.current) {
            busyRef.current = true;
            const jpeg = captureFrame(video);
            const shot: Shot = { step: current, jpeg, yaw: Math.round(yaw * 10000) / 10000 };
            const all = [...shotsRef.current, shot];
            shotsRef.current = all;
            setSaved(all.length);
            stableRef.current = { count: 0, since: 0 };
            if (stepRef.current < 2) {
              const next = stepRef.current + 1;
              stepRef.current = next;
              setStepIndex(next);
              const note = current === "right" ? "زاویهٔ راست ثبت شد؛ حالا روبه‌رو." : "زاویهٔ روبه‌رو ثبت شد؛ حالا سمت چپ.";
              setMessage(note);
              speak(COPY[POSE_ORDER[next]].fa);
              busyRef.current = false;
            } else {
              setMessage("هر سه زاویه ثبت شدند. در حال آماده‌سازی…");
              void upload(all).catch((caught) => {
                stopCamera();
                setError(caught instanceof Error ? caught.message : "ارسال تصاویر انجام نشد. دوباره تلاش کنید.");
                setPhase("error");
              });
            }
          }
        } else {
          stableRef.current = { count: 0, since: 0 };
        }
      }
    } catch {
      stableRef.current = { count: 0, since: 0 };
    }
    rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
  };

  useEffect(() => {
    try {
      if (sessionStorage.getItem(MUTE_KEY) === "1") setVoice(false);
    } catch {
      /* ignore */
    }
    let cancelled = false;
    const open = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("NO_CAMERA");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("NO_CAMERA");
        video.srcObject = stream;
        await video.play();
        const vision = (await import(/* @vite-ignore */ VISION_URL)) as {
          FaceLandmarker: { createFromOptions: (files: unknown, options: unknown) => Promise<Landmarker> };
          FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
        };
        const files = await vision.FilesetResolver.forVisionTasks(VISION_WASM);
        const localModel = new URL(housePath("/models/face_landmarker.task"), window.location.href).href;
        const remoteModel = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
        const optionsFor = (model: string, delegate: "GPU" | "CPU") => ({
          baseOptions: { modelAssetPath: model, delegate },
          runningMode: "VIDEO" as const,
          numFaces: 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
        let marker: Landmarker | null = null;
        for (const model of [localModel, remoteModel]) {
          try {
            marker = await vision.FaceLandmarker.createFromOptions(files, optionsFor(model, "GPU"));
            break;
          } catch {
            try {
              marker = await vision.FaceLandmarker.createFromOptions(files, optionsFor(model, "CPU"));
              break;
            } catch {
              marker = null;
            }
          }
        }
        if (!marker) throw new Error("NO_MODEL");
        if (cancelled) {
          marker.close?.();
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        landmarkerRef.current = marker;
        setPhase("align");
        setMessage(COPY.right.fa);
        speak(COPY.right.fa);
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
      } catch (caught) {
        if (cancelled) return;
        const name = caught instanceof DOMException ? caught.name : caught instanceof Error ? caught.message : "";
        setError(
          name === "NotAllowedError"
            ? "برای اسکن، اجازهٔ دسترسی دوربین را فعال کنید."
            : "دوربین یا مدل تشخیص چهره در دسترس نیست. از گوشی دارای دوربین استفاده کنید.",
        );
        setPhase("error");
      }
    };
    void open();
    return () => {
      cancelled = true;
      stopCamera();
      window.speechSynthesis?.cancel();
    };
  }, [speak, stopCamera]);

  const progress = phase === "done" || phase === "saving" ? 100 : (saved / 3) * 100;

  return (
    <main className="gh-face-page">
      <style>{STYLES}</style>
      <header className="gh-face-top">
        <button type="button" onClick={() => { stopCamera(); window.location.assign(housePath("/login?mode=up")); }} aria-label="Cancel">
          ×
        </button>
        <span>Goharon</span>
        <button
          type="button"
          className="gh-voice"
          aria-label="Toggle voice"
          onClick={() => {
            setVoice((value) => {
              const next = !value;
              try {
                sessionStorage.setItem(MUTE_KEY, next ? "0" : "1");
              } catch {
                /* ignore */
              }
              if (!next) window.speechSynthesis?.cancel();
              return next;
            });
          }}
        >
          {voice ? "🔊" : "🔇"}
        </button>
      </header>
      <section className="gh-camera-wrap">
        <video ref={videoRef} className="gh-video" playsInline muted autoPlay />
        <div className="gh-oval" />
        {phase === "align" ? (
          <div className="gh-overlay-guide">
            <HeadGuide step={step} />
            <strong>{COPY[step].fa}</strong>
            <small>{COPY[step].en}</small>
          </div>
        ) : null}
        {lowLight && phase === "align" ? (
          <div className="gh-warning">
            <div className="gh-pulse-icon">💡</div>
            <b>به مکان روشن‌تری بروید</b>
            <span>نور محیط برای اسکن کافی نیست.</span>
          </div>
        ) : null}
        {phase === "loading" || phase === "saving" ? (
          <div className="gh-loading">
            <div className="gh-spinner" />
            <b>{phase === "loading" ? "Preparing camera…" : "در حال آماده‌سازی…"}</b>
          </div>
        ) : null}
      </section>
      <section className="gh-status">
        {phase === "align" ? (
          <>
            <div className="gh-count">
              {stepIndex + 1} of 3 — {COPY[step].label}
            </div>
            <p>{message}</p>
            <small>صورت را در بیضی نگه دارید؛ ثبت تصویر خودکار انجام می‌شود.</small>
          </>
        ) : null}
        {phase === "done" ? (
          <>
            <h3>بررسی دوربین کامل شد</h3>
            <p>{phoneToken ? "سه زاویه ذخیره شد. به رایانه‌ای که در آن حساب می‌سازید برگردید." : "نتیجه به درخواست ثبت‌نام شما متصل شد."}</p>
            {phoneToken ? null : (
              <a className="gh-button" href={housePath("/login?mode=up")}>
                RETURN
              </a>
            )}
          </>
        ) : null}
        {phase === "error" ? (
          <>
            <h3>نیاز به اقدام</h3>
            <p>{error}</p>
            <button type="button" className="gh-button" onClick={() => window.location.reload()}>
              TRY AGAIN
            </button>
          </>
        ) : null}
        <div className="gh-progress">
          <i style={{ width: `${progress}%` }} />
        </div>
      </section>
    </main>
  );
}

const STYLES = `
.gh-face-page{min-height:calc(100dvh - 3.5rem);background:#fff;color:#252525;font-family:inherit;display:flex;flex-direction:column}
.gh-face-top{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;border-bottom:1px solid #eee}
.gh-face-top span{font-family:Georgia,serif;font-style:italic;font-size:26px}
.gh-face-top button{border:0;background:transparent;font-size:28px;color:#222;cursor:pointer}
.gh-face-top .gh-voice{font-size:20px}
.gh-camera-wrap{position:relative;width:min(100%,720px);margin:0 auto;background:#111;overflow:hidden;aspect-ratio:3/4;max-height:calc(100dvh - 280px)}
.gh-video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
.gh-oval{position:absolute;inset:10% 18%;border:2px solid rgba(255,255,255,.9);border-radius:50%;pointer-events:none;box-shadow:0 0 0 999px rgba(0,0,0,.05)}
.gh-overlay-guide{position:absolute;left:0;right:0;bottom:5%;display:flex;flex-direction:column;align-items:center;gap:6px;color:white;text-shadow:0 1px 5px #000;z-index:2}
.gh-overlay-guide strong{font-size:18px}
.gh-overlay-guide small{font-size:13px}
.gh-guide{width:110px;height:110px;position:relative;display:grid;place-items:center}
.gh-head-svg{width:100%;height:100%;overflow:visible}
.gh-head-svg path{fill:none;stroke:#fff;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.gh-head-turn{transform-origin:90px 95px;transition:transform .65s cubic-bezier(.2,.8,.2,1)}
.gh-direction{position:absolute;font-size:24px;top:44%;color:#fff;animation:gh-arrow 1s infinite alternate}
@keyframes gh-arrow{to{transform:translateX(7px)}}
.gh-warning,.gh-loading{position:absolute;inset:0;background:rgba(0,0,0,.68);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px;z-index:3}
.gh-warning span{font-size:14px}
.gh-pulse-icon{font-size:54px;animation:gh-light 4s infinite}
@keyframes gh-light{0%,75%{opacity:1;filter:drop-shadow(0 0 18px #ffe58a)}76%,100%{opacity:.35;filter:none}}
.gh-spinner{width:42px;height:42px;border:3px solid #ffffff55;border-top-color:#fff;border-radius:50%;animation:gh-spin .8s linear infinite}
@keyframes gh-spin{to{transform:rotate(360deg)}}
.gh-status{width:min(100% - 32px,650px);margin:18px auto 28px;text-align:center}
.gh-count{font-size:19px}
.gh-status p{font-size:16px;line-height:1.6}
.gh-status small{color:#777}
.gh-status h3{font-size:22px;font-weight:500;margin:0 0 8px}
.gh-progress{height:3px;background:#eee;margin-top:22px}
.gh-progress i{display:block;height:100%;background:#a10f2b;transition:width .35s}
.gh-button{display:inline-flex;margin-top:12px;padding:14px 28px;border:1px solid #222;background:white;letter-spacing:2px;color:#222;text-decoration:none;cursor:pointer}
@media(max-width:600px){
  .gh-camera-wrap{width:100%;height:calc(100dvh - 250px);min-height:390px;max-height:none;aspect-ratio:auto}
  .gh-oval{inset:8% 15%}
  .gh-status{margin:12px auto 18px}
}
`;
