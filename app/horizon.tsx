"use client";

import { useEffect, useRef } from "react";
import { network } from "./scenes";
import { BAYER, readInk, smoothstep } from "./dither";

/*
 * The closing image: at the end of the story the picture is at its sharpest.
 * A sun rises over open ground rolling toward the reader, edge to edge below
 * the footer's invitation.
 */

const CELL = 2;
const FRAME_MS = 1000 / 30;
const RISE_SECONDS = 2.4;

// x: px from centre; y: px from top; w: half-width; h: height; r: rise 0..1.
const sunrise = (x: number, y: number, w: number, h: number, t: number, r: number) => {
  const rise = r * r * (3 - 2 * r);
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

export function Horizon() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const footer = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !footer || !ctx) return;

    let cols = 0;
    let rows = 0;
    let width = 0;
    let height = 0;
    let image: ImageData | undefined;
    let pixels = new Uint32Array(0);
    let ink = 0;

    // Fill the open space below the footer's content, edge to edge across the viewport.
    const layout = () => {
      const box = footer.getBoundingClientRect();
      const content = Array.from(footer.children).filter((el) => el !== canvas);
      const top = Math.max(...content.map((el) => el.getBoundingClientRect().bottom)) + 24;
      width = document.documentElement.clientWidth;
      height = Math.max(0, box.bottom - top);
      cols = Math.max(1, Math.ceil(width / CELL));
      rows = Math.max(1, Math.ceil(height / CELL));
      canvas.width = cols;
      canvas.height = rows;
      Object.assign(canvas.style, {
        left: `${-box.left}px`,
        top: `${top - box.top}px`,
        width: `${cols * CELL}px`,
        height: `${rows * CELL}px`,
      });
      image = ctx.createImageData(cols, rows);
      pixels = new Uint32Array(image.data.buffer);
    };

    let rise = 0;

    const render = (t: number) => {
      if (!image) return;
      pixels.fill(0);
      if (rise > 0) {
        const half = width / 2;
        for (let y = 0; y < rows; y++) {
          const row = y * cols;
          const bayerRow = (y & 7) * 8;
          for (let x = 0; x < cols; x++) {
            if (sunrise(x * CELL - half, y * CELL, half, height, t, rise) > BAYER[bayerRow + (x & 7)]) {
              pixels[row + x] = ink;
            }
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    const now = () => (reducedMotion.matches ? 0 : (performance.now() - start) / 1000);
    let frame = 0;
    let visible = false;
    let arrived = false;
    let previous = 0;
    let last = -Infinity;

    const loop = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (arrived && rise < 1) rise = Math.min(1, rise + Math.min((time - previous) / 1000, 0.1) / RISE_SECONDS);
      previous = time;
      if (time - last >= FRAME_MS) {
        last = time;
        render(now());
      }
      if (rise < 1 || !reducedMotion.matches) frame = requestAnimationFrame(loop);
    };

    const wake = () => {
      if (visible && !frame) {
        previous = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };

    layout();
    ink = readInk(ctx);
    render(0);

    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    onScreen.observe(footer);

    // The footer's text and its sunrise arrive together.
    const arrival = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
        arrived = true;
        if (reducedMotion.matches) rise = 1;
        footer.dataset.revealed = "";
        arrival.disconnect();
        wake();
      },
      { rootMargin: "0px 0px -45% 0px" },
    );
    arrival.observe(footer);

    const relayout = () => {
      layout();
      render(now());
    };
    const resize = new ResizeObserver(relayout);
    resize.observe(footer);
    window.addEventListener("resize", relayout);

    const theme = new MutationObserver(() => {
      ink = readInk(ctx);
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
  }, []);

  return <canvas ref={ref} className="horizon" aria-hidden="true" />;
}
