"use client";

import { useEffect } from "react";

const STEP_MS = 90;

/**
 * Fade-and-rise for each strip's content as it scrolls into view, like the
 * previous homepage. Items inside a strip follow each other by 90ms. The
 * hidden state is only added here, so with JS off everything stays visible.
 */
export function Nh2Reveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const strips = Array.from(document.querySelectorAll<HTMLElement>(".nh2 > section"));
    const groups = new Map<Element, HTMLElement[]>();
    const viewH = window.innerHeight;

    strips.forEach((strip) => {
      const items = Array.from(strip.querySelectorAll<HTMLElement>(".nh2-wrap > *"));
      // Leave anything already on screen alone, so nothing blinks on load.
      if (!items.length || strip.getBoundingClientRect().top < viewH * 0.9) return;
      items.forEach((item) => item.classList.add("nh2-reveal"));
      groups.set(strip, items);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const items = groups.get(entry.target) ?? [];
          items.forEach((item, index) => {
            item.style.animationDelay = `${index * STEP_MS}ms`;
            item.classList.add("is-in");
          });
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.15 },
    );
    groups.forEach((_, strip) => observer.observe(strip));
    return () => observer.disconnect();
  }, []);

  return null;
}
