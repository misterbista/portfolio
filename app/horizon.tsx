"use client";

import { useEffect, useRef } from "react";
import { readInk } from "./dither";
import { acquireSurface, releaseSurface } from "./dither-surface";
import { HORIZON_CELL as CELL } from "./renderers";

/*
 * The closing image: at the end of the story the picture is at its sharpest.
 * A sun rises over open ground rolling toward the reader, edge to edge below
 * the footer's invitation.
 */

const FRAME_MS = 1000 / 24;
const RISE_SECONDS = 2.4;

export function Horizon() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const footer = canvas?.parentElement;
    if (!canvas || !footer) return;
    // Pixels are drawn in the shared dither worker.
    const surface = acquireSurface(canvas);

    let cols = 0;
    let rows = 0;
    let width = 0;
    let height = 0;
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
      Object.assign(canvas.style, {
        left: `${-box.left}px`,
        top: `${top - box.top}px`,
        width: `${width}px`,
        height: `${rows * CELL}px`,
      });
    };

    let rise = 0;

    const render = (t: number) => {
      if (!cols) return;
      surface.draw({ program: "horizon", width, height, cols, rows, t, rise, ink });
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
      if (reducedMotion.matches || time - last >= FRAME_MS) {
        last = time;
        render(now());
      }
      if (rise < 1 || !reducedMotion.matches) frame = requestAnimationFrame(loop);
    };

    const wake = () => {
      if (visible && arrived && !frame) {
        previous = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };

    const relayout = () => {
      if (!visible) return;
      layout();
      ink = readInk();
      render(now());
    };

    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      relayout();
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

    const motionChanged = () => {
      if (arrived && reducedMotion.matches) rise = 1;
      wake();
    };
    reducedMotion.addEventListener("change", motionChanged);
    const resize = new ResizeObserver(relayout);
    resize.observe(footer);
    window.addEventListener("resize", relayout);

    const theme = new MutationObserver(() => {
      if (!visible) return;
      ink = readInk();
      render(now());
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    return () => {
      cancelAnimationFrame(frame);
      releaseSurface(canvas);
      reducedMotion.removeEventListener("change", motionChanged);
      onScreen.disconnect();
      arrival.disconnect();
      resize.disconnect();
      theme.disconnect();
      window.removeEventListener("resize", relayout);
    };
  }, []);

  return <canvas ref={ref} className="horizon" aria-hidden="true" />;
}
