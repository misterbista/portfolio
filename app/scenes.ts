// The story stage's scenes, shared by the live stage and the social preview image.

import { hash, smoothstep } from "./dither";

// Stroke width follows the dot size so lines survive coarse resolutions.
let lineWidth = 4;
export const setLineWidth = (width: number) => {
  lineWidth = width;
};

const stroke = (d: number) => {
  const d2 = d * d;
  const w2 = lineWidth * lineWidth;
  return 0.95 * Math.exp(-d2 / w2) + 0.3 * Math.exp(-d2 / (w2 * 22));
};

const dot = (dx: number, dy: number, size: number) => Math.exp(-(dx * dx + dy * dy) / (size * size));

const segment = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const vx = bx - ax;
  const vy = by - ay;
  const k = Math.min(Math.max(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0), 1);
  return Math.hypot(x - ax - vx * k, y - ay - vy * k);
};

/**
 * x, y: px from the stage centre; s: the stage's unit size; t: ambient time;
 * p: how far the reader is through this chapter (0..1); f: hover focus per
 * highlighted name in the text (0..1). Returns a density 0..1.
 */
type Scene = (x: number, y: number, s: number, t: number, p: number, f: Float32Array) => number;

// The jittered network "behind the screen", seen through the lens on the opening scene.
const NET = 46;
const node = (gx: number, gy: number): [number, number] => [
  (gx + 0.5 + (hash(gx, gy) - 0.5) * 0.6) * NET,
  (gy + 0.5 + (hash(gy + 9, gx) - 0.5) * 0.6) * NET,
];
// Neighbour positions and links are fixed. Reuse them across pixels and frames.
const neighbourhood = (gx: number, gy: number) => {
  const nodes = [];
  const links: { ax: number; ay: number; bx: number; by: number; left: number; right: number; top: number; bottom: number }[] = [];
  for (let i = gx - 1; i <= gx + 1; i++) {
    for (let j = gy - 1; j <= gy + 1; j++) {
      const [ax, ay] = node(i, j);
      nodes.push({ ax, ay, phase: hash(i, j) * 20 });
      const link = ([bx, by]: [number, number]) => {
        links.push({
          ax, ay, bx, by,
          left: Math.min(ax, bx) - 8, right: Math.max(ax, bx) + 8,
          top: Math.min(ay, by) - 8, bottom: Math.max(ay, by) + 8,
        });
      };
      if (hash(i + 3, j) > 0.35) link(node(i + 1, j));
      if (hash(i, j + 5) > 0.45) link(node(i, j + 1));
    }
  }
  return { nodes, links };
};

const cells = new Map<string, ReturnType<typeof neighbourhood>>();
export const network = (x: number, y: number, t: number) => {
  const gx = Math.floor(x / NET);
  const gy = Math.floor(y / NET);
  const key = gx + "," + gy;
  let cell = cells.get(key);
  if (!cell) {
    if (cells.size >= 512) cells.clear();
    cell = neighbourhood(gx, gy);
    cells.set(key, cell);
  }
  // Beyond these bounds the Gaussian contribution is below 1e-16.
  let v = 0;
  for (const { ax, ay, phase } of cell.nodes) {
    if (Math.abs(x - ax) > 20 || Math.abs(y - ay) > 20) continue;
    const pulse = 0.6 + 0.6 * Math.max(0, Math.sin(t * 2 + phase)) ** 4;
    v = Math.max(v, 1.3 * pulse * dot(x - ax, y - ay, 3.2));
  }
  for (const edge of cell.links) {
    if (x < edge.left || x > edge.right || y < edge.top || y > edge.bottom) continue;
    const d = segment(x, y, edge.ax, edge.ay, edge.bx, edge.by);
    v = Math.max(v, 0.75 * Math.exp(-(d * d) / 1.6));
  }
  return v;
};

// Faint registration grid shown under the lens on every other scene.
export const grid = (x: number, y: number) => {
  const gx = Math.abs(((x % 24) + 24) % 24 - 12);
  const gy = Math.abs(((y % 24) + 24) % 24 - 12);
  return gx > 11 && gy > 11 ? 0.9 : 0;
};

export const SCENES: Scene[] = [
  // 00 Behind the screen: a screen of flickering static. The lens shows the system behind it.
  (x, y, s, t) => {
    const cy = -s * 0.08;
    const w = s * 0.82;
    const h = s * 0.58;
    const qx = Math.abs(x) - w;
    const qy = Math.abs(y - cy) - h;
    const edge = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
    let v = stroke(edge);
    if (edge < 0) {
      const flicker = hash(Math.floor(x / 9), Math.floor(y / 9) + Math.floor(t * 9) * 37);
      const sweep = ((t * 0.35) % 1) * 2 * h;
      const scan = Math.exp(-((y - cy + h - sweep) ** 2) / 260);
      v += 0.38 * flicker + 0.35 * scan;
    } else {
      v += 0.16 * Math.exp(-edge / 30);
    }
    // The stand.
    const stand = Math.max(segment(x, y, 0, cy + h, 0, cy + h + s * 0.2), 0);
    const base = segment(x, y, -s * 0.26, cy + h + s * 0.2, s * 0.26, cy + h + s * 0.2);
    return v + stroke(stand) + stroke(base);
  },

  // 01 Two beginnings: one thread forks into an internship and a company. Grows as you read.
  (x, y, s, t, p, f) => {
    const top = -s * 1.05;
    const fork = -s * 0.2;
    const end = s * 0.62;
    const drawn = top + (end + s * 0.25 - top) * (0.85 + 0.15 * smoothstep(0, 0.5, p));
    if (y > drawn + 40) return 0;
    const shown = smoothstep(drawn, drawn - 40, y);
    const packet = 0.55 * Math.max(0, Math.sin(y * 0.028 - t * 3)) ** 8;
    let v = 0;
    if (y < fork + 10) v += stroke(x) * (1 + packet) * smoothstep(top, top + 60, y);
    if (y > fork - 10) {
      const k = smoothstep(fork, end, y);
      const apart = s * 0.55 * k;
      v += stroke(x + apart) * (1 + packet + 1.2 * f[0]);
      v += stroke(x - apart) * (1 + packet + 1.2 * f[1]);
    }
    const seeds = smoothstep(end - 20, end + 20, drawn);
    for (let i = 0; i < 2; i++) {
      const sx = (i === 0 ? -1 : 1) * s * 0.55;
      const d = Math.hypot(x - sx, y - end);
      const ring = Math.max(0, Math.sin(d * 0.09 - t * 1.6)) ** 3 * Math.exp(-d / (50 + 60 * f[i]));
      v += seeds * (1.3 * dot(x - sx, y - end, lineWidth * 2.4) + (0.4 + 0.6 * f[i]) * ring);
    }
    return v * shown;
  },

  // 02 The whole lifecycle: a loop of stages; the work moves round it as you read.
  (x, y, s, t, p, f) => {
    const r = s * 0.66;
    const d = Math.hypot(x, y);
    if (Math.abs(d - r) > s * 0.45) return 0;
    const angle = Math.atan2(y, x);
    const runner = -Math.PI / 2 + p * Math.PI * 2 + t * 0.12;
    let behind = (runner - angle) % (Math.PI * 2);
    if (behind < 0) behind += Math.PI * 2;
    const ring = stroke(d - r);
    let v = ring * (0.45 + 1.1 * Math.exp(-behind * 1.4) + 0.6 * f[0]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - Math.PI / 2;
      v += 1.3 * dot(x - r * Math.cos(a), y - r * Math.sin(a), lineWidth * 2.2);
    }
    v += 1.5 * dot(x - r * Math.cos(runner), y - r * Math.sin(runner), lineWidth * 2.8);
    // Hovering the company sends a ripple out from the loop.
    v += f[0] * 0.5 * Math.max(0, Math.sin((d - r) * 0.1 - t * 3)) ** 4 * Math.exp(-Math.abs(d - r) / 60);
    return v;
  },

  // 03 Live systems: services side by side, requests streaming through, an incident flaring and settling.
  (x, y, s, t, p, f) => {
    const lanes = 7;
    const span = s * 0.95;
    const reach = smoothstep(s * 1.25, s * 1.05, Math.abs(y));
    if (reach === 0) return 0;
    const incident = Math.floor(t / 6) % lanes;
    const flare = Math.sin(((t % 6) / 6) * Math.PI) ** 2;
    let v = 0;
    for (let i = 0; i < lanes; i++) {
      const hot = i === incident ? flare : 0;
      const laneX = -span + (2 * span * i) / (lanes - 1) + hot * 6 * Math.sin(y * 0.08 + t * 9);
      const dx = x - laneX;
      if (Math.abs(dx) > lineWidth * 6) continue;
      const speed = 2.4 + hash(i, 3) * 1.6;
      const packet = Math.max(0, Math.sin(y * 0.03 - t * speed * (1 + hot) + i * 2.3)) ** (10 - hot * 6);
      v += stroke(dx) * (0.4 + 1.1 * packet + 0.8 * hot + 0.7 * f[0]);
    }
    return reach * v;
  },

  // 04 What lies underneath: a topographic map; the contours descend as you read on.
  (x, y, s, t, p, f) => {
    const g = (cx: number, cy: number, r: number) => dot(x - cx * s, y - cy * s, r * s);
    const height =
      g(0.25 + 0.06 * Math.sin(t * 0.15), -0.35, 0.75) +
      0.8 * g(-0.45, 0.15 + 0.04 * Math.cos(t * 0.12), 0.6) +
      0.6 * g(0.4, 0.6, 0.5) +
      0.35 * g(-0.2, -0.85, 0.4);
    const level = height * 9 - p * 4 - t * 0.15;
    const contour = Math.exp(-((level - Math.round(level)) ** 2) / (0.012 + f[0] * 0.02));
    return smoothstep(0.03, 0.12, height) * (0.22 * height + 0.85 * contour);
  },
];
