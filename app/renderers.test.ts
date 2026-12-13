import { describe, expect, test } from "bun:test";
import { AMBIENT_CELL, BASE, HORIZON_CELL, renderFrame, stageGeometry, type Frame } from "./renderers";

const INK = 0xff171717;

// Renders a frame into a fresh buffer and reports how much of it is inked.
function inked(frame: Frame) {
  const pixels = new Uint32Array(frame.cols * frame.rows).fill(0xdeadbeef);
  renderFrame(pixels, frame);
  for (const v of pixels) expect(v === 0 || v === INK || v >>> 24 === 145).toBe(true);
  return pixels.reduce((n, v) => n + (v ? 1 : 0), 0) / pixels.length;
}

describe("stage", () => {
  const layout = { width: 600, height: 800, insetTop: 60, insetBottom: 60, stacked: false };
  const frame = (position: number, lens = { x: 300, y: 400, r: 0 }): Frame => ({
    program: "stage",
    ...layout,
    cols: layout.width / BASE,
    rows: layout.height / BASE,
    position,
    scale: 1,
    progress: new Float32Array([0.5, 0.5, 0.5, 0.5, 0.5]),
    focus: new Float32Array(2),
    t: 1.5,
    lens,
    ink: INK,
  });

  test.each([0, 1, 2, 3, 4, 1.5])("draws something at chapter position %d, and nothing else", (position) => {
    const share = inked(frame(position));
    expect(share).toBeGreaterThan(0.005);
    expect(share).toBeLessThan(0.6);
  });

  test("the lens adds detail", () => {
    expect(inked(frame(0, { x: 300, y: 400, r: 90 }))).not.toBe(inked(frame(0)));
  });

  test("geometry blends between neighbouring chapters", () => {
    const g = stageGeometry({ ...layout, position: 2.25 });
    expect([g.from, g.to]).toEqual([2, 3]);
    expect(g.blend).toBeCloseTo(0.25);
  });
});

test("horizon stays empty until the sun starts to rise", () => {
  const base = { program: "horizon", width: 800, height: 400, cols: 800 / HORIZON_CELL, rows: 400 / HORIZON_CELL, t: 1, ink: INK } as const;
  expect(inked({ ...base, rise: 0 })).toBe(0);
  expect(inked({ ...base, rise: 1 })).toBeGreaterThan(0.01);
});

test("ambient field is faint but present", () => {
  const share = inked({ program: "ambient", width: 360, height: 800, cols: 360 / AMBIENT_CELL, rows: 800 / AMBIENT_CELL, t: 4, ink: INK });
  expect(share).toBeGreaterThan(0);
  expect(share).toBeLessThan(0.5);
});
