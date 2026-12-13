"use client";

import { useEffect, useRef } from "react";
import { readInk } from "./dither";
import { acquireSurface, releaseSurface } from "./dither-surface";
import { AMBIENT_CELL as CELL } from "./renderers";

/*
 * A faint, living field in the margin left of the story: soft forms drifting in
 * a flowing grain. It stays still on screen while the chapters scroll past, ends
 * where the story ends, and only appears where that margin is wide enough to hold it.
 */

// It drifts slowly; a low frame rate is indistinguishable and costs a quarter less.
const FRAME_MS = 1000 / 15;
// Narrower margins than this get no field.
const MIN_WIDTH = 48;

export function AmbientDither() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const text = canvas?.parentElement;
    const masthead = document.querySelector(".masthead");
    if (!canvas || !text || !masthead) return;
    // Pixels are drawn in the shared dither worker.
    const surface = acquireSurface(canvas);

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let ready = false;
    let ink = readInk();

    // The margin between the viewport's left edge and the text, below the masthead.
    const layout = () => {
      const top = masthead.getBoundingClientRect().bottom;
      width = text.getBoundingClientRect().left - 24;
      height = Math.max(0, window.innerHeight - top);
      canvas.hidden = width < MIN_WIDTH;
      ready = !canvas.hidden;
      if (!ready) return;
      cols = Math.ceil(width / CELL);
      rows = Math.max(1, Math.ceil(height / CELL));
      Object.assign(canvas.style, {
        top: `${top}px`,
        width: `${cols * CELL}px`,
        height: `${rows * CELL}px`,
      });
    };

    const render = (t: number) => {
      if (ready) surface.draw({ program: "ambient", width, height, cols, rows, t, ink });
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    const now = () => (reducedMotion.matches ? 0 : ((performance.now() - start) / 1000) * 0.75);
    let frame = 0;
    let last = -Infinity;
    let covered = false;
    const loop = (time: number) => {
      frame = 0;
      if (!ready || covered || reducedMotion.matches) return;
      frame = requestAnimationFrame(loop);
      if (time - last < FRAME_MS) return;
      last = time;
      render(now());
    };

    // Cut the field off where the story text ends, so it leaves with the last chapter.
    const clip = () => {
      if (!ready) return;
      const overhang = window.innerHeight - text.getBoundingClientRect().bottom;
      covered = overhang >= height;
      if (!frame && !covered && !reducedMotion.matches) frame = requestAnimationFrame(loop);
      canvas.style.clipPath = overhang > 0 ? `inset(0 0 ${overhang}px 0)` : "";
    };
    window.addEventListener("scroll", clip, { passive: true });

    const relayout = () => {
      layout();
      clip();
      render(now());
    };
    relayout();
    reducedMotion.addEventListener("change", relayout);
    window.addEventListener("resize", relayout);
    const theme = new MutationObserver(() => {
      ink = readInk();
      render(now());
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    return () => {
      cancelAnimationFrame(frame);
      releaseSurface(canvas);
      reducedMotion.removeEventListener("change", relayout);
      window.removeEventListener("resize", relayout);
      window.removeEventListener("scroll", clip);
      theme.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="ambient-dither" aria-hidden="true" />;
}
