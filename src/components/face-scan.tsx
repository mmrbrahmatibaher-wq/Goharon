import { useEffect, useRef, useState } from "react";
import { POSE_ORDER, poseHint, type FaceFrame, type Pose } from "@/lib/maison/face-check";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

const HUMAN_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.6/dist/human.esm.js";
const MODEL_BASE = "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.6/models/";
const FACE_KEY = "goharon.face.result";

type HumanFace = {
  age?: number;
  real?: number;
  rotation?: { angle?: { yaw?: number } };
};
type HumanResult = { face?: HumanFace[] };
type HumanInstance = {
  load: () => Promise<void>;
  detect: (input: HTMLVideoElement) => Promise<HumanResult>;
};

const STEP_TITLE: Record<Pose, string> = {
  right: "Turn your head to your right",
  front: "Look straight at the camera",
  left: "Turn your head to your left",
};

function housePath(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${prefix}${path}`;
}

async function openUserCamera(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 } },
    });
  } catch {
    return null;
  }
}

function frameDiff(video: HTMLVideoElement, scratch: HTMLCanvasElement, prev: Uint8ClampedArray | null): { diff: number; next: Uint8ClampedArray } {
  const w = 32;
  const h = 24;
  scratch.width = w;
  scratch.height = h;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx || video.videoWidth < 2) return { diff: 0, next: prev ?? new Uint8ClampedArray(w * h * 4) };
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  if (!prev || prev.length !== data.length) return { diff: 0, next: data };
  let acc = 0;
  for (let i = 0; i < data.length; i += 4) acc += Math.abs(data[i] - prev[i]);
  return { diff: acc / (w * h) / 255, next: data };
}

function shotJpeg(video: HTMLVideoElement): string {
  const canvas = document.createElement("canvas");
  const scale = 480 / video.videoWidth;
  canvas.width = 480;
  canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/**
 * Three-pose face check. Human (on-device) measures one face, yaw, antispoof
 * and age. A scan is kept only when the pure rules in face-check accept it.
 */
export function FaceScan({ phoneToken = "" }: { phoneToken?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<"boot" | "live" | "send" | "done" | "error">("boot");
  const [step, setStep] = useState(0);
  const [hint, setHint] = useState("Preparing the face check…");
  const [ready, setReady] = useState(false);
  const [shots, setShots] = useState<{ pose: Pose; jpeg: string }[]>([]);
  const [error, setError] = useState("");
  const live = useRef<FaceFrame | null>(null);
  const peakMotion = useRef(0);
  const stepRef = useRef(0);
  const peaksRef = useRef<number[]>([]);
  const takenRef = useRef<{ pose: Pose; jpeg: string; frame: FaceFrame }[]>([]);

  useEffect(() => {
    let dead = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const scratch = document.createElement("canvas");
    scratchRef.current = scratch;
    let prev: Uint8ClampedArray | null = null;
    let busy = false;

    const stop = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    void (async () => {
      stream = await openUserCamera();
      if (dead) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!stream || !videoRef.current) {
        if (!phoneToken) {
          window.location.assign(housePath("/login?mode=up&phone=face"));
          return;
        }
        setPhase("error");
        setError("This phone has no camera, so the face check cannot run here.");
        return;
      }
      videoRef.current.srcObject = stream;
      await videoRef.current.play().catch(() => undefined);
      let human: HumanInstance;
      try {
        const mod = (await import(/* @vite-ignore */ HUMAN_URL)) as {
          Human?: new (config: unknown) => HumanInstance;
          default?: new (config: unknown) => HumanInstance;
        };
        const Human = mod.Human ?? mod.default;
        if (!Human) throw new Error("missing");
        human = new Human({
          backend: "webgl",
          modelBasePath: MODEL_BASE,
          cacheModels: true,
          face: {
            enabled: true,
            detector: { rotation: true, maxDetected: 2, minConfidence: 0.4, return: true },
            mesh: { enabled: true },
            iris: { enabled: false },
            emotion: { enabled: false },
            description: { enabled: true },
            antispoof: { enabled: true },
            liveness: { enabled: false },
          },
          body: { enabled: false },
          hand: { enabled: false },
          object: { enabled: false },
          gesture: { enabled: false },
        });
        await human.load();
      } catch {
        if (!dead) {
          setPhase("error");
          setError("The face check could not load. Refresh the page and try again.");
        }
        return;
      }
      if (dead) return;
      setPhase("live");
      timer = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        const motion = frameDiff(video, scratch, prev);
        prev = motion.next;
        peaksRef.current.push(motion.diff);
        if (peaksRef.current.length > 12) peaksRef.current.shift();
        peakMotion.current = peaksRef.current.length ? Math.max(...peaksRef.current) : 0;
        if (busy) return;
        busy = true;
        void human.detect(video).then((result) => {
          if (dead) return;
          const faces = result.face ?? [];
          const face = faces[0];
          const frame: FaceFrame = {
            pose: POSE_ORDER[stepRef.current] ?? "right",
            yaw: Number(face?.rotation?.angle?.yaw ?? Number.NaN),
            real: Number(face?.real ?? Number.NaN),
            age: Number(face?.age ?? Number.NaN),
            faces: faces.length,
            motion: peakMotion.current,
          };
          live.current = frame;
          const guide = poseHint(frame);
          setHint(guide.message);
          setReady(guide.ready);
        }).catch(() => undefined).finally(() => {
          busy = false;
        });
      }, 180);
    })();

    return () => {
      dead = true;
      stop();
    };
  }, []);

  useEffect(() => {
    stepRef.current = step;
    peakMotion.current = 0;
    peaksRef.current = [];
    setReady(false);
  }, [step]);

  function capture() {
    const video = videoRef.current;
    const frame = live.current;
    const pose = POSE_ORDER[step];
    if (!video || !frame || !pose || !poseHint(frame).ready) return;
    const jpeg = shotJpeg(video);
    if (!jpeg.startsWith("data:image/jpeg")) {
      setError("The photograph could not be taken. Try again.");
      return;
    }
    const next = [...takenRef.current, { pose, jpeg, frame }];
    takenRef.current = next;
    setShots(next.map((shot) => ({ pose: shot.pose, jpeg: shot.jpeg })));
    if (next.length >= 3) {
      setPhase("send");
      void submit(next);
      return;
    }
    setStep(next.length);
    setHint(STEP_TITLE[POSE_ORDER[next.length] ?? "front"]);
  }

  async function submit(next: { pose: Pose; jpeg: string; frame: FaceFrame }[]) {
    setError("");
    try {
      const response = await fetch(housePath(phoneToken ? "/api/identity/face-link" : "/api/identity/face"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...(phoneToken ? { token: phoneToken } : {}),
          frames: next.map((shot) => ({
            pose: shot.pose,
            jpeg: shot.jpeg,
            yaw: shot.frame.yaw,
            real: shot.frame.real,
            age: shot.frame.age,
            faces: shot.frame.faces,
            motion: shot.frame.motion,
          })),
        }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; id?: string; human?: number; age?: number } | null;
      if (!response.ok || !body?.ok || !body.id) {
        setPhase("live");
        takenRef.current = [];
        setShots([]);
        setStep(0);
        setError(body?.error || "The face check was not accepted.");
        return;
      }
      if (phoneToken) {
        setPhase("done");
        setHint("The scans are saved. Return to the computer where you are creating the account.");
        return;
      }
      sessionStorage.setItem(FACE_KEY, JSON.stringify({ id: body.id, human: body.human, age: body.age, at: Date.now() }));
      setPhase("done");
      window.location.assign(housePath("/login?mode=up"));
    } catch {
      setPhase("live");
      takenRef.current = [];
      setShots([]);
      setStep(0);
      setError("The house could not be reached. Try the three scans again.");
    }
  }

  const pose = POSE_ORDER[step] ?? "right";

  return (
    <div className="mx-auto max-w-xl">
      <p className="text-center font-display text-3xl italic">Face check</p>
      <p className="mt-3 text-center text-sm leading-6 text-neutral-600">
        Three scans: your right side, then straight on, then your left side. Accepted only when the face looks like a live person at 85% or more and 18 or older.
      </p>
      <p className="mt-2 text-center text-[11px] leading-5 text-neutral-500">
        The score is measured on this device. The house still reviews the photographs before the account is opened.
      </p>
      {phase === "done" && phoneToken ? (
        <p className="mt-6 text-center text-sm leading-6">The scans are saved. Return to the computer where you are creating the account. They will appear on that page.</p>
      ) : (
      <>
      <div className="relative mt-6 overflow-hidden bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="aspect-[3/4] w-full scale-x-[-1] object-cover" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className={`h-[68%] w-[58%] rounded-[50%] border-2 ${ready ? "border-[#b49a62]" : "border-white/80"}`} />
        </div>
      </div>
      <p className="mt-4 text-center text-sm">
        {phase === "send" ? "Checking the three scans…" : phase === "error" ? error : `${step + 1} of 3 — ${STEP_TITLE[pose]}`}
      </p>
      {phase === "live" ? <p className="mt-1 text-center text-sm text-neutral-600">{hint}</p> : null}
      {error && phase !== "error" ? <p className="mt-2 text-center text-sm text-wine">{error}</p> : null}
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        {shots.map((shot) => (
          <img key={shot.pose} src={shot.jpeg} alt="" className="h-16 w-12 scale-x-[-1] object-cover" />
        ))}
      </div>
      <div className="mt-6 flex justify-center gap-3">
        {phase === "live" ? (
          <button type="button" disabled={!ready} onClick={capture} className="bg-black px-8 py-3 text-[11px] uppercase tracking-[0.18em] text-white disabled:opacity-40">
            Hold this pose
          </button>
        ) : null}
        <a href={housePath("/login?mode=up")} className="border border-black px-8 py-3 text-[11px] uppercase tracking-[0.18em]">
          Cancel
        </a>
      </div>
      </>
      )}
    </div>
  );
}
