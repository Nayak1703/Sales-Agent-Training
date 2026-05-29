"use client";

import { useEffect } from "react";

/**
 * Drives `--breathe-progress` (0..1) on every `.breathe-scroll` element
 * based on how close it is to the viewport's vertical center. Pure CSS
 * handles the transform — this just feeds the variable. Cross-browser
 * (no scroll-timeline dependency); kicks in on mount, runs in a single
 * rAF loop on scroll/resize.
 */
export function BreatheScrollDriver() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let nodes: HTMLElement[] = [];

    function refreshNodes() {
      nodes = Array.from(
        document.querySelectorAll<HTMLElement>(".breathe-scroll"),
      );
    }

    function update() {
      frame = 0;
      const vh = window.innerHeight || 1;
      const center = vh / 2;
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        const elCenter = rect.top + rect.height / 2;
        const distance = Math.abs(elCenter - center);
        // Falloff: fully "breathed in" within the central 60% of the viewport,
        // tapering to 0 at the edges.
        const reach = vh * 0.6;
        const progress = Math.max(0, 1 - distance / reach);
        el.style.setProperty("--breathe-progress", progress.toFixed(3));
      }
    }

    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(update);
    }

    refreshNodes();
    update();

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    // Re-collect nodes when the DOM changes (e.g. client-rendered sections).
    const mo = new MutationObserver(() => {
      refreshNodes();
      schedule();
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mo.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
