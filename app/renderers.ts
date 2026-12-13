// Pure pixel renderers for every dithered canvas. They run in the dither worker
// (or on the main thread where OffscreenCanvas isn't available) and only ever
// see plain frame data, never the DOM.

import { BAYER, smoothstep } from "./dither";
import { SCENES, grid, network, setLineWidth } from "./scenes";

// ---------------------------------------------------------------- stage

// The finest dot, in CSS px. Chapter dot sizes are multiples of this.
export const BASE = 2;

// Each chapter's dot size (the story sharpens as it goes) and its fit on stacked layouts.
export const STAGE_LOOK = [
  { cell: 12, mobileScale: 0.54 },
  { cell: 10, mobileScale: 0.43 },
  { cell: 8, mobileScale: 0.53 },
  { cell: 6, mobileScale: 0.38 },
  { cell: 4, mobileScale: 0.32 },
];

export const scaledCell = (cell: number, scale: number) => Math.max(BASE, Math.round((cell * scale) / BASE) * BASE);

export type StageLayout = {
  width: number;
  height: number;
  insetTop: number;
  insetBottom: number;
  stacked: boolean;
  // Fractional chapter index currently shown.
  position: number;
};

export type StageFrame = StageLayout & {
  program: "stage";
  cols: number;
  rows: number;
  scale: number;
  progress: Float32Array;
  focus: Float32Array;
  t: number;
  lens: { x: number; y: number; r: number };
  ink: number;
};

/** Where and how big the scene sits; shared by the renderer and the lens on the main thread. */
export function stageGeometry({ width, height, insetTop, insetBottom, stacked, position }: StageLayout) {
  const from = Math.min(Math.floor(position), SCENES.length - 1);
  const to = Math.min(from + 1, SCENES.length - 1);
  const blend = position - from;
  const usable = Math.max(1, height - insetTop - insetBottom);
  // Each drawing has a different vertical extent. Fit it between the caption
  // and controls, interpolating the scale during chapter transitions.
  const mobileScale = STAGE_LOOK[from].mobileScale * (1 - blend) + STAGE_LOOK[to].mobileScale * blend;
  const wide = stacked ? 0 : smoothstep(1.15, 1.65, width / height);
  const s = stacked
    ? Math.min(width, usable) * mobileScale
    : Math.min(width, usable) * 0.42 * (1 - wide) + Math.min(width, height) * 0.52 * wide;
  const edge = stacked ? Math.min(24, usable * 0.13) : 40 - 26 * wide;
  const cx = width / 2;
  const middle = insetTop + usable / 2;
  const cy = middle + (height / 2 - middle) * wide;
  return { from, to, blend, usable, s, edge, cx, middle, cy };
}

function renderStage(pixels: Uint32Array, f: StageFrame) {
  const { width, height, cols, rows, insetTop, insetBottom, scale, progress, focus, t, lens, ink } = f;
  const { from, to, blend, s, edge, cx, cy } = stageGeometry(f);
  pixels.fill(0);

  const value = (scene: number, x: number, y: number) => SCENES[scene](x, y, s, t, progress[scene], focus);
  const sample = (x: number, y: number) => {
    let v = 0;
    if (blend < 0.999) v += value(from, x, y) * (1 - blend);
    if (blend > 0.001) v += value(to, x, y) * blend;
    return v;
  };

  // Soft edges so the stage melts into the page.
  const fade = (px: number, py: number) =>
    smoothstep(insetTop, insetTop + edge, py) *
    smoothstep(height - insetBottom, height - insetBottom - edge, py) *
    smoothstep(0, 40, px) *
    smoothstep(width, width - 24, px);

  // Let each scene dissolve on its own grid so dots never jump size mid-transition.
  const faintInk = ((ink & 0xffffff) | (145 << 24)) >>> 0;
  const drawScene = (scene: number, weight: number) => {
    if (weight <= 0.001) return;
    const cell = scaledCell(STAGE_LOOK[scene].cell, scale);
    const block = cell / BASE;
    const sharpness = smoothstep(0.15, 0.85, progress[scene]);
    setLineWidth(Math.max(3.5, cell * (0.75 - 0.12 * sharpness)));
    for (let by = 0; by * block < rows; by++) {
      const py = (by + 0.5) * cell;
      const rowFade = smoothstep(insetTop, insetTop + edge, py) * smoothstep(height - insetBottom, height - insetBottom - edge, py);
      // Rows outside the artwork's band are always blank: skip their scene maths entirely.
      if (rowFade === 0) continue;
      for (let bx = 0; bx * block < cols; bx++) {
        const px = (bx + 0.5) * cell;
        const density = value(scene, px - cx, py - cy);
        const v = (density + (density - 0.2) * sharpness * 0.18) * fade(px, py) * weight;
        if (v <= BAYER[(by & 7) * 8 + (bx & 7)]) continue;
        const color = v < 0.18 ? faintInk : ink;
        for (let yy = by * block; yy < Math.min(rows, (by + 1) * block); yy++) {
          pixels.fill(color, yy * cols + bx * block, yy * cols + Math.min(cols, (bx + 1) * block));
        }
      }
    }
  };
  drawScene(from, 1 - blend);
  drawScene(to, blend);

  // The lens: full resolution, and what lies underneath.
  if (lens.r > 2) {
    setLineWidth(2.4);
    const r = lens.r;
    const x0 = Math.max(0, Math.floor((lens.x - r - 4) / BASE));
    const x1 = Math.min(cols, Math.ceil((lens.x + r + 4) / BASE));
    const y0 = Math.max(0, Math.floor((lens.y - r - 4) / BASE));
    const y1 = Math.min(rows, Math.ceil((lens.y + r + 4) / BASE));
    for (let y = y0; y < y1; y++) {
      const py = (y + 0.5) * BASE;
      for (let x = x0; x < x1; x++) {
        const px = (x + 0.5) * BASE;
        const d = Math.hypot(px - lens.x, py - lens.y);
        if (d > r + 3) continue;
        let v: number;
        if (d > r - 1.5) {
          // Dotted rim.
          v = (x + y) % 3 === 0 ? 1 : 0;
        } else {
          const lx = px - cx;
          const ly = py - cy;
          const beneath = from === 0
            ? network(lx, ly, t) * (1 - blend) + grid(lx, ly) * 0.35 * blend
            : grid(lx, ly) * 0.35;
          v = Math.max(sample(lx, ly), beneath) * fade(px, py);
        }
        pixels[y * cols + x] = v > BAYER[(y & 7) * 8 + (x & 7)] ? ink : 0;
      }
    }
  }
}

// ---------------------------------------------------------------- horizon

export const HORIZON_CELL = 2;

export type HorizonFrame = {
  program: "horizon";
  width: number;
  height: number;
  cols: number;
  rows: number;
  t: number;
  rise: number;
  ink: number;
};

// Reuse the horizon and edge fade for every pixel in a column.
const sunrise = (x: number, y: number, h: number, t: number, r: number,
  sides: number, horizon: number, radius: number, rise: number) => {
  const d = y - horizon;
  if (d > 0) {
    const depth = d / (h - horizon);
    const furrow = 0.55 + 0.45 * Math.sin(Math.sqrt(d) * 9 - t * 1.2);
    return sides * smoothstep(0, 0.5, r) * (0.15 + 0.55 * depth) * furrow;
  }
  const sunY = horizon + radius - rise * h * 0.38;
  const dist = Math.hypot(x, y - sunY);
  // The opening lens returns inside the sun, with its network now still.
  const detail = dist < radius ? network(x, y - sunY, 0) : 0;
  const disc = smoothstep(radius + 2, radius - 6, dist) *
    (0.55 + 0.35 * (1 - (y - (sunY - radius)) / (2 * radius)) - 0.32 * detail);
  const glow = dist > radius ? 0.5 * Math.exp(-(dist - radius) / 40) : 0;
  const rings =
    dist > radius ? 0.25 * Math.exp(-(dist - radius) / 120) * Math.max(0, Math.sin(dist * 0.06 - t * 1.4)) ** 3 : 0;
  const haze = 0.22 * Math.exp(d / 22);
  return sides * (rise * (disc + glow + rings) + haze * smoothstep(0, 0.4, r));
};

function renderHorizon(pixels: Uint32Array, { width, height, cols, rows, t, rise, ink }: HorizonFrame) {
  pixels.fill(0);
  if (rise <= 0) return;
  const half = width / 2;
  const radius = Math.min(height * 0.2, half * 0.35, 90);
  const eased = rise * rise * (3 - 2 * rise);
  for (let x = 0; x < cols; x++) {
    const px = x * HORIZON_CELL - half;
    const sides = smoothstep(half + 20, half * 0.8, Math.abs(px));
    if (sides === 0) continue;
    const horizon = height * 0.62 + 5 * Math.sin(px * 0.012 + t * 0.15) + 3 * Math.sin(px * 0.031 - t * 0.1);
    for (let y = 0; y < rows; y++) {
      const density = sunrise(px, y * HORIZON_CELL, height, t, rise, sides, horizon, radius, eased);
      if (density > BAYER[(y & 7) * 8 + (x & 7)]) pixels[y * cols + x] = ink;
    }
  }
}

// ---------------------------------------------------------------- ambient

export const AMBIENT_CELL = 4;

export type AmbientFrame = {
  program: "ambient";
  width: number;
  height: number;
  cols: number;
  rows: number;
  t: number;
  ink: number;
};

function renderAmbient(pixels: Uint32Array, { width, height, cols, rows, t, ink }: AmbientFrame) {
  // Centres and radii change once per frame, not once per pixel.
  const size = Math.max(width, height * 0.35);
  const forms = [0, 1, 2].map((i) => ({
    cx: width * (0.4 + 0.35 * Math.sin(t * 0.031 + i * 2.1)),
    cy: height * (0.5 + 0.4 * Math.cos(t * 0.024 + i * 1.3)),
    radius: size * (0.5 + 0.1 * Math.sin(t * 0.05 + i)),
  }));
  for (let y = 0; y < rows; y++) {
    const py = y * AMBIENT_CELL;
    const phase = Math.sin(py * 0.004 + t * 0.12) * 3 - t * 0.3;
    const row = y * cols;
    const bayerRow = (y & 7) * 8;
    for (let x = 0; x < cols; x++) {
      const px = x * AMBIENT_CELL;
      let density = 0;
      for (const { cx, cy, radius } of forms) {
        const dx = px - cx;
        const dy = py - cy;
        density += 0.3 * Math.exp(-(dx * dx + dy * dy) / (radius * radius));
      }
      const grain = 0.8 + 0.2 * Math.sin(px * 0.021 + py * 0.013 + phase);
      const value = density * grain * smoothstep(width, width - 64, px);
      pixels[row + x] = value > BAYER[bayerRow + (x & 7)] ? ink : 0;
    }
  }
}

// ---------------------------------------------------------------- dispatch

export type Frame = StageFrame | HorizonFrame | AmbientFrame;

export function renderFrame(pixels: Uint32Array, frame: Frame) {
  if (frame.program === "stage") renderStage(pixels, frame);
  else if (frame.program === "horizon") renderHorizon(pixels, frame);
  else renderAmbient(pixels, frame);
}
