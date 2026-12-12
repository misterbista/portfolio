"use client";

import { useEffect, useRef, useState } from "react";
import { BAYER, hash, readInk, smoothstep } from "./dither";

/*
 * The story stage: one sticky dither canvas beside the text. The story runs
 * from curiosity to clarity, so the picture literally gains resolution: each
 * chapter renders with smaller dots than the last. A lens (pointer or tap)
 * shows the page at full resolution and what lies underneath it.
 */

// The finest dot, in CSS px. Chapter dot sizes are multiples of this.
const BASE = 2;
const FRAME_MS = 1000 / 30;
const LENS_RADIUS = 92;
// Story blocks in the text column, in reading order; one per entry in CHAPTERS.
const CHAPTER_SELECTOR = ".story-text > .story-header, .story-text > .story-section";

const CHAPTERS = [
  { title: "Behind the screen", cell: 12 },
  { title: "Two beginnings", cell: 10 },
  { title: "The whole lifecycle", cell: 8 },
  { title: "Live systems", cell: 6 },
  { title: "What lies underneath", cell: 4 },
];

// Stroke width follows the dot size so lines survive coarse resolutions.
let lineWidth = 4;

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
const network = (x: number, y: number, t: number) => {
  const gx = Math.floor(x / NET);
  const gy = Math.floor(y / NET);
  let v = 0;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const [ax, ay] = node(gx + i, gy + j);
      const pulse = 0.6 + 0.6 * Math.max(0, Math.sin(t * 2 + hash(gx + i, gy + j) * 20)) ** 4;
      v = Math.max(v, 1.3 * pulse * dot(x - ax, y - ay, 3.2));
      if (hash(gx + i + 3, gy + j) > 0.35) {
        const [bx, by] = node(gx + i + 1, gy + j);
        v = Math.max(v, 0.75 * Math.exp(-(segment(x, y, ax, ay, bx, by) ** 2) / 1.6));
      }
      if (hash(gx + i, gy + j + 5) > 0.45) {
        const [bx, by] = node(gx + i, gy + j + 1);
        v = Math.max(v, 0.75 * Math.exp(-(segment(x, y, ax, ay, bx, by) ** 2) / 1.6));
      }
    }
  }
  return v;
};

// Faint registration grid shown under the lens on every other scene.
const grid = (x: number, y: number) => {
  const gx = Math.abs(((x % 24) + 24) % 24 - 12);
  const gy = Math.abs(((y % 24) + 24) % 24 - 12);
  return gx > 11 && gy > 11 ? 0.9 : 0;
};

const SCENES: Scene[] = [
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
    const drawn = top + (end + s * 0.25 - top) * (0.45 + 0.55 * smoothstep(0, 0.5, p));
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

const scaledCell = (cell: number, scale: number) => Math.max(BASE, Math.round((cell * scale) / BASE) * BASE);

type Lens = { x: number; y: number; r: number; target: number; touchUntil: number };

export function StoryStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!stage || !canvas || !ctx) return;

    const chapters = Array.from(document.querySelectorAll<HTMLElement>(CHAPTER_SELECTOR)).slice(0, SCENES.length);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let image: ImageData | undefined;
    let pixels = new Uint32Array(0);
    let ink = 0;
    // Space kept clear for the caption above and the chapter rail below.
    let insetTop = 0;
    let insetBottom = 0;
    let scale = 1;

    const resize = () => {
      const box = stage.getBoundingClientRect();
      width = box.width;
      height = box.height;
      const caption = stage.querySelector(".story-stage__caption")?.getBoundingClientRect();
      const rail = stage.querySelector(".story-stage__rail")?.getBoundingClientRect();
      insetTop = caption ? caption.bottom - box.top + 8 : 0;
      // The rail is hidden on small screens; keep only a small margin then.
      insetBottom = rail?.height ? box.bottom - rail.top + 4 : 12;
      // Small stages use proportionally smaller dots, so resolution reads the same everywhere.
      scale = Math.min(Math.max(Math.min(width, height) / 600, 0.5), 1);
      cols = Math.max(1, Math.ceil(width / BASE));
      rows = Math.max(1, Math.ceil(height / BASE));
      canvas.width = cols;
      canvas.height = rows;
      canvas.style.width = `${cols * BASE}px`;
      canvas.style.height = `${rows * BASE}px`;
      image = ctx.createImageData(cols, rows);
      pixels = new Uint32Array(image.data.buffer);
    };

    // Where the reader is: a fractional chapter index, and progress through each chapter.
    let position = 0;
    let shownPosition = 0;
    const progress = new Float32Array(chapters.length);
    let activeIndex = -1;

    const measure = () => {
      const vh = window.innerHeight;
      const stageBox = stage.getBoundingClientRect();
      // On phones the stage sits on top, so the reading line is in the space below it.
      const stacked = stageBox.width > window.innerWidth * 0.8;
      const line = stacked ? stageBox.bottom + (vh - stageBox.bottom) * 0.35 : vh * 0.5;
      let next = 0;
      chapters.forEach((el, i) => {
        const box = el.getBoundingClientRect();
        progress[i] = Math.min(Math.max((line - box.top) / box.height, 0), 1);
        if (i > 0) next += smoothstep(line + vh * 0.14, line - vh * 0.14, box.top);
      });
      position = next;
      const index = Math.round(next);
      if (index !== activeIndex) {
        activeIndex = index;
        setActive(index);
      }
    };

    // Hovering highlighted names in the text lights their part of the scene.
    const focusTarget = new Float32Array(2);
    const focus = new Float32Array(2);
    const focusables = Array.from(document.querySelectorAll<HTMLElement>("[data-focus]"));
    const onFocusIn = (event: Event) => {
      focusTarget[Number((event.currentTarget as HTMLElement).dataset.focus)] = 1;
    };
    const onFocusOut = (event: Event) => {
      focusTarget[Number((event.currentTarget as HTMLElement).dataset.focus)] = 0;
    };
    for (const el of focusables) {
      el.addEventListener("pointerenter", onFocusIn);
      el.addEventListener("pointerleave", onFocusOut);
      el.addEventListener("focus", onFocusIn);
      el.addEventListener("blur", onFocusOut);
    }

    // The lens follows the mouse, or a finger dragged across the stage; after a
    // touch it lingers a moment. Until the reader tries it, it drifts over the
    // opening scene as a hint.
    const lens: Lens = { x: 0, y: 0, r: 0, target: 0, touchUntil: 0 };
    let touched = false;
    const placeLens = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      lens.x = event.clientX - box.left;
      lens.y = event.clientY - box.top;
    };
    const onPointerMove = (event: PointerEvent) => {
      // A finger only steers the lens while it is down.
      if (event.pointerType === "touch" && !event.buttons) return;
      touched = true;
      placeLens(event);
      lens.target = event.pointerType === "touch" ? LENS_RADIUS * 0.85 : LENS_RADIUS;
      lens.touchUntil = 0;
    };
    const onPointerLeave = (event: PointerEvent) => {
      if (event.pointerType !== "touch") lens.target = 0;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touched = true;
      placeLens(event);
      lens.target = LENS_RADIUS * 0.85;
      lens.touchUntil = 0;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch") lens.touchUntil = performance.now() + 1200;
    };
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);

    const value = (scene: number, x: number, y: number, s: number, t: number) =>
      SCENES[scene](x, y, s, t, progress[scene], focus);

    const render = (t: number) => {
      if (!image) return;
      pixels.fill(0);
      const from = Math.min(Math.floor(shownPosition), SCENES.length - 1);
      const to = Math.min(from + 1, SCENES.length - 1);
      const blend = shownPosition - from;
      // Resolution steps up as the next chapter takes over.
      const cell = scaledCell(blend < 0.5 ? CHAPTERS[from].cell : CHAPTERS[to].cell, scale);
      const block = cell / BASE;
      const usable = height - insetTop - insetBottom;
      const s = Math.min(width, usable) * 0.42;
      const cx = width / 2;
      const cy = insetTop + usable / 2;

      const sample = (x: number, y: number) => {
        let v = 0;
        if (blend < 0.999) v += value(from, x, y, s, t) * (1 - blend);
        if (blend > 0.001) v += value(to, x, y, s, t) * blend;
        return v;
      };

      // Soft edges so the stage melts into the page.
      const fade = (px: number, py: number) =>
        smoothstep(insetTop, insetTop + 40, py) *
        smoothstep(height - insetBottom, height - insetBottom - 40, py) *
        smoothstep(0, 40, px) *
        smoothstep(width, width - 24, px);

      lineWidth = Math.max(3.5, cell * 0.7);
      for (let by = 0; by * block < rows; by++) {
        const py = (by + 0.5) * cell;
        for (let bx = 0; bx * block < cols; bx++) {
          const px = (bx + 0.5) * cell;
          const v = sample(px - cx, py - cy) * fade(px, py);
          if (v <= BAYER[(by & 7) * 8 + (bx & 7)]) continue;
          for (let yy = by * block; yy < Math.min(rows, (by + 1) * block); yy++) {
            pixels.fill(ink, yy * cols + bx * block, yy * cols + Math.min(cols, (bx + 1) * block));
          }
        }
      }

      // The lens: full resolution, and what lies underneath.
      if (lens.r > 2) {
        lineWidth = 2.4;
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
              const beneath = from === 0 && blend < 0.5 ? network(lx, ly, t) : grid(lx, ly) * 0.35;
              v = Math.max(sample(lx, ly), beneath) * fade(px, py);
            }
            pixels[y * cols + x] = v > BAYER[(y & 7) * 8 + (x & 7)] ? ink : 0;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const startTime = performance.now();
    const now = () => (reducedMotion.matches ? 0 : (performance.now() - startTime) / 1000);
    let frame = 0;
    let last = -Infinity;
    let visible = true;

    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || time - last < FRAME_MS) return;
      last = time;
      measure();
      const ease = reducedMotion.matches ? 1 : 0.14;
      shownPosition += (position - shownPosition) * ease;
      if (Math.abs(position - shownPosition) < 0.002) shownPosition = position;
      for (let i = 0; i < focus.length; i++) focus[i] += (focusTarget[i] - focus[i]) * 0.15;

      if (lens.touchUntil && time > lens.touchUntil) {
        lens.target = 0;
        lens.touchUntil = 0;
      }
      // Hint: until the reader moves the lens, it drifts across the opening scene.
      if (!touched && !reducedMotion.matches && shownPosition < 0.5) {
        const t = now();
        lens.x = width / 2 + Math.sin(t * 0.5) * width * 0.22;
        lens.y = height / 2 + Math.sin(t * 0.37 + 1) * height * 0.14;
        lens.target = LENS_RADIUS * 0.8;
      } else if (!touched) {
        lens.target = 0;
      }
      lens.r += (lens.target - lens.r) * 0.2;
      render(now());
    };

    // Text arrives with its chapter (the stylesheet fades it in).
    document.documentElement.dataset.reveal = "";
    const arrivals = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
          const el = entry.target as HTMLElement;
          el.dataset.revealed = "";
          arrivals.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -35% 0px" },
    );
    chapters.forEach((el) => arrivals.observe(el));

    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    onScreen.observe(stage);

    const sizeObserver = new ResizeObserver(() => resize());
    sizeObserver.observe(stage);
    const theme = new MutationObserver(() => {
      ink = readInk(ctx);
      render(now());
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    resize();
    ink = readInk(ctx);
    measure();
    shownPosition = position;
    render(0);
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      arrivals.disconnect();
      onScreen.disconnect();
      sizeObserver.disconnect();
      theme.disconnect();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      for (const el of focusables) {
        el.removeEventListener("pointerenter", onFocusIn);
        el.removeEventListener("pointerleave", onFocusOut);
        el.removeEventListener("focus", onFocusIn);
        el.removeEventListener("blur", onFocusOut);
      }
    };
  }, []);

  const goTo = (index: number) => {
    const target = document.querySelectorAll(CHAPTER_SELECTOR)[index];
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <aside className="story-stage" aria-label="Story illustration">
      <div className="story-stage__frame" ref={stageRef}>
        <canvas className="story-stage__canvas" ref={canvasRef} aria-hidden="true" />
        <p className="story-stage__caption" aria-live="polite">
          {CHAPTERS[active].title}
        </p>
        <nav className="story-stage__rail" aria-label="Chapters">
          {CHAPTERS.map((c, i) => (
            <button
              key={c.title}
              type="button"
              aria-current={i === active ? "step" : undefined}
              aria-label={`Go to ${c.title}`}
              onClick={() => goTo(i)}
            >
              {String(i).padStart(2, "0")}
            </button>
          ))}
        </nav>
      </div>
    </aside>
  );
}
