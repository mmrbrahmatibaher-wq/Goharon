import { describe, expect, it } from "vitest";
import {
  ageFromProbabilities,
  anglesConsistent,
  guidePoseIndex,
  poseAligned,
  poseDirection,
  readYawDegrees,
  frameAccepted,
  glassesLikely,
  poseBridge,
  poseMatches,
  trioAccepted,
  yawDegrees,
  yawFromLandmarks,
  type FaceFrame,
} from "@/lib/maison/face-check";
import { laplacianVariance } from "@/lib/maison/document-scan";

function frame(over: Partial<FaceFrame> = {}): FaceFrame {
  return { pose: "front", yaw: 0, real: 0.91, age: 34, faces: 1, motion: 0.04, ...over };
}

function outline(noseX: number): { x: number; y: number }[] {
  const points = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
  points[1] = { x: noseX, y: 0.55 };
  points[234] = { x: 0.2, y: 0.5 };
  points[454] = { x: 0.8, y: 0.5 };
  return points;
}

describe("face check", () => {
  it("treats large numbers as degrees and small ones as radians", () => {
    expect(yawDegrees(Math.PI / 2)).toBeCloseTo(90, 5);
    expect(yawDegrees(-28)).toBe(-28);
  });

  it("accepts a full profile and rejects a slight turn", () => {
    expect(poseMatches("right", -0.8)).toBe(true);
    expect(poseMatches("left", 0.8)).toBe(true);
    expect(poseMatches("front", 0.1)).toBe(true);
    expect(poseMatches("right", -0.4)).toBe(false);
    expect(poseMatches("front", 0.4)).toBe(false);
    expect(yawFromLandmarks(outline(0.5))).toBeCloseTo(0, 5);
    expect(poseMatches("left", yawFromLandmarks(outline(0.75)))).toBe(true);
    expect(poseMatches("right", yawFromLandmarks(outline(0.25)))).toBe(true);
  });

  it("walks the icon through the three-quarter view", () => {
    expect(poseBridge("right", "front")).toEqual(["right", "threeRight", "front"]);
    expect(poseBridge("front", "left")).toEqual(["front", "threeLeft", "left"]);
  });

  it("accepts a right, front, then left adult and rejects a mask, a child, and a still photo", () => {
    const ok = trioAccepted([
      frame({ pose: "right", yaw: -50, age: Number.NaN }),
      frame({ pose: "front", yaw: 0.05, age: 34 }),
      frame({ pose: "left", yaw: 50, age: Number.NaN }),
    ]);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.age).toBe(34);
    expect(frameAccepted(frame({ real: 0.4 }))).toMatch(/live person/);
    expect(frameAccepted(frame({ age: 16 }))).toMatch(/18/);
    expect(frameAccepted(frame({ motion: 0 }))).toMatch(/still photo/);
    expect(frameAccepted(frame({ pose: "right", yaw: -50, age: Number.NaN }))).toBeNull();
  });

  it("rejects three scans whose ages do not belong together", () => {
    const bad = trioAccepted([
      frame({ pose: "right", yaw: -50, age: 22 }),
      frame({ pose: "front", yaw: 0, age: 40 }),
      frame({ pose: "left", yaw: 50, age: 23 }),
    ]);
    expect(bad.ok).toBe(false);
  });

  it("reads age from a peaked distribution and refuses a flat one", () => {
    const peaked = new Float32Array(81);
    peaked[23] = 1;
    expect(ageFromProbabilities(peaked)?.age).toBe(23);
    expect(ageFromProbabilities(new Float32Array(81).fill(1 / 81))).toBeNull();
  });

  it("accepts a stable side angle in degrees and rejects the wrong way or the same direction", () => {
    expect(poseDirection("right", -28)).toBe("aligned");
    expect(poseDirection("left", 32)).toBe("aligned");
    expect(poseDirection("front", -4)).toBe("aligned");
    expect(poseDirection("right", 20)).toBe("wrong");
    expect(poseDirection("right", -70)).toBe("too-far");
    expect(poseAligned("front", 4)).toBe(true);
    expect(anglesConsistent({ right: 28, front: 4, left: -32 })).toBeNull();
    expect(anglesConsistent({ right: 80, front: 0, left: -30 })).toMatch(/clearer angle/);
    expect(anglesConsistent({ right: 30, front: 0, left: 30 })).toMatch(/same direction/);
    expect(anglesConsistent({ right: 24, front: 20, left: -24 })).toMatch(/front/);
    expect(guidePoseIndex("front", 0)).toBe(2);
    expect(guidePoseIndex("right", -20)).toBe(1);
    expect(guidePoseIndex("right", -4)).toBe(0);
    expect(guidePoseIndex("left", 40)).toBe(4);
  });

  it("reads yaw from the face matrix and falls back to the cheeks", () => {
    const matrix = new Array(16).fill(0);
    matrix[8] = 0;
    matrix[10] = 1;
    const marks = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
    expect(readYawDegrees(matrix, marks)).toBeCloseTo(0, 5);
    marks[234] = { x: 0.2, y: 0.5 };
    marks[454] = { x: 0.8, y: 0.5 };
    marks[1] = { x: 0.62, y: 0.55 };
    expect(readYawDegrees(null, marks)).not.toBe(0);
  });
  it("flags a dark edged eye line as glasses and leaves a bare face", () => {
    expect(glassesLikely({ eye: 40, brow: 140, edge: 30 })).toBe(true);
    expect(glassesLikely({ eye: 120, brow: 140, edge: 30 })).toBe(false);
    expect(glassesLikely({ eye: 40, brow: 140, edge: 8 })).toBe(false);
  });
});

describe("document readability", () => {
  it("calls a flat image unreadable and a sharp edge readable", () => {
    const width = 20;
    const height = 20;
    const flat = new Float32Array(width * height);
    expect(laplacianVariance(flat, width, height)).toBeLessThan(45);
    const edge = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) edge[y * width + x] = x < 10 ? 0 : 255;
    }
    expect(laplacianVariance(edge, width, height)).toBeGreaterThan(45);
  });
});
