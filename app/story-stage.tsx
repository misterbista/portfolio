"use client";

import { useEffect, useRef, useState } from "react";
import { BAYER, readInk, smoothstep } from "./dither";
import { SCENES, grid, network, setLineWidth } from "./scenes";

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
  { chapter: "My Story", title: "Behind the screen", cell: 12, mobileScale: 0.54 },
  { chapter: "Beginning", title: "Two beginnings", cell: 10, mobileScale: 0.43 },
  { chapter: "Ownership", title: "The whole lifecycle", cell: 8, mobileScale: 0.53 },
  { chapter: "Production", title: "Live systems", cell: 6, mobileScale: 0.38 },
  { chapter: "Now", title: "What lies underneath", cell: 4, mobileScale: 0.32 },
];

const scaledCell = (cell: number, scale: number) => Math.max(BASE, Math.round((cell * scale) / BASE) * BASE);

type Lens = { x: number; y: number; r: number; steerUntil: number };

export function StoryStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(0);
  // A rail button under the pointer previews its chapter's title in the caption.
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const preview = hovered ?? focused;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!stage || !canvas || !ctx) return;

    const chapters = Array.from(document.querySelectorAll<HTMLElement>(CHAPTER_SELECTOR)).slice(0, SCENES.length);
    const stackedLayout = window.matchMedia("(max-width: 820px)");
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
      insetBottom = rail ? box.bottom - rail.top + 4 : 0;
      // Small stages use proportionally smaller dots, so resolution reads the same everywhere.
      scale = Math.min(Math.max(Math.min(width, height) / 600, 0.5), 1);
      cols = Math.max(1, Math.ceil(width / BASE));
      rows = Math.max(1, Math.ceil(height / BASE));
      if (canvas.width === cols && canvas.height === rows && image) return;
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
    const firstHeading = chapters[1]?.querySelector("h2");
    const measure = () => {
      const vh = window.innerHeight;
      const stageBox = stage.getBoundingClientRect();
      // On phones the stage sits on top, so the reading line is in the space below it.
      const stacked = stackedLayout.matches;
      const line = stacked ? stageBox.bottom + (vh - stageBox.bottom) * 0.35 : vh * 0.5;
      // Wait until the outgoing text has passed behind its sticky heading.
      // Ease between whole scenes so pausing here never leaves two drawings overlaid.
      const mobileBoundary = stacked ? stageBox.bottom + (firstHeading?.offsetHeight ?? 0) : 0;
      let next = 0;
      chapters.forEach((el, i) => {
        const box = el.getBoundingClientRect();
        progress[i] = Math.min(Math.max((line - box.top) / box.height, 0), 1);
        if (i === 0) return;
        if (stacked) {
          if (box.top <= mobileBoundary) next = i;
        } else {
          next += smoothstep(line + vh * 0.14, line - vh * 0.14, box.top);
        }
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

    // The lens keeps its own clock so it can drift after the scene settles.
    let phase = 0;
    const lens: Lens = { x: 0, y: 0, r: 0, steerUntil: 0 };
    let steering = false;
    let targetX = 0;
    let targetY = 0;
    const placeLens = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      targetX = event.clientX - box.left;
      targetY = event.clientY - box.top;
      if (lens.r < 2 || event.pointerType === "touch") {
        lens.x = targetX;
        lens.y = targetY;
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      // A finger only steers the lens while it is down.
      if (event.pointerType === "touch" && !event.buttons) return;
      // Step aside over the chapter rail, so its numbers stay readable.
      if ((event.target as Element).closest(".story-stage__rail")) {
        steering = false;
        return;
      }
      steering = true;
      placeLens(event);
      lens.steerUntil = event.pointerType === "touch" ? 0 : performance.now() + 1200;
    };
    const onPointerLeave = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      steering = false;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || (event.target as Element).closest(".story-stage__rail")) return;
      steering = true;
      placeLens(event);
      lens.steerUntil = 0;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        steering = false;
        wake();
      }
    };
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);

    const value = (scene: number, x: number, y: number, s: number, t: number) =>
      SCENES[scene](x, y, s, t, progress[scene], focus);

    const render = (t: number, dt = 0) => {
      if (!image) return;
      pixels.fill(0);
      const from = Math.min(Math.floor(shownPosition), SCENES.length - 1);
      const to = Math.min(from + 1, SCENES.length - 1);
      const blend = shownPosition - from;
      const usable = Math.max(1, height - insetTop - insetBottom);
      // Each drawing has a different vertical extent. Fit it between the caption
      // and controls, interpolating the scale during chapter transitions.
      const stacked = stackedLayout.matches;
      const mobileScale = CHAPTERS[from].mobileScale * (1 - blend) + CHAPTERS[to].mobileScale * blend;
      const wide = stacked ? 0 : smoothstep(1.15, 1.65, width / height);
      const s = stacked
        ? Math.min(width, usable) * mobileScale
        : Math.min(width, usable) * 0.42 * (1 - wide) + Math.min(width, height) * 0.52 * wide;
      const edge = stacked ? Math.min(24, usable * 0.13) : 40 - 26 * wide;
      const cx = width / 2;
      const middle = insetTop + usable / 2;
      const cy = middle + (height / 2 - middle) * wide;

      const sample = (x: number, y: number) => {
        let v = 0;
        if (blend < 0.999) v += value(from, x, y, s, t) * (1 - blend);
        if (blend > 0.001) v += value(to, x, y, s, t) * blend;
        return v;
      };

      // Soft edges so the stage melts into the page.
      const fade = (px: number, py: number) =>
        smoothstep(insetTop, insetTop + edge, py) *
        smoothstep(height - insetBottom, height - insetBottom - edge, py) *
        smoothstep(0, 40, px) *
        smoothstep(width, width - 24, px);

      // Let each scene dissolve on its own grid so dots never jump size mid-transition.
      const faintInk = (ink & 0xffffff) | (145 << 24);
      const drawScene = (scene: number, weight: number) => {
        if (weight <= 0.001) return;
        const cell = scaledCell(CHAPTERS[scene].cell, scale);
        const block = cell / BASE;
        const sharpness = smoothstep(0.15, 0.85, progress[scene]);
        setLineWidth(Math.max(3.5, cell * (0.75 - 0.12 * sharpness)));
        for (let by = 0; by * block < rows; by++) {
          const py = (by + 0.5) * cell;
          for (let bx = 0; bx * block < cols; bx++) {
            const px = (bx + 0.5) * cell;
            const density = value(scene, px - cx, py - cy, s, t);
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

      // Keep the whole lens inside the artwork, including during mobile resizing.
      const limit = Math.max(0, Math.min(width / 2 - 4, usable / 2 - 4, usable * 0.33));
      const radius = Math.min(limit, LENS_RADIUS * (steering ? 1 : 0.8));
      const instant = reducedMotion.matches || !lens.r;
      const follow = instant ? 1 : 1 - Math.exp(-dt / (steering ? 56 : 480));
      lens.r = Math.min(limit, lens.r + (radius - lens.r) * follow);
      const pad = lens.r + 3;
      const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
      const spanX = Math.min(s * 0.62, cx - pad);
      const spanY = Math.min(s * 0.55, usable / 2 - pad);
      const restX = cx + spanX * Math.cos(phase);
      const restY = middle + spanY * Math.sin(phase);
      lens.x = clamp(lens.x + ((steering ? targetX : restX) - lens.x) * follow, pad, width - pad);
      lens.y = clamp(lens.y + ((steering ? targetY : restY) - lens.y) * follow, insetTop + pad, height - insetBottom - pad);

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
      ctx.putImageData(image, 0, 0);
    };

    let sceneTime = 0;
    let lastInput = performance.now();
    let dirty = true;
    const wake = () => {
      dirty = true;
      lastInput = performance.now();
    };
    const onScroll = () => {
      const collapse = Math.min(window.innerHeight, Math.max(0, window.scrollY * 0.4));
      stage.style.setProperty("--collapse", collapse + "px");
      wake();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reducedMotion.addEventListener("change", wake);
    stage.addEventListener("pointermove", wake);
    stage.addEventListener("pointerdown", wake);
    stage.addEventListener("pointerleave", wake);
    for (const el of focusables) {
      el.addEventListener("pointerenter", wake);
      el.addEventListener("pointerleave", wake);
    }
    let frame = 0;
    let last = -Infinity;
    let visible = true;

    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || time - last < FRAME_MS) return;
      const idle = time - lastInput;
      if (reducedMotion.matches && !dirty && idle > 2400 && shownPosition === position) return;
      dirty = false;
      const dt = Math.min(80, time - last);
      last = time;
      measure();
      const still = reducedMotion.matches;
      const activity = 1 - smoothstep(600, 2300, idle);
      sceneTime = still ? 0 : sceneTime + dt * 0.00075 * activity;
      const ease = still ? 1 : 1 - Math.exp(-dt * (0.005 + Math.abs(position - shownPosition) * 0.006));
      shownPosition += (position - shownPosition) * ease;
      if (Math.abs(position - shownPosition) < 0.002) shownPosition = position;
      for (let i = 0; i < focus.length; i++) focus[i] += (focusTarget[i] - focus[i]) * 0.15;

      if (lens.steerUntil && time > lens.steerUntil) {
        steering = false;
        lens.steerUntil = 0;
      }
      if (!still && !steering) phase += dt * 0.00036;
      render(sceneTime, dt);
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

    // Resizing clears the canvas. Repaint before the browser presents this
    // frame, even when the animation loop is throttled during a scroll.
    const sizeObserver = new ResizeObserver(() => {
      resize();
      render(sceneTime);
      wake();
    });
    sizeObserver.observe(stage);
    const theme = new MutationObserver(() => {
      ink = readInk(ctx);
      render(sceneTime);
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
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reducedMotion.removeEventListener("change", wake);
      stage.removeEventListener("pointermove", wake);
      stage.removeEventListener("pointerdown", wake);
      stage.removeEventListener("pointerleave", wake);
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
        el.removeEventListener("pointerenter", wake);
        el.removeEventListener("pointerleave", wake);
        el.removeEventListener("pointerenter", onFocusIn);
        el.removeEventListener("pointerleave", onFocusOut);
        el.removeEventListener("focus", onFocusIn);
        el.removeEventListener("blur", onFocusOut);
      }
    };
  }, []);

  const goTo = (index: number) => {
    const target = document.querySelectorAll(CHAPTER_SELECTOR)[index];
    target?.scrollIntoView({ behavior: "auto", block: "start" });
  };

  return (
    <aside className="story-stage" aria-label="Story illustration">
      <div className="story-stage__frame" ref={stageRef}>
        <canvas className="story-stage__canvas" ref={canvasRef} aria-hidden="true" />
        <p className="story-stage__caption" data-preview={preview !== null ? "" : undefined}>
          {preview === null ? CHAPTERS[active].title : CHAPTERS[preview].chapter}
        </p>
        <nav className="story-stage__rail" aria-label="Chapters">
          {CHAPTERS.map((c, i) => (
            <button
              key={c.title}
              type="button"
              aria-current={i === active ? "step" : undefined}
              aria-label={`Go to ${c.chapter}`}
              onClick={() => goTo(i)}
              onPointerEnter={(e) => { if (e.pointerType !== "touch") setHovered(i); }}
              onPointerLeave={() => setHovered(null)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setFocused(i); }}
              onBlur={() => setFocused(null)}
            >
              {String(i).padStart(2, "0")}
            </button>
          ))}
        </nav>
      </div>
    </aside>
  );
}
