/**
 * Pure face-check rules. The browser measures yaw from the face outline,
 * a live-person score, and age from the age network on the straight-on face.
 * This module decides whether those three scans are a live adult.
 * It does not invent a score and it is not a government identity check.
 */
export const HUMAN_MIN = 0.85;
export const AGE_MIN = 18;
export const MOTION_MIN = 0.012;
/** Straight at the camera, in degrees. */
export const FRONT_YAW = 12;
/** A real profile, not a slight turn. Degrees. */
export const PROFILE_YAW = 40;

export type Pose = "right" | "front" | "left";
export const POSE_ORDER: readonly Pose[] = ["right", "front", "left"];

export const HEAD_TURN = ["right", "threeRight", "front", "threeLeft", "left"] as const;
export type HeadView = (typeof HEAD_TURN)[number];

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

/**
 * Yaw from the nose sitting between the two sides of the face.
 * Index 1 is the nose tip, 234 the subject's right side, 454 the left side.
 * Positive means the subject turned to their left. Degrees.
 */
export function yawFromLandmarks(points: readonly { x: number; y: number }[]): number {
  const nose = points[1];
  const rightSide = points[234];
  const leftSide = points[454];
  if (!nose || !rightSide || !leftSide) return Number.NaN;
  const span = leftSide.x - rightSide.x;
  if (!Number.isFinite(span) || Math.abs(span) < 1e-4) return Number.NaN;
  const frac = (nose.x - rightSide.x) / span;
  if (!Number.isFinite(frac)) return Number.NaN;
  return Math.max(-90, Math.min(90, (frac - 0.5) * 160));
}

export function poseMatches(pose: Pose, yaw: number): boolean {
  const deg = yawDegrees(yaw);
  if (!Number.isFinite(deg)) return false;
  if (pose === "front") return Math.abs(deg) <= FRONT_YAW;
  if (pose === "right") return deg <= -PROFILE_YAW;
  return deg >= PROFILE_YAW;
}

/** Icon views from one scan to the next: profile, three-quarter, then front, and back out. */
export function poseBridge(from: Pose, to: Pose): HeadView[] {
  const index = (pose: Pose) => (pose === "right" ? 0 : pose === "front" ? 2 : 4);
  const start = index(from);
  const end = index(to);
  if (start === end) return [HEAD_TURN[start]];
  const step = start < end ? 1 : -1;
  const views: HeadView[] = [];
  for (let i = start; i !== end; i += step) views.push(HEAD_TURN[i]);
  views.push(HEAD_TURN[end]);
  return views;
}

export function frameAccepted(frame: FaceFrame): string | null {
  if (frame.faces !== 1) return "Look at the camera alone. One face only.";
  if (!Number.isFinite(frame.real) || frame.real > 1) return "The face could not be scored. Try again in even light.";
  if (frame.motion < MOTION_MIN) return "Move slightly, then hold. A still photo is not accepted.";
  if (!poseMatches(frame.pose, frame.yaw)) return "Turn your head to the mark.";
  if (frame.real < HUMAN_MIN) return "This does not look like a live person. Remove any mask or photo.";
  if (frame.pose === "front") {
    if (!Number.isFinite(frame.age) || frame.age < 1 || frame.age > 80) return "The age could not be read from this face.";
    if (frame.age < AGE_MIN) return "The face does not look 18 or older.";
  }
  return null;
}

export function poseHint(frame: FaceFrame): { ready: boolean; message: string } {
  if (frame.faces <= 0) return { ready: false, message: "No face in the frame. Look at the camera." };
  if (frame.faces > 1) return { ready: false, message: "Only one person should be in the frame." };
  const deg = yawDegrees(frame.yaw);
  if (!poseMatches(frame.pose, frame.yaw)) {
    if (frame.pose === "front") return { ready: false, message: "Look straight at the camera." };
    const toward = frame.pose === "right" ? "right" : "left";
    const wrongWay = frame.pose === "right" ? Number.isFinite(deg) && deg > 8 : Number.isFinite(deg) && deg < -8;
    if (wrongWay) return { ready: false, message: `Turn the other way — to your ${toward}.` };
    if (Number.isFinite(deg) && Math.abs(deg) >= 18) {
      return { ready: false, message: `A little further to your ${toward}, until your ear faces the camera.` };
    }
    return { ready: false, message: `Turn your head to your ${toward}.` };
  }
  const reason = frameAccepted(frame);
  if (!reason) return { ready: true, message: "Hold still." };
  return { ready: false, message: reason };
}

/** Expected age. Class 0 weighs 0.25 and classes 1–80 weigh their year. */
export function ageFromProbabilities(probabilities: ArrayLike<number>): { age: number; mass: number } | null {
  if (probabilities.length !== 81) return null;
  let expectation = 0;
  for (let i = 0; i < 81; i += 1) {
    const p = Number(probabilities[i]);
    if (!Number.isFinite(p) || p < 0) return null;
    expectation += (i === 0 ? 0.25 : i) * p;
  }
  if (!Number.isFinite(expectation) || expectation < 0.5 || expectation > 80) return null;
  const center = Math.round(expectation);
  let mass = 0;
  for (let i = Math.max(0, center - 3); i <= Math.min(80, center + 3); i += 1) mass += Number(probabilities[i]);
  if (mass < 0.4) return null;
  return { age: Math.round(expectation * 10) / 10, mass };
}

/** Glasses: the eye line is darker than the brow and has a hard frame edge. */
export function glassesLikely(sample: { eye: number; brow: number; edge: number }): boolean {
  if (!(sample.brow > 12) || !Number.isFinite(sample.eye) || !Number.isFinite(sample.edge)) return false;
  return sample.eye < sample.brow * 0.72 && sample.edge > 26;
}

export function trioAccepted(frames: FaceFrame[]): { ok: true; human: number; age: number } | { ok: false; error: string } {
  if (frames.length !== 3 || frames.some((frame, index) => frame.pose !== POSE_ORDER[index])) {
    return { ok: false, error: "Three scans are required: right side, front, then left side." };
  }
  for (const frame of frames) {
    const reason = frameAccepted(frame);
    if (reason) return { ok: false, error: reason };
  }
  const front = frames.find((frame) => frame.pose === "front") ?? frames[1];
  if (!Number.isFinite(front.age)) return { ok: false, error: "The age could not be read from the straight-on face." };
  const others = frames.filter((frame) => frame.pose !== "front" && Number.isFinite(frame.age));
  if (others.some((frame) => Math.abs(frame.age - front.age) > 16)) {
    return { ok: false, error: "The three scans do not look like the same age. Try again in even light." };
  }
  const human = Math.min(...frames.map((frame) => frame.real));
  const age = front.age;
  if (human < HUMAN_MIN || age < AGE_MIN) return { ok: false, error: "The face check was not accepted." };
  return { ok: true, human: Math.round(human * 1000) / 1000, age: Math.round(age * 10) / 10 };
}

/** Still-image pose guide. Degrees from the face matrix. Not a live-person or age score. */
export const RIGHT_YAW_SIGN = -1;
export const SIDE_MIN_DEG = 13;
export const SIDE_MAX_DEG = 52;
export const FRONT_MAX_DEG = 12;

export type FacePoint = { x: number; y: number };
export type PoseDirection = "aligned" | "wrong" | "too-far" | "turn" | "center";

export function yawDegreesFromMatrix(data: ArrayLike<number> | null | undefined): number | null {
  if (!data || data.length < 16) return null;
  const yaw = (Math.atan2(Number(data[8]), Number(data[10])) * 180) / Math.PI;
  return Number.isFinite(yaw) ? yaw : null;
}

export function yawDegreesFromLandmarks(landmarks: readonly FacePoint[]): number {
  const nose = landmarks[1];
  const cheekA = landmarks[234];
  const cheekB = landmarks[454];
  if (!nose || !cheekA || !cheekB) return 0;
  const faceWidth = Math.max(0.001, Math.abs(cheekB.x - cheekA.x));
  const cheekMid = (cheekA.x + cheekB.x) / 2;
  return (Math.atan((((nose.x - cheekMid) / faceWidth) * 2.2)) * 180) / Math.PI;
}

export function readYawDegrees(matrix: ArrayLike<number> | null | undefined, landmarks: readonly FacePoint[]): number {
  return yawDegreesFromMatrix(matrix) ?? yawDegreesFromLandmarks(landmarks);
}

/** Subject-relative degrees: positive means the person turned to their right. */
export function signedPoseDirection(step: Pose, signed: number): PoseDirection {
  if (!Number.isFinite(signed)) return "turn";
  if (step === "right") {
    if (signed >= SIDE_MIN_DEG && signed <= SIDE_MAX_DEG) return "aligned";
    if (signed < -SIDE_MIN_DEG) return "wrong";
    if (signed > SIDE_MAX_DEG) return "too-far";
    return "turn";
  }
  if (step === "left") {
    if (signed <= -SIDE_MIN_DEG && signed >= -SIDE_MAX_DEG) return "aligned";
    if (signed > SIDE_MIN_DEG) return "wrong";
    if (signed < -SIDE_MAX_DEG) return "too-far";
    return "turn";
  }
  if (Math.abs(signed) <= FRONT_MAX_DEG) return "aligned";
  return "center";
}

export function poseDirection(step: Pose, yaw: number): PoseDirection {
  return signedPoseDirection(step, yaw * RIGHT_YAW_SIGN);
}

/** 0 right profile, 1 right three-quarter, 2 front, 3 left three-quarter, 4 left profile. */
export function guidePoseIndex(step: Pose, yaw: number): number {
  const signed = yaw * RIGHT_YAW_SIGN;
  if (step === "front") return 2;
  if (step === "right") return signed >= SIDE_MIN_DEG ? 1 : 0;
  if (signed > -SIDE_MIN_DEG) return 2;
  return Math.abs(signed) < 30 ? 3 : 4;
}

export function poseAligned(step: Pose, signed: number): boolean {
  return signedPoseDirection(step, signed) === "aligned";
}

export function anglesConsistent(yaws: { right: number; front: number; left: number }): string | null {
  if (![yaws.right, yaws.front, yaws.left].every((value) => Number.isFinite(value))) {
    return "Could not validate the head angle. Please retry.";
  }
  if (yaws.right * yaws.left >= 0) {
    return "The two side images appear to show the same direction. Please retake the side scans.";
  }
  if (!poseAligned("front", yaws.front)) return "The front image is not facing the camera. Please retake it.";
  if (!poseAligned("right", yaws.right)) return "The right-side image needs a clearer angle. Please retry.";
  if (!poseAligned("left", yaws.left)) return "The left-side image needs a clearer angle. Please retry.";
  return null;
}
