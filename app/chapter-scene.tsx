"use client";

import { useEffect, useRef } from "react";

// Size of one dither dot in CSS pixels.
const CELL = 3;
// Ambient frame rate for a scene on screen.
const FRAME_MS = 1000 / 30;
// How long a chapter's scene takes to materialise once the chapter arrives.
const REVEAL_SECONDS = 1.6;
// Text that scenes must keep clear of, used to find the free column on wide screens.
const TEXT = ".story-header__intro p, .story-section__body";
// Below this much free width beside the text, scenes become a band above it.
const MIN_COLUMN = 140;

// 8x8 ordered (Bayer) threshold matrix, normalised to 0..1.
const BAYER = (() => {
  const base = [
    0, 32, 8, 40, 2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ];
  return Float32Array.from(base, (v) => (v + 0.5) / 64);
})();

const easeInOut = (x: number) => x * x * (3 - 2 * x);

// A stable pseudo-random value per dot, so each dot appears at its own moment.
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const smoothstep = (e0: number, e1: number, v: number) => {
  const x = Math.min(Math.max((v - e0) / (e1 - e0), 0), 1);
  return x * x * (3 - 2 * x);
};

// A crisp dithered stroke with a soft halo, by distance from its centre line (px).
const stroke = (d: number) => {
  const d2 = d * d;
  return 0.95 * Math.exp(-d2 / 14) + 0.28 * Math.exp(-d2 / 320);
};

// A glowing point with rings travelling outward.
const spark = (dx: number, dy: number, t: number, size = 1) => {
  const d = Math.sqrt(dx * dx + dy * dy) / size;
  if (d > 240) return 0;
  const rings = Math.max(0, Math.sin(d * 0.07 - t * 1.6)) ** 3;
  return 1.1 * Math.exp(-(d * d) / 140) + 0.45 * Math.exp(-d / 80) * rings;
};

// Fade a vertical span in and out so no scene touches its region's edges.
const span = (y: number, from: number, to: number, soft = 40) =>
  smoothstep(from, from + soft, y) * smoothstep(to, to - soft, y);

/**
 * One scene per chapter. x: px from the region's centre; y: px from its top;
 * w: half-width; h: height; t: ambient time; r: arrival progress 0..1.
 * Returns a density 0..1.
 */
type Scene = (x: number, y: number, w: number, h: number, t: number, r: number) => number;

const SCENES: Scene[] = [
  // Intro, curiosity: a thread drops from above into a single spark.
  (x, y, w, h, t) => {
    const sparkY = h * 0.5;
    const sway = 0.25 * w * Math.sin((y / sparkY) * Math.PI) * Math.sin(t * 0.4);
    const thread = y < sparkY ? stroke(x - sway) * span(y, h * 0.08, sparkY + 40) : 0;
    return thread + spark(x, y - sparkY, t);
  },

  // 01 Beginning: one thread splits into two paths, each ending in a new start.
  (x, y, w, h, t) => {
    const fork = h * 0.38;
    const end = h * 0.74;
    const apart = 0.6 * w * smoothstep(fork, end - 40, y);
    const reach = span(y, h * 0.08, end + 30);
    const seeds = spark(x + 0.6 * w, y - end, t, 0.55) + spark(x - 0.6 * w, y - end, t + 0.8, 0.55);
    return reach * (stroke(x + apart) + stroke(x - apart)) + seeds;
  },

  // 02 Ownership: the whole lifecycle, a loop of stages with work travelling round it.
  (x, y, w, h, t) => {
    const cy = h * 0.5;
    const r = Math.min(0.85 * w, h * 0.36);
    const dy = y - cy;
    if (Math.abs(dy) > r + 60) return 0;
    const d = Math.sqrt(x * x + dy * dy);
    const angle = Math.atan2(dy, x);
    const travel = (0.5 + 0.5 * Math.cos(angle - t * 0.7)) ** 6;
    let stages = 0;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - Math.PI / 4;
      const sx = x - r * Math.cos(a);
      const sy = dy - r * Math.sin(a);
      stages += 1.2 * Math.exp(-(sx * sx + sy * sy) / 70);
    }
    return stroke(d - r) * (0.45 + 0.7 * travel) + stages;
  },

  // 03 Production: parallel services, live signals pulsing down every lane.
  (x, y, w, h, t) => {
    const reach = span(y, h * 0.12, h * 0.88, 60);
    if (reach === 0) return 0;
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const lane = (i - 2) * 0.4 * w;
      const packet = Math.max(0, Math.sin(y * 0.018 - t * 2.4 + i * 1.9)) ** 8;
      v += stroke(x - lane) * (0.45 + 1.1 * packet);
    }
    return reach * v;
  },

  // 04 Now: everything underneath, a topographic map of a complex system.
  (x, y, w, h, t) => {
    const reach = span(y, h * 0.1, h * 0.9, 60);
    if (reach === 0) return 0;
    const g = (cx: number, cy: number, r: number) => {
      const dx = x - cx * w;
      const dy = y - cy * h;
      return Math.exp(-(dx * dx + dy * dy) / (r * r));
    };
    // Keep the hills in proportion when the scene is a short, wide band.
    const size = Math.min(w, h * 0.45);
    const height =
      g(0.2 + 0.08 * Math.sin(t * 0.15), 0.32, size * 0.9) +
      0.75 * g(-0.35, 0.58 + 0.02 * Math.cos(t * 0.12), size * 0.7) +
      0.55 * g(0.4, 0.74, size * 0.55);
    const level = height * 7 - t * 0.2;
    const contour = Math.exp(-((level - Math.round(level)) ** 2) / 0.008);
    return reach * smoothstep(0.03, 0.15, height) * (0.12 * height + 0.85 * contour);
  },

  // Footer, the next conversation: the sun rises over open ground rolling toward you.
  (x, y, w, h, t, r) => {
    const rise = easeInOut(r);
    const sides = smoothstep(w + 20, w * 0.8, Math.abs(x));
    const horizon = h * 0.62 + 5 * Math.sin(x * 0.012 + t * 0.15) + 3 * Math.sin(x * 0.031 - t * 0.1);
    const d = y - horizon;
    if (d > 0) {
      const depth = d / (h - horizon);
      const furrow = 0.55 + 0.45 * Math.sin(Math.sqrt(d) * 9 - t * 1.2);
      return sides * smoothstep(0, 0.5, r) * (0.15 + 0.55 * depth) * furrow;
    }
    const radius = Math.min(h * 0.2, w * 0.35, 90);
    const sunY = horizon + radius - rise * h * 0.38;
    const dist = Math.hypot(x, y - sunY);
    const disc = smoothstep(radius + 2, radius - 6, dist) * (0.55 + 0.35 * (1 - (y - (sunY - radius)) / (2 * radius)));
    const glow = dist > radius ? 0.5 * Math.exp(-(dist - radius) / 40) : 0;
    const rings = dist > radius ? 0.25 * Math.exp(-(dist - radius) / 120) * Math.max(0, Math.sin(dist * 0.06 - t * 1.4)) ** 3 : 0;
    const haze = 0.22 * Math.exp(d / 22);
    return sides * (rise * (disc + glow + rings) + haze * smoothstep(0, 0.4, r));
  },
];

const LAST = SCENES.length - 1;

/** The dither scene for one chapter, placed in that chapter's empty space. */
export function ChapterScene({ scene }: { scene: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const chapter = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !chapter || !ctx) return;

    const draw = SCENES[scene];
    let cols = 0;
    let rows = 0;
    let width = 0;
    let height = 0;
    let image: ImageData | undefined;
    let pixels = new Uint32Array(0);
    let ink = 0;

    // Wide screens: the free column right of the text. Narrow screens: a band
    // above the chapter's text. The footer: the full width below its content.
    const layout = () => {
      const box = chapter.getBoundingClientRect();
      const content = Array.from(chapter.children).filter((el) => el !== canvas);
      const textRight = Math.max(...Array.from(document.querySelectorAll(TEXT), (el) => el.getBoundingClientRect().right));
      const columnLeft = textRight + 32;
      const columnRight = window.innerWidth - 40;

      let left: number;
      let top: number;
      if (scene === LAST) {
        const contentBottom = Math.max(...content.map((el) => el.getBoundingClientRect().bottom));
        // Edge to edge across the viewport, past the page gutters.
        left = 0;
        top = contentBottom + 24;
        width = document.documentElement.clientWidth;
        height = box.bottom - top;
      } else if (columnRight - columnLeft >= MIN_COLUMN) {
        left = columnLeft;
        top = box.top;
        width = columnRight - columnLeft;
        height = box.height;
      } else {
        const contentTop = Math.min(...content.map((el) => el.getBoundingClientRect().top));
        left = box.left;
        top = box.top;
        width = box.width;
        height = contentTop - box.top - 12;
      }
      width = Math.max(0, width);
      height = Math.max(0, height);

      cols = Math.ceil(width / CELL);
      rows = Math.ceil(height / CELL);
      canvas.width = Math.max(1, cols);
      canvas.height = Math.max(1, rows);
      Object.assign(canvas.style, {
        left: `${left - box.left}px`,
        top: `${top - box.top}px`,
        width: `${cols * CELL}px`,
        height: `${rows * CELL}px`,
      });
      image = cols && rows ? ctx.createImageData(cols, rows) : undefined;
      pixels = image ? new Uint32Array(image.data.buffer) : new Uint32Array(0);
    };

    const readInk = () => {
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      // ImageData is little-endian RGBA on every browser platform.
      ink = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    };

    let reveal = 0;

    const render = (t: number) => {
      if (!image) return;
      pixels.fill(0);
      if (reveal > 0) {
        const half = width / 2;
        // Dots materialise in place, scattered, brightening as they land.
        // The footer's sunrise animates itself instead.
        const dissolves = scene !== LAST && reveal < 1;
        const shown = easeInOut(reveal) * 1.1;
        for (let y = 0; y < rows; y++) {
          const py = y * CELL;
          const row = y * cols;
          const bayerRow = (y & 7) * 8;
          for (let x = 0; x < cols; x++) {
            let fill = 1;
            if (dissolves) {
              const lag = shown - hash(x, y);
              if (lag <= 0) continue;
              fill = 1 + 0.8 * Math.exp(-lag * 12);
            }
            const v = draw(x * CELL - half, py, half, height, t, reveal) * fill;
            if (v > BAYER[bayerRow + (x & 7)]) pixels[row + x] = ink;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const startTime = performance.now();
    const now = () => (reducedMotion.matches ? 0 : (performance.now() - startTime) / 1000);
    let frame = 0;
    let visible = false;
    let arrived = false;
    let previous = 0;
    let last = -Infinity;

    const loop = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (arrived && reveal < 1) reveal = Math.min(1, reveal + Math.min((time - previous) / 1000, 0.1) / REVEAL_SECONDS);
      previous = time;
      if (time - last >= FRAME_MS) {
        last = time;
        render(now());
      }
      // Keep animating while revealing or with ambient motion; otherwise stay still.
      if (reveal < 1 || !reducedMotion.matches) frame = requestAnimationFrame(loop);
    };

    const wake = () => {
      if (visible && !frame) {
        previous = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };

    layout();
    readInk();
    render(0);

    // Run only while on screen.
    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    onScreen.observe(chapter);

    // The chapter arrives once it fills most of the screen: its text and its scene come in together.
    document.documentElement.dataset.reveal = "";
    const arrival = new IntersectionObserver(
      ([entry]) => {
        // Also count a chapter already above the viewport (e.g. a restored scroll position).
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
        arrived = true;
        if (reducedMotion.matches) reveal = 1;
        chapter.dataset.revealed = "";
        arrival.disconnect();
        render(now());
        wake();
      },
      { rootMargin: "0px 0px -45% 0px" },
    );
    arrival.observe(chapter);

    const relayout = () => {
      layout();
      render(now());
    };
    const resize = new ResizeObserver(relayout);
    resize.observe(chapter);
    window.addEventListener("resize", relayout);

    // Repaint synchronously on theme change so view-transition snapshots match.
    const theme = new MutationObserver(() => {
      readInk();
      render(now());
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    return () => {
      cancelAnimationFrame(frame);
      onScreen.disconnect();
      arrival.disconnect();
      resize.disconnect();
      theme.disconnect();
      window.removeEventListener("resize", relayout);
    };
  }, [scene]);

  return <canvas ref={ref} className="chapter-scene" aria-hidden="true" />;
}
