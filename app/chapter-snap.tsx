"use client";

import { useEffect } from "react";

// The story in order: the opening, each chapter, and the footer.
const CHAPTERS = ".story-text > .story-header, .story-text > .story-section, .story-footer";
// The text that has to be read before the page moves on.
const CONTENT = ".story-header__intro, .story-section__body";
// Fallback for browsers without `scrollend`.
const IDLE_MS = 160;

// Smootherstep: speed and acceleration both start and end at zero, so the glide
// leaves rest and settles without any perceptible kick.
const smootherstep = (x: number) => x * x * x * (x * (6 * x - 15) + 10);

export function ChapterSnap() {
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 820px)");
    const story = document.querySelector<HTMLElement>(".story");
    const masthead = story?.querySelector<HTMLElement>(".masthead");
    const footer = story?.querySelector<HTMLElement>(".story-footer");
    let footerVisible = false;
    let pivot = window.scrollY;
    const showHeader = () => {
      pivot = window.scrollY;
      story?.removeAttribute("data-header-hidden");
    };
    const footerObserver = new IntersectionObserver(([entry]) => {
      footerVisible = entry.isIntersecting;
      if (footerVisible) showHeader();
    });
    if (footer) footerObserver.observe(footer);

    const updateHeader = (y: number) => {
      if (footerVisible || !mobile.matches || !story || !masthead) return;
      // Measure from the last turn so small scroll reversals don't flicker.
      if (story.hasAttribute("data-header-hidden")) {
        pivot = Math.max(pivot, y);
        if (y <= masthead.offsetHeight || pivot - y >= 10) showHeader();
      } else {
        pivot = Math.min(pivot, y);
        if (y > masthead.offsetHeight && y - pivot >= 18 && !masthead.matches(":has(:focus-visible)")) {
          story.setAttribute("data-header-hidden", "");
          pivot = y;
        }
      }
    };
    // Set the destination's scroll margin before anchor navigation starts.
    const prepareJump = (event: MouseEvent) => {
      if (!mobile.matches || !story || !(event.target instanceof Element)) return;
      const button = event.target.closest(".story-stage__rail button");
      const index = button
        ? Array.from(story.querySelectorAll(".story-stage__rail button")).indexOf(button)
        : event.target.closest(".scroll-cue") ? 1 : -1;
      if (index < 0) return;
      const target = story.querySelectorAll<HTMLElement>(CHAPTERS)[index];
      if (!target) return;
      const distance = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
      if (index === 0 || distance < -2) showHeader();
      else if (!footerVisible && distance > 2) {
        pivot = window.scrollY;
        story.setAttribute("data-header-hidden", "");
      }
    };
    let touching = false;
    let lastY = window.scrollY;
    let downward = false;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let gliding = false;

    const stop = () => {
      cancelAnimationFrame(frame);
      gliding = false;
    };

    let speed = 0;
    let lastScroll = performance.now();
    const glide = (distance: number) => {
      const from = window.scrollY;
      const duration = Math.min(640, 220 + distance * 2 / (1 + speed));
      const start = performance.now();
      gliding = true;
      const step = (time: number) => {
        const progress = Math.min((time - start) / duration, 1);
        // "instant" so each step lands exactly, regardless of the page's smooth scrolling.
        window.scrollTo({ top: from + distance * smootherstep(progress), behavior: "instant" });
        if (progress < 1) frame = requestAnimationFrame(step);
        else {
          gliding = false;
          // Land and rest: moving on again takes a fresh scroll from the reader.
          downward = false;
          lastY = window.scrollY;
        }
      };
      frame = requestAnimationFrame(step);
    };

    const settle = () => {
      if (gliding || touching || !downward || reducedMotion.matches) return;
      const chapters = Array.from(document.querySelectorAll<HTMLElement>(CHAPTERS));
      for (let i = 1; i < chapters.length; i++) {
        const next = chapters[i];
        // Where the chapter start lands when aligned (below the pinned masthead and stage).
        const offset = parseFloat(getComputedStyle(next).scrollMarginTop) || 0;
        const top = next.getBoundingClientRect().top - offset;
        if (top <= 2) continue;
        if (top > window.innerHeight * 0.18) return;
        // Move on only once the chapter's text has scrolled completely under its pinned
        // heading (or, for the opening, under the masthead and stage).
        const current = chapters[i - 1];
        const content = current.querySelector(CONTENT);
        const heading = current.querySelector(":scope > h2");
        const cover = heading ? heading.getBoundingClientRect().bottom : offset;
        if (!content || content.getBoundingClientRect().bottom <= cover + 1) glide(top);
        return;
      }
    };

    const supportsScrollEnd = "onscrollend" in window;
    // Track direction: only a reader moving forward is carried on to the next chapter.
    const onScroll = () => {
      const y = window.scrollY;
      updateHeader(Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight)));
      if (!gliding && y !== lastY) {
        const time = performance.now();
        speed = Math.min(2, Math.abs(y - lastY) / Math.max(8, time - lastScroll));
        lastScroll = time;
        downward = y > lastY;
      }
      lastY = y;
      if (supportsScrollEnd) return;
      clearTimeout(idle);
      idle = setTimeout(settle, IDLE_MS);
    };
    const onTouchStart = () => {
      touching = true;
      stop();
    };
    const onTouchEnd = () => {
      touching = false;
      if (!supportsScrollEnd) onScroll();
    };

    mobile.addEventListener("change", showHeader);
    story?.addEventListener("click", prepareJump, true);
    masthead?.addEventListener("focusin", showHeader);
    if (supportsScrollEnd) window.addEventListener("scrollend", settle);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    // Any new input from the reader takes over from a glide in progress.
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("keydown", stop);
    window.addEventListener("pointerdown", stop);

    return () => {
      stop();
      clearTimeout(idle);
      footerObserver.disconnect();
      mobile.removeEventListener("change", showHeader);
      story?.removeEventListener("click", prepareJump, true);
      masthead?.removeEventListener("focusin", showHeader);
      showHeader();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("scrollend", settle);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  return null;
}
