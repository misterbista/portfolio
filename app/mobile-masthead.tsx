"use client";

import { useEffect } from "react";

// The story in order: the opening, each chapter, and the footer.
const CHAPTERS = ".story-text > .story-header, .story-text > .story-section, .story-footer";
export function MobileMasthead() {
  useEffect(() => {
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
      const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      const chapters = Array.from(story.querySelectorAll<HTMLElement>(CHAPTERS));
      const index = button
        ? Array.from(story.querySelectorAll(".story-stage__rail button")).indexOf(button)
        : chapters.findIndex((chapter) => link?.hash === `#${chapter.id}`);
      const target = chapters[index];
      if (!target) return;
      const distance = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
      if (index === 0 || distance < -2) showHeader();
      else if (!footerVisible && distance > 2) {
        pivot = window.scrollY;
        story.setAttribute("data-header-hidden", "");
      }
    };

    // Leave manual scrolling entirely under the reader’s control.
    const onScroll = () => {
      updateHeader(Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight)));
    };

    mobile.addEventListener("change", showHeader);
    story?.addEventListener("click", prepareJump, true);
    masthead?.addEventListener("focusin", showHeader);
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      footerObserver.disconnect();
      mobile.removeEventListener("change", showHeader);
      story?.removeEventListener("click", prepareJump, true);
      masthead?.removeEventListener("focusin", showHeader);
      showHeader();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return null;
}
