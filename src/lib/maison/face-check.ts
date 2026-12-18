/**
 * Pure face-check rules. The browser model measures yaw, antispoof and age.
 * This module decides whether those three scans are a live adult. It does not
 * invent a score and it is not a government identity check.
 */
export const HUMAN_MIN = 0.85;
export const AGE_MIN = 18;
export const MOTION_MIN = 0.012;

export type Pose = "right" | "front" | "left";
export const POSE_ORDER: readonly Pose[] = ["right", "front", "left"];

export type FaceFrame = {
  pose: Pose;
  /** Model yaw. Radians, or degrees when the absolute value is already above 3.2. */
  yaw: number;
  /** Antispoof score, 0 to 1. */
  real: number;
  age: number;
  faces: number;
  /** Peak frame difference while the person moved into the pose. */
  motion: number;
};

/** Positive yaw: the subject turned to their left. */
export function yawDegrees(yaw: number): number {
  if (!Number.isFinite(yaw)) return Number.NaN;
  return Math.abs(yaw) > 3.2 ? yaw : (yaw * 180) / Math.PI;
}

export function poseMatches(pose: Pose, yaw: number): boolean {
  const deg = yawDegrees(yaw);
  if (!Number.isFinite(deg)) return false;
  if (pose === "front") return Math.abs(deg) <= 14;
  if (pose === "right") return deg <= -20;
  return deg >= 20;
}

export function frameAccepted(frame: FaceFrame): string | null {
  if (frame.faces !== 1) return "Look at the camera alone. One face only.";
  if (!Number.isFinite(frame.real) || frame.real > 1) return "The face could not be scored. Try again in even light.";
  if (!Number.isFinite(frame.age) || frame.age < 1 || frame.age > 100) return "The age could not be read from this face.";
  if (frame.motion < MOTION_MIN) return "Move slightly, then hold. A still photo is not accepted.";
  if (!poseMatches(frame.pose, frame.yaw)) return "Turn your head to the mark.";
  if (frame.real < HUMAN_MIN) return "This does not look like a live person. Remove any mask or photo.";
  if (frame.age < AGE_MIN) return "The face does not look 18 or older.";
  return null;
}

export function poseHint(frame: FaceFrame): { ready: boolean; message: string } {
  if (frame.faces <= 0) return { ready: false, message: "No face in the frame. Look at the camera." };
  if (frame.faces > 1) return { ready: false, message: "Only one person should be in the frame." };
  const deg = yawDegrees(frame.yaw);
  if (!poseMatches(frame.pose, frame.yaw)) {
    if (frame.pose === "front") return { ready: false, message: "Look straight at the camera." };
    if (frame.pose === "right") {
      return {
        ready: false,
        message: Number.isFinite(deg) && deg > 8 ? "Turn the other way — to your right." : "Turn a little more to your right.",
      };
    }
    return {
      ready: false,
      message: Number.isFinite(deg) && deg < -8 ? "Turn the other way — to your left." : "Turn a little more to your left.",
    };
  }
  const reason = frameAccepted(frame);
  if (!reason) return { ready: true, message: "Hold still. This pose is accepted." };
  return { ready: false, message: reason };
}

export function trioAccepted(frames: FaceFrame[]): { ok: true; human: number; age: number } | { ok: false; error: string } {
  if (frames.length !== 3 || frames.some((frame, index) => frame.pose !== POSE_ORDER[index])) {
    return { ok: false, error: "Three scans are required: right side, front, then left side." };
  }
  for (const frame of frames) {
    const reason = frameAccepted(frame);
    if (reason) return { ok: false, error: reason };
  }
  const ages = frames.map((frame) => frame.age);
  if (Math.max(...ages) - Math.min(...ages) > 12) {
    return { ok: false, error: "The three scans do not look like the same age. Try again in even light." };
  }
  const human = Math.min(...frames.map((frame) => frame.real));
  const age = ages.reduce((sum, value) => sum + value, 0) / ages.length;
  if (human < HUMAN_MIN || age < AGE_MIN) return { ok: false, error: "The face check was not accepted." };
  return { ok: true, human: Math.round(human * 1000) / 1000, age: Math.round(age * 10) / 10 };
}
