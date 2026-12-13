import { describe, expect, test } from "bun:test";
import { BAYER, hash, smoothstep } from "./dither";
import { SCENES, grid, network } from "./scenes";

describe("BAYER", () => {
  test("holds 64 distinct thresholds strictly between 0 and 1", () => {
    expect(BAYER).toHaveLength(64);
    expect(new Set(BAYER).size).toBe(64);
    for (const v of BAYER) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("smoothstep", () => {
  test("clamps outside the edges and eases between them", () => {
    expect(smoothstep(0, 10, -5)).toBe(0);
    expect(smoothstep(0, 10, 15)).toBe(1);
    expect(smoothstep(0, 10, 5)).toBeCloseTo(0.5);
  });

  test("runs backwards when the edges are reversed", () => {
    expect(smoothstep(10, 0, 0)).toBe(1);
    expect(smoothstep(10, 0, 10)).toBe(0);
  });
});

describe("hash", () => {
  test("is stable and stays in 0..1", () => {
    expect(hash(3, 7)).toBe(hash(3, 7));
    for (let i = -50; i < 50; i++) {
      const v = hash(i, i * 3 + 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("scenes", () => {
  const focus = new Float32Array(2);
  const points = [-300, -120, -7, 0, 33, 150, 280].flatMap((x) => [-260, -40, 0, 90, 240].map((y) => [x, y]));

  // The stage feeds these straight into the dither threshold: NaN or a negative would corrupt a frame.
  test.each(SCENES.map((scene, i) => [i, scene] as const))("scene %i gives finite, non-negative density", (_, scene) => {
    for (const p of [0, 0.5, 1]) {
      for (const [x, y] of points) {
        const v = scene(x, y, 180, 2.5, p, focus);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("the lens layers are finite and non-negative", () => {
    for (const [x, y] of points) {
      for (const v of [network(x, y, 1.5), grid(x, y)]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
