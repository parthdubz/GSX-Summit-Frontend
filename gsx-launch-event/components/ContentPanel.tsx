"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { NavItem } from "@/lib/navConfig";
import { loopDelta } from "@/lib/wheelMath";
import { useScrollActivity } from "@/hooks/useScrollActivity";
import { SectionBoundary } from "./sections/SectionBoundary";
import { SectionRenderer } from "./sections/SectionRenderer";

type ContentPanelProps = {
  item: NavItem;
  index: number;
  count: number;
  prefersReducedMotion: boolean;
};

const TRAVEL_PX = 28;

export function ContentPanel({ item, index, count, prefersReducedMotion }: ContentPanelProps) {
  const [displayed, setDisplayed] = useState(item);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const displayedIndex = useRef(index);
  // +1 when the wheel turned forward: the panel leaves upward, as the ring's right edge does.
  const direction = useRef<1 | -1>(1);

  useEffect(() => {
    if (item.id === displayed.id) return;
    direction.current = loopDelta(displayedIndex.current, index, count) >= 0 ? 1 : -1;

    if (prefersReducedMotion) {
      displayedIndex.current = index;
      setDisplayed(item);
      return;
    }

    const node = panelRef.current;
    const tl = gsap.timeline({
      onComplete: () => {
        displayedIndex.current = index;
        setDisplayed(item);
      },
    });
    if (node) {
      tl.to(node, { opacity: 0, y: -direction.current * TRAVEL_PX, duration: 0.22, ease: "power2.in" });
    }
    return () => {
      tl.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, prefersReducedMotion]);

  useScrollActivity(panelRef);

  useEffect(() => {
    const node = panelRef.current;
    if (node) node.scrollTop = 0;
    if (!node || prefersReducedMotion) return;
    gsap.fromTo(
      node,
      { opacity: 0, y: direction.current * TRAVEL_PX, filter: "blur(6px)" },
      { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.5, ease: "power3.out", clearProps: "filter" },
    );
  }, [displayed, prefersReducedMotion]);

  // The beam needs the panel's left edge and height; publish them as CSS variables.
  useEffect(() => {
    const node = panelRef.current;
    if (!node) return;
    const root = document.documentElement.style;
    const publish = () => {
      // The beam ends where the text starts and is as tall as the content block, not the full-screen layer.
      root.setProperty("--panel-left", `${node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft)}px`);
      root.setProperty("--panel-h", `${Math.round(node.offsetHeight * 0.6)}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    window.addEventListener("resize", publish);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", publish);
    };
  }, []);

  useEffect(() => {
    const node = panelRef.current;
    if (!node) return;
    const update = () => {
      const range = node.scrollHeight - node.clientHeight;
      node.style.setProperty("--progress", range > 0 ? String(node.scrollTop / range) : "0");
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    return () => node.removeEventListener("scroll", update);
  }, [displayed]);

  return (
    <div
      data-intro-hide
      className="pointer-events-none fixed inset-0 z-[1]"
    >
      <div className="pointer-events-auto relative h-full w-full">
        <div
          aria-hidden="true"
          className="fx pointer-events-none absolute -inset-10 -z-10 animate-[breathe_6s_ease-in-out_infinite] rounded-full"
          style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--color-violet-500) 22%, transparent), transparent)" }}
        />
      <div
        id="content"
        ref={panelRef}
        tabIndex={0}
        role="region"
        aria-label={displayed.label}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
          event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
        }}
        className="holo-panel dim-scroll h-full w-full bg-black/50 p-6 backdrop-blur-xl sm:p-10"
        // Full-screen layer; the text starts right of the wheel's full-size reach so nothing hides under it.
        style={{ paddingLeft: "calc(var(--wheel-d) * 0.38 + 48px)" }}
      >
        <i
          aria-hidden="true"
          className="sticky top-0 z-10 -mt-6 mb-6 block h-0.5 origin-left bg-violet-300/80 sm:-mt-10"
          style={{ transform: "scaleX(var(--progress, 0))" }}
        />
        <div key={displayed.id} className="stagger holo-in">
          <SectionBoundary resetKey={displayed.id}>
            <SectionRenderer content={displayed.content} />
          </SectionBoundary>
        </div>
      </div>
        <div aria-hidden="true" className="fx pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          <div className="scanlines absolute inset-0 opacity-60" />
          <div
            key={displayed.id}
            className="absolute inset-0 animate-[holo-flash_0.6s_linear_forwards] opacity-0"
            style={{ background: "color-mix(in oklab, var(--color-violet-200) 16%, transparent)" }}
          />
        </div>
        <b
          aria-hidden="true"
          className="brackets fx pointer-events-none absolute -inset-2 animate-[bracket-in_0.6s_cubic-bezier(0.34,1.56,0.64,1)_backwards]"
        >
          {/* Corners drawn by stroke-dash while the full intro plays (lib/intro/beats/finale.ts); hidden at rest, where the CSS corners show. */}
          <svg aria-hidden="true" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" className="absolute top-0 left-0 hidden"><path d="M0.75 9V0.75H9" pathLength="100" strokeDasharray="100" strokeDashoffset="100" /></svg>
          <svg aria-hidden="true" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" className="absolute top-0 right-0 hidden -scale-x-100"><path d="M0.75 9V0.75H9" pathLength="100" strokeDasharray="100" strokeDashoffset="100" /></svg>
          <svg aria-hidden="true" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" className="absolute right-0 bottom-0 hidden scale-[-1]"><path d="M0.75 9V0.75H9" pathLength="100" strokeDasharray="100" strokeDashoffset="100" /></svg>
          <svg aria-hidden="true" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" className="absolute bottom-0 left-0 hidden -scale-y-100"><path d="M0.75 9V0.75H9" pathLength="100" strokeDasharray="100" strokeDashoffset="100" /></svg>
        </b>
      </div>
    </div>
  );
}
