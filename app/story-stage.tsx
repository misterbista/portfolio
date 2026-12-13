"use client";

import { useEffect, useRef, useState } from "react";
import { readInk, smoothstep } from "./dither";
import { acquireSurface, releaseSurface } from "./dither-surface";
import { BASE, stageGeometry } from "./renderers";
import { SCENES } from "./scenes";

/*
 * The story stage: one sticky dither canvas beside the text. The story runs
 * from curiosity to clarity, so the picture literally gains resolution: each
 * chapter renders with smaller dots than the last. A lens (pointer or tap)
 * shows the page at full resolution and what lies underneath it.
 */

const FRAME_MS = 1000 / 30;
const LENS_RADIUS = 92;
// Story blocks in the text column, in reading order; one per entry in CHAPTERS.
const CHAPTER_SELECTOR = ".story-text > .story-header, .story-text > .story-section";

// Dot sizes and fit for each chapter's scene live with the renderer (STAGE_LOOK).
const CHAPTERS = [
  { chapter: "Introduction", title: "Move or tap to explore" },
  { chapter: "My first request", title: "Two beginnings" },
  { chapter: "Beyond the ticket", title: "The whole lifecycle" },
  { chapter: "When things slow down", title: "Live systems" },
  { chapter: "What I’m building", title: "What lies underneath" },
];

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
    if (!stage || !canvas) return;
    // Pixels are drawn in the shared dither worker; this effect only decides what to draw.
    const surface = acquireSurface(canvas);

    const chapters = Array.from(document.querySelectorAll<HTMLElement>(CHAPTER_SELECTOR)).slice(0, SCENES.length);
    const stackedLayout = window.matchMedia("(max-width: 820px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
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
      canvas.style.width = "100%";
      canvas.style.height = `${rows * BASE}px`;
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

    const render = (t: number, dt = 0) => {
      if (!cols) return;
      const stacked = stackedLayout.matches;
      const { usable, s, cx, middle } = stageGeometry({ width, height, insetTop, insetBottom, stacked, position: shownPosition });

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

      surface.draw({
        program: "stage",
        width,
        height,
        cols,
        rows,
        insetTop,
        insetBottom,
        stacked,
        position: shownPosition,
        scale,
        progress,
        focus,
        t,
        lens: { x: lens.x, y: lens.y, r: lens.r },
        ink,
      });
    };

    let sceneTime = 0;
    let lastInput = performance.now();
    let dirty = true;
    const wake = () => {
      dirty = true;
      lastInput = performance.now();
      if (visible && !frame) frame = requestAnimationFrame(loop);
    };
    const onScroll = () => {
      if (stackedLayout.matches) {
        const collapse = Math.min(window.innerHeight, Math.max(0, window.scrollY * 0.4));
        stage.style.setProperty("--collapse", collapse + "px");
      }
      wake();
    };
    let frame = 0;
    let last = -Infinity;
    let visible = true;

    const loop = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (time - last < FRAME_MS) {
        frame = requestAnimationFrame(loop);
        return;
      }
      const idle = time - lastInput;
      // Once the artwork settles, leave the last frame on screen until input.
      if (!dirty && idle > 3000 && shownPosition === position) return;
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
      for (let i = 0; i < focus.length; i++) focus[i] += (focusTarget[i] - focus[i]) * (still ? 1 : 0.15);

      if (lens.steerUntil && time > lens.steerUntil) {
        steering = false;
        lens.steerUntil = 0;
      }
      if (!still && !steering) phase += dt * 0.00036 * activity;
      render(sceneTime, dt);
      if (!still || lens.steerUntil) frame = requestAnimationFrame(loop);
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

    // Keep chapter layout changes in sync with the reading line.
    const contentObserver = new ResizeObserver(wake);
    chapters.forEach((chapter) => contentObserver.observe(chapter));

    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    });
    onScreen.observe(stage);

    // Resizing clears the canvas. Repaint before the browser presents this
    // frame, even when the animation loop is throttled during a scroll.
    const sizeObserver = new ResizeObserver(() => {
      resize();
      measure();
      render(sceneTime);
      wake();
    });
    sizeObserver.observe(stage);
    const theme = new MutationObserver(() => {
      ink = readInk();
      render(sceneTime);
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    resize();
    ink = readInk();
    measure();
    shownPosition = position;
    render(0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reducedMotion.addEventListener("change", wake);
    stage.addEventListener("pointermove", wake);
    stage.addEventListener("pointerdown", wake);
    stage.addEventListener("pointerleave", wake);
    for (const el of focusables) {
      el.addEventListener("focus", wake);
      el.addEventListener("blur", wake);
      el.addEventListener("pointerenter", wake);
      el.addEventListener("pointerleave", wake);
    }

    return () => {
      cancelAnimationFrame(frame);
      releaseSurface(canvas);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reducedMotion.removeEventListener("change", wake);
      stage.removeEventListener("pointermove", wake);
      stage.removeEventListener("pointerdown", wake);
      stage.removeEventListener("pointerleave", wake);
      arrivals.disconnect();
      contentObserver.disconnect();
      onScreen.disconnect();
      sizeObserver.disconnect();
      theme.disconnect();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      for (const el of focusables) {
        el.removeEventListener("focus", wake);
        el.removeEventListener("blur", wake);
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
