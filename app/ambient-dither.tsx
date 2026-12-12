"use client";

import { useEffect, useRef } from "react";
import { BAYER, readInk, smoothstep } from "./dither";

/*
 * A faint, living field in the margin left of the story: soft forms drifting in
 * a flowing grain. It stays still on screen while the chapters scroll past, ends
 * where the story ends, and only appears where that margin is wide enough to hold it.
 */

const CELL = 4;
const FRAME_MS = 1000 / 20;
// Narrower margins than this get no field.
const MIN_WIDTH = 48;

const field = (x: number, y: number, w: number, h: number, t: number) => {
  // Forms sized to the margin's height, so a narrow strip still holds soft shapes.
  const size = Math.max(w, h * 0.35);
  let v = 0;
  for (let i = 0; i < 3; i++) {
    const cx = w * (0.4 + 0.35 * Math.sin(t * 0.031 + i * 2.1));
    const cy = h * (0.5 + 0.4 * Math.cos(t * 0.024 + i * 1.3));
    const r = size * (0.5 + 0.1 * Math.sin(t * 0.05 + i));
    const dx = x - cx;
    const dy = y - cy;
    v += 0.3 * Math.exp(-(dx * dx + dy * dy) / (r * r));
  }
  const grain = 0.8 + 0.2 * Math.sin(x * 0.021 + y * 0.013 + Math.sin(y * 0.004 + t * 0.12) * 3 - t * 0.3);
  // Fade out toward the text.
  return v * grain * smoothstep(w, w - 64, x);
};

export function AmbientDither() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const text = canvas?.parentElement;
    const masthead = document.querySelector(".masthead");
    if (!canvas || !ctx || !text || !masthead) return;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let image: ImageData | undefined;
    let pixels = new Uint32Array(0);
    let ink = readInk(ctx);

    // The margin between the viewport's left edge and the text, below the masthead.
    const layout = () => {
      const top = masthead.getBoundingClientRect().bottom;
      width = text.getBoundingClientRect().left - 24;
      height = Math.max(0, window.innerHeight - top);
      canvas.hidden = width < MIN_WIDTH;
      if (canvas.hidden) {
        image = undefined;
        return;
      }
      cols = Math.ceil(width / CELL);
      rows = Math.max(1, Math.ceil(height / CELL));
      canvas.width = cols;
      canvas.height = rows;
      Object.assign(canvas.style, {
        top: `${top}px`,
        width: `${cols * CELL}px`,
        height: `${rows * CELL}px`,
      });
      image = ctx.createImageData(cols, rows);
      pixels = new Uint32Array(image.data.buffer);
    };

    const render = (t: number) => {
      if (!image) return;
      for (let y = 0; y < rows; y++) {
        const row = y * cols;
        const bayerRow = (y & 7) * 8;
        for (let x = 0; x < cols; x++) {
          pixels[row + x] = field(x * CELL, y * CELL, width, height, t) > BAYER[bayerRow + (x & 7)] ? ink : 0;
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    const now = () => (reducedMotion.matches ? 0 : ((performance.now() - start) / 1000) * 0.75);
    let frame = 0;
    let last = -Infinity;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (reducedMotion.matches || time - last < FRAME_MS) return;
      last = time;
      render(now());
    };

    layout();
    render(0);
    frame = requestAnimationFrame(loop);

    // Cut the field off where the story text ends, so it leaves with the last chapter.
    const clip = () => {
      const overhang = window.innerHeight - text.getBoundingClientRect().bottom;
      canvas.style.clipPath = overhang > 0 ? `inset(0 0 ${overhang}px 0)` : "";
    };
    clip();
    window.addEventListener("scroll", clip, { passive: true });

    const relayout = () => {
      layout();
      clip();
      render(now());
    };
    window.addEventListener("resize", relayout);
    const theme = new MutationObserver(() => {
      ink = readInk(ctx);
      render(now());
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", relayout);
      window.removeEventListener("scroll", clip);
      theme.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="ambient-dither" aria-hidden="true" />;
}
