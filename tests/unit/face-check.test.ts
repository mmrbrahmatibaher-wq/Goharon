import { describe, expect, it } from "vitest";
import { frameAccepted, poseMatches, trioAccepted, yawDegrees, type FaceFrame } from "@/lib/maison/face-check";
import { laplacianVariance } from "@/lib/maison/document-scan";

function frame(over: Partial<FaceFrame> = {}): FaceFrame {
  return { pose: "front", yaw: 0, real: 0.91, age: 34, faces: 1, motion: 0.04, ...over };
}

describe("face check", () => {
  it("treats large numbers as degrees and small ones as radians", () => {
    expect(yawDegrees(Math.PI / 2)).toBeCloseTo(90, 5);
    expect(yawDegrees(-28)).toBe(-28);
  });

  it("accepts a right, front, then left adult and rejects a mask, a child, and a still photo", () => {
    expect(poseMatches("right", -0.5)).toBe(true);
    expect(poseMatches("left", 0.5)).toBe(true);
    expect(poseMatches("front", 0.1)).toBe(true);
    const ok = trioAccepted([
      frame({ pose: "right", yaw: -0.6 }),
      frame({ pose: "front", yaw: 0.05 }),
      frame({ pose: "left", yaw: 0.6 }),
    ]);
    expect(ok.ok).toBe(true);
    expect(frameAccepted(frame({ real: 0.4 }))).toMatch(/live person/);
    expect(frameAccepted(frame({ age: 16 }))).toMatch(/18/);
    expect(frameAccepted(frame({ motion: 0 }))).toMatch(/still photo/);
    expect(trioAccepted([frame({ pose: "right", yaw: -0.6 }), frame(), frame({ pose: "left", yaw: 0.6 })]).ok).toBe(true);
  });

  it("rejects three scans whose ages do not belong together", () => {
    const bad = trioAccepted([
      frame({ pose: "right", yaw: -0.6, age: 22 }),
      frame({ pose: "front", yaw: 0, age: 40 }),
      frame({ pose: "left", yaw: 0.6, age: 23 }),
    ]);
    expect(bad.ok).toBe(false);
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
