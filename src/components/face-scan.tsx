import { useCallback, useEffect, useRef, useState } from "react";
import {
  POSE_ORDER,
  RIGHT_YAW_SIGN,
  guidePoseIndex,
  poseDirection,
  readYawDegrees,
  type Pose,
} from "@/lib/maison/face-check";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

const VISION_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs";
const VISION_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const FACE_KEY = "goharon.face.result";
const MUTE_KEY = "goharon.face.mute";
const STABLE_MS = 900;
const STABLE_FRAMES = 14;

type Phase = "loading" | "align" | "saving" | "done" | "error";
type Landmark = { x: number; y: number };
type Matrix = { data?: ArrayLike<number> };
type ScanResult = { faceLandmarks?: Landmark[][]; facialTransformationMatrixes?: Matrix[] };
type Landmarker = { detectForVideo: (video: HTMLVideoElement, timestamp: number) => ScanResult; close?: () => void };
type Shot = { step: Pose; jpeg: string; yaw: number };

const STEP_LABEL: Record<Pose, string> = { right: "Right side", front: "Front", left: "Left side" };
const STEP_PROMPT: Record<Pose, string> = {
  right: "Turn your head slightly to your right.",
  front: "Now look straight at the camera.",
  left: "Turn your head slightly to your left.",
};

function housePath(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${prefix}${path}`;
}

function frameIsBright(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || video.videoWidth < 2) return false;
  context.drawImage(video, 0, 0, 48, 48);
  const pixels = context.getImageData(0, 0, 48, 48).data;
  let brightness = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    brightness += pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
  }
  return brightness / (pixels.length / 4) > 48;
}

function faceBox(landmarks: readonly Landmark[]) {
  let left = 1;
  let right = 0;
  let top = 1;
  let bottom = 0;
  for (const point of landmarks) {
    if (point.x < left) left = point.x;
    if (point.x > right) right = point.x;
    if (point.y < top) top = point.y;
    if (point.y > bottom) bottom = point.y;
  }
  return { left, right, top, bottom };
}

function frameFits(landmarks: readonly Landmark[]) {
  const box = faceBox(landmarks);
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const centerX = (box.left + box.right) / 2;
  const centerY = (box.top + box.bottom) / 2;
  return {
    centered: Math.abs(centerX - 0.5) < 0.2 && Math.abs(centerY - 0.49) < 0.24,
    sizeOk: width > 0.17 && width < 0.83 && height > 0.2,
  };
}

function captureFrame(video: HTMLVideoElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = Math.max(1, Math.round((960 * video.videoHeight) / video.videoWidth));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Could not capture the camera frame.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.92).replace(/^data:image\/jpeg;base64,/i, "");
}

function HeadGuide({ pose, direction }: { pose: number; direction: "left" | "right" | "none" }) {
  const src = housePath(`/face/poses/head-pose-${pose + 1}.png`);
  return (
    <div className="gh-head-badge" aria-hidden="true">
      <img key={pose} className="gh-head-pose" src={src} alt="" />
      {direction !== "none" ? (
        <span className={`gh-guide-arrow ${direction}`}>{direction === "right" ? "→" : "←"}</span>
      ) : null}
    </div>
  );
}

/**
 * Three still angles, then the photos are saved. The stills are not a
 * live-person score and they do not estimate age. Glasses and hat models
 * are not installed, so those prompts stay off instead of blocking the scan.
 */
export function FaceScan({ phoneToken = "" }: { phoneToken?: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<Landmarker | null>(null);
  const rafRef = useRef(0);
  const busyRef = useRef(false);
  const stableRef = useRef({ count: 0, since: 0 });
  const stepRef = useRef(0);
  const shotsRef = useRef<Shot[]>([]);
  const voiceRef = useRef(true);
  const lightCanvas = useRef<HTMLCanvasElement | null>(null);
  const lastVideoTime = useRef(-1);
  const lastMessage = useRef("");

  const [phase, setPhase] = useState<Phase>("loading");
  const [stepIndex, setStepIndex] = useState(0);
  const [voice, setVoice] = useState(true);
  const [message, setMessage] = useState("Preparing your camera…");
  const [error, setError] = useState("");
  const [lowLight, setLowLight] = useState(false);
  const [poseIcon, setPoseIcon] = useState(0);
  const [saved, setSaved] = useState(0);
  voiceRef.current = voice;
  const step = POSE_ORDER[stepIndex] ?? "right";

  const speak = useCallback((text: string) => {
    if (!voiceRef.current || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 0.94;
    utter.pitch = 1.02;
    const match = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith("en"));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  }, []);
  const speakRef = useRef(speak);
  speakRef.current = speak;

  const announce = useCallback((text: string) => {
    if (text === lastMessage.current) return;
    lastMessage.current = text;
    setMessage(text);
    speakRef.current(text);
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
      setMessage("All three angles captured. Saving the photographs…");
      const frames = shots.map((shot) => ({ pose: shot.step, jpeg: shot.jpeg, yaw: shot.yaw, faces: 1 }));
      const response = await fetch(housePath(phoneToken ? "/api/identity/face-link" : "/api/identity/face"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(phoneToken ? { token: phoneToken, frames } : { frames }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; id?: string; status?: string; error?: string } | null;
      if (!response.ok || !body?.ok || !body.id) throw new Error(body?.error || "We could not save the face angles. Please try again.");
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
      const canvas = lightCanvas.current ?? document.createElement("canvas");
      lightCanvas.current = canvas;
      const bright = frameIsBright(video, canvas);
      setLowLight((prev) => (prev === !bright ? prev : !bright));
      if (!bright) {
        stableRef.current = { count: 0, since: 0 };
        announce("Move to a brighter location.");
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
        return;
      }
      const result = detector.detectForVideo(video, now);
      const faces = result.faceLandmarks ?? [];
      if (faces.length !== 1) {
        stableRef.current = { count: 0, since: 0 };
        announce(faces.length > 1 ? "Only one person should be in the camera view." : "Position your face inside the oval.");
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
        return;
      }
      const landmarks = faces[0];
      const fit = frameFits(landmarks);
      if (!fit.centered) {
        stableRef.current = { count: 0, since: 0 };
        announce("Move your face to the center of the oval.");
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
        return;
      }
      if (!fit.sizeOk) {
        stableRef.current = { count: 0, since: 0 };
        announce("Move a little closer to the camera.");
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
        return;
      }
      const current = POSE_ORDER[stepRef.current] ?? "right";
      const yaw = readYawDegrees(result.facialTransformationMatrixes?.[0]?.data, landmarks);
      const direction = poseDirection(current, yaw);
      const icon = guidePoseIndex(current, yaw);
      const signed = yaw * RIGHT_YAW_SIGN;
      setPoseIcon((prev) => (prev === icon ? prev : icon));
      if (direction === "aligned") {
        if (!stableRef.current.since) stableRef.current.since = now;
        stableRef.current.count += 1;
        announce("Hold still. Capturing automatically…");
        if (stableRef.current.count >= STABLE_FRAMES && now - stableRef.current.since >= STABLE_MS && !busyRef.current) {
          busyRef.current = true;
          const jpeg = captureFrame(video);
          const shot: Shot = { step: current, jpeg, yaw: Math.round(signed * 10) / 10 };
          const all = [...shotsRef.current.filter((item) => item.step !== current), shot];
          shotsRef.current = all;
          setSaved(all.length);
          stableRef.current = { count: 0, since: 0 };
          if (stepRef.current < 2) {
            const next = stepRef.current + 1;
            const nextStep = POSE_ORDER[next];
            stepRef.current = next;
            setStepIndex(next);
            setPoseIcon(2);
            const note = `${STEP_LABEL[current]} captured. ${STEP_PROMPT[nextStep]}`;
            lastMessage.current = note;
            setMessage(note);
            speakRef.current(note);
            busyRef.current = false;
          } else {
            const note = "All three angles captured. Saving the photographs…";
            lastMessage.current = note;
            setMessage(note);
            speakRef.current("All three angles captured.");
            void upload(all).catch((caught) => {
              stopCamera();
              setError(caught instanceof Error ? caught.message : "We could not save the face angles. Please try again.");
              setPhase("error");
            });
          }
        }
      } else {
        stableRef.current = { count: 0, since: 0 };
        let prompt = STEP_PROMPT[current];
        if (direction === "wrong") {
          prompt = current === "right" ? "That is the wrong direction. Turn to your right." : "That is the wrong direction. Turn to your left.";
        } else if (direction === "too-far") {
          prompt = "Turn slightly back toward the camera.";
        } else if (direction === "center") {
          prompt = "Look straight at the camera and keep your head level.";
        }
        announce(prompt);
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
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("CAMERA_UNAVAILABLE");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("CAMERA_UNAVAILABLE");
        video.srcObject = stream;
        await video.play();
        const vision = (await import(/* @vite-ignore */ VISION_URL)) as {
          FaceLandmarker: { createFromOptions: (files: unknown, options: unknown) => Promise<Landmarker> };
          FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
        };
        const files = await vision.FilesetResolver.forVisionTasks(VISION_WASM);
        const localModel = new URL(housePath("/models/face_landmarker.task"), window.location.href).href;
        const remoteModel =
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
        const optionsFor = (model: string, delegate: "GPU" | "CPU") => ({
          baseOptions: { modelAssetPath: model, delegate },
          runningMode: "VIDEO" as const,
          numFaces: 1,
          outputFacialTransformationMatrixes: true,
          outputFaceBlendshapes: false,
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
        lastMessage.current = "Position your face inside the oval.";
        setMessage("Position your face inside the oval.");
        speakRef.current("Position your face inside the oval.");
        rafRef.current = requestAnimationFrame((t) => loopRef.current(t));
      } catch (caught) {
        if (cancelled) return;
        const name = caught instanceof DOMException ? caught.name : caught instanceof Error ? caught.message : "";
        setError(
          name === "NotAllowedError"
            ? "Please allow camera access to continue."
            : "The camera could not be started. Please check your camera and try again.",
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
  }, [stopCamera]);

  const direction = step === "right" ? "right" : step === "left" ? "left" : "none";
  const progress = phase === "done" || phase === "saving" ? 100 : Math.round((saved / 3) * 100);
  const leave = () => {
    stopCamera();
    window.location.assign(housePath("/login?mode=up"));
  };

  return (
    <main className="gh-face-page">
      <style>{STYLES}</style>
      <section className="gh-camera-wrap">
        <video ref={videoRef} className="gh-video" playsInline muted autoPlay />
        {phase === "align" ? <div className="gh-face-oval" aria-hidden="true" /> : null}
        {phase === "align" ? <HeadGuide pose={poseIcon} direction={direction} /> : null}
        {lowLight && phase === "align" ? (
          <div className="gh-camera-overlay">
            <div className="gh-overlay-icon gh-lamp">💡</div>
            <strong>Move to a brighter location</strong>
            <span>The camera needs more light to scan your face.</span>
          </div>
        ) : null}
        {phase === "loading" || phase === "saving" ? (
          <div className="gh-camera-overlay">
            <div className="gh-spinner" />
            <strong>{phase === "loading" ? "Preparing your camera…" : "Saving the three angles…"}</strong>
            <span>{phase === "saving" ? "Your three face angles have been captured." : "Please keep this page open."}</span>
          </div>
        ) : null}
        {phase === "done" ? (
          <div className="gh-camera-overlay gh-result-overlay">
            <div className="gh-result-mark">✓</div>
            <strong>Three face angles saved</strong>
            <span>
              {phoneToken
                ? "Return to the computer where you are creating the account."
                : "These photographs are not a live-person score. The house will review the images."}
            </span>
          </div>
        ) : null}
        {phase === "error" ? (
          <div className="gh-camera-overlay">
            <div className="gh-result-mark">!</div>
            <strong>Camera verification could not continue</strong>
            <span>{error}</span>
          </div>
        ) : null}
      </section>
      <section className="gh-status-panel">
        {phase === "loading" ? <p className="gh-main-message">Preparing your camera…</p> : null}
        {phase === "align" ? (
          <>
            <div className="gh-step-title">
              {stepIndex + 1} of 3 — {STEP_LABEL[step]}
            </div>
            <p className="gh-main-message">{message}</p>
            <small>Keep your face inside the oval. The camera will capture each angle automatically.</small>
          </>
        ) : null}
        {phase === "saving" ? (
          <>
            <div className="gh-step-title">3 of 3 — Complete</div>
            <p className="gh-main-message">Saving the three angles…</p>
          </>
        ) : null}
        {phase === "done" ? (
          <>
            <div className="gh-step-title">Angles saved</div>
            <p className="gh-main-message">
              {phoneToken ? "The scans are saved on this link." : "The three angles are attached to this account request."}
            </p>
          </>
        ) : null}
        {phase === "error" ? (
          <>
            <div className="gh-step-title">Action required</div>
            <p className="gh-main-message">{error}</p>
          </>
        ) : null}
        <div className="gh-progress-track">
          <span style={{ width: `${progress}%` }} />
        </div>
        <div className="gh-status-actions">
          <button
            type="button"
            className="gh-voice-toggle"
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
            {voice ? "SOUND ON" : "SOUND OFF"}
          </button>
          {phase === "error" ? (
            <button type="button" className="gh-cancel-button" onClick={() => window.location.reload()}>
              TRY AGAIN
            </button>
          ) : (
            <button type="button" className="gh-cancel-button" onClick={leave}>
              {phase === "done" ? "CLOSE" : "CANCEL"}
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

const STYLES = `
.gh-face-page{min-height:calc(100dvh - 3.5rem);background:#fff;color:#262626;display:flex;flex-direction:column;font-family:inherit}
.gh-camera-wrap{position:relative;width:min(calc(100vw - 52px),680px);height:min(66dvh,850px);min-height:430px;margin:0 auto;background:#161616;overflow:hidden;isolation:isolate}
.gh-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1);background:#111}
.gh-face-oval{position:absolute;z-index:2;left:20%;right:20%;top:12%;bottom:12%;border:2.5px solid rgba(255,255,255,.92);border-radius:50%;box-shadow:0 0 0 999px rgba(0,0,0,.035);pointer-events:none}
.gh-head-badge{position:absolute;z-index:4;top:3%;left:3.5%;width:clamp(104px,22vw,150px);aspect-ratio:1;border-radius:50%;background:#fff;display:grid;place-items:center;overflow:visible;box-shadow:0 2px 14px rgba(0,0,0,.08)}
.gh-head-pose{width:86%;height:86%;object-fit:contain;transform-origin:50% 52%;animation:gh-head-in .52s cubic-bezier(.22,1,.36,1) both}
@keyframes gh-head-in{0%{opacity:0;transform:translateX(10px) scale(.92) rotate(-3deg);filter:blur(2px)}55%{opacity:1;transform:translateX(-2px) scale(1.015) rotate(1deg);filter:blur(0)}100%{opacity:1;transform:none;filter:blur(0)}}
.gh-guide-arrow{position:absolute;top:42%;font-size:32px;color:#222;line-height:1;animation:gh-arrow-move .8s ease-in-out infinite alternate}
.gh-guide-arrow.right{right:-2px}
.gh-guide-arrow.left{left:-2px}
@keyframes gh-arrow-move{from{transform:translateX(0);opacity:.68}to{transform:translateX(8px);opacity:1}}
.gh-camera-overlay{position:absolute;z-index:8;inset:0;background:rgba(0,0,0,.68);color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:12px;padding:28px}
.gh-camera-overlay strong{font-size:clamp(19px,3vw,25px);font-weight:500}
.gh-camera-overlay span{max-width:440px;font-size:15px;line-height:1.55}
.gh-overlay-icon{font-size:58px;line-height:1}
.gh-lamp{animation:gh-lamp-pulse 4s infinite}
@keyframes gh-lamp-pulse{0%,74%{opacity:1;filter:drop-shadow(0 0 22px #ffe58a)}75%,99%{opacity:.34;filter:none}100%{opacity:1;filter:drop-shadow(0 0 22px #ffe58a)}}
.gh-spinner{width:46px;height:46px;border:3px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:gh-spin .8s linear infinite}
@keyframes gh-spin{to{transform:rotate(360deg)}}
.gh-result-mark{width:64px;height:64px;display:grid;place-items:center;border:2px solid rgba(255,255,255,.9);border-radius:50%;font-size:38px}
.gh-status-panel{width:min(calc(100% - 32px),650px);margin:24px auto 30px;text-align:center;display:flex;flex-direction:column;align-items:center}
.gh-step-title{font-size:20px;font-weight:500}
.gh-main-message{margin:14px 0 6px;font-size:clamp(17px,2.4vw,21px);line-height:1.55;color:#626262}
.gh-status-panel small{display:block;color:#888;font-size:14px;line-height:1.5}
.gh-progress-track{width:100%;height:3px;margin-top:22px;background:#ededed;overflow:hidden}
.gh-progress-track span{display:block;height:100%;background:#a80f2d;transition:width .5s ease}
.gh-status-actions{width:100%;display:flex;justify-content:center;align-items:center;gap:22px;margin-top:22px}
.gh-cancel-button{min-width:205px;min-height:58px;background:#fff;border:1.5px solid #171717;color:#151515;font-size:16px;letter-spacing:3px;cursor:pointer}
.gh-voice-toggle{border:0;background:transparent;color:#555;padding:12px;letter-spacing:1.5px;font-size:12px;cursor:pointer}
@media(max-width:600px){
  .gh-camera-wrap{width:calc(100vw - 52px);height:min(64dvh,780px);min-height:390px}
  .gh-face-oval{left:19%;right:19%}
  .gh-status-panel{margin:18px auto 24px}
  .gh-cancel-button{min-width:190px;min-height:54px}
}
`;
