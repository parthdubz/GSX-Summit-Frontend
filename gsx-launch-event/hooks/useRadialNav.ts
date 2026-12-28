import { useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";

const SCROLL_COOLDOWN_MS = 450;
const SCROLL_THRESHOLD = 12;
const SCROLL_SETTLE_MS = 250;
const COLLAPSE_DELAY_MS = 1500;
const AUTO_COLLAPSE = true;

function scrollableAncestor(target: EventTarget | null, boundary: HTMLElement): HTMLElement | null {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== boundary) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    el = el.parentElement;
  }
  return null;
}

function canScrollBy(el: HTMLElement, direction: 1 | -1): boolean {
  return direction === 1 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest("button, a, select, summary");
}

const LAST_SECTION_KEY = "gsx:last-section";

function readStoredSection(): string {
  try {
    return window.localStorage.getItem(LAST_SECTION_KEY) ?? "";
  } catch {
    return "";
  }
}

function indexFromHash(ids: readonly string[]): number {
  let id = "";
  try {
    id = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    // A malformed escape such as "#%" throws; treat it as no hash instead of crashing the page.
  }
  return Math.max(ids.indexOf(id || readStoredSection()), 0);
}

// While the intro plays, `introActive` detaches the wheel and key listeners so the first key press only skips it.
export function useRadialNav(ids: readonly string[], introActive = false) {
  const itemCount = ids.length;
  const wrap = useCallback((index: number) => ((index % itemCount) + itemCount) % itemCount, [itemCount]);

  // activeIndex is the committed section shown in the panel; highlightIndex is where the wheel is parked.
  const [activeIndex, setActiveIndex] = useState(0);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [compact, setCompact] = useState(false);
  // False until the URL has been read, so nothing paints the wrong section first.
  const [ready, setReady] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastStepAt = useRef(-Infinity);
  const lastInnerScrollAt = useRef(0);
  const hasCommitted = useRef(false);
  const pointerNear = useRef(false);
  const ignoreNearUntilLeave = useRef(false);
  const collapseTimer = useRef(0);
  const activeRef = useRef(0);
  const highlightRef = useRef(0);

  const scheduleCollapse = useCallback(() => {
    window.clearTimeout(collapseTimer.current);
    if (!AUTO_COLLAPSE || !hasCommitted.current || pointerNear.current) return;
    collapseTimer.current = window.setTimeout(() => setCompact(true), COLLAPSE_DELAY_MS);
  }, []);

  const expand = useCallback(() => {
    window.clearTimeout(collapseTimer.current);
    setCompact(false);
    scheduleCollapse();
  }, [scheduleCollapse]);

  const setNear = useCallback(
    (near: boolean) => {
      pointerNear.current = near;
      if (!near) {
        ignoreNearUntilLeave.current = false;
        scheduleCollapse();
      } else if (!ignoreNearUntilLeave.current) {
        expand();
      }
    },
    [expand, scheduleCollapse],
  );

  const browse = useCallback(
    (index: number) => {
      expand();
      const target = wrap(index);
      highlightRef.current = target;
      setHighlightIndex(target);
      track({ name: "section_browse", id: ids[target] });
    },
    [expand, wrap, ids],
  );

  // Shows a section: panel, URL hash, analytics and the remembered section. Does not touch the wheel's size.
  const open = useCallback(
    (target: number) => {
      if (target === activeRef.current) return;
      activeRef.current = target;
      window.history.pushState(null, "", `#${ids[target]}`);
      setActiveIndex(target);
      track({ name: "section_commit", id: ids[target] });
      try {
        window.localStorage.setItem(LAST_SECTION_KEY, ids[target]);
      } catch {
        // Storage can be blocked (private mode); remembering the section is optional.
      }
    },
    [ids],
  );

  const commit = useCallback(
    (index: number) => {
      const target = wrap(index);
      setHighlightIndex(target);
      highlightRef.current = target;
      hasCommitted.current = true;
      // A click on the wheel must not re-open it under the cursor; a keyboard commit has no such pointer.
      ignoreNearUntilLeave.current = pointerNear.current;
      window.clearTimeout(collapseTimer.current);
      if (AUTO_COLLAPSE) setCompact(true);
      open(target);
    },
    [wrap, open],
  );

  useEffect(() => {
    // Initial state stays 0 so server and client markup match; sync from the URL after mount.
    const sync = () => {
      const index = indexFromHash(ids);
      activeRef.current = index;
      highlightRef.current = index;
      setActiveIndex(index);
      setHighlightIndex(index);
      setReady(true);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [ids]);

  useEffect(() => () => window.clearTimeout(collapseTimer.current), []);

  // Keys only turn the wheel; a scroll step also opens the section it lands on, and the wheel stays open
  // meanwhile (it parks itself later, like after a commit).
  const step = useCallback(
    (direction: 1 | -1, openNow = false) => {
      expand();
      const now = performance.now();
      if (now - lastStepAt.current < SCROLL_COOLDOWN_MS) return;
      lastStepAt.current = now;
      const next = wrap(highlightRef.current + direction);
      highlightRef.current = next;
      setHighlightIndex(next);
      if (openNow) {
        hasCommitted.current = true;
        open(next);
        scheduleCollapse();
      }
    },
    [expand, wrap, open, scheduleCollapse],
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node || introActive) return;

    const handleWheel = (event: WheelEvent) => {
      const wheel = node.querySelector("[data-wheel-hit]")?.getBoundingClientRect();
      if (!wheel) return;
      const radius = wheel.width / 2;
      if (Math.hypot(event.clientX - (wheel.left + radius), event.clientY - (wheel.top + wheel.height / 2)) > radius) return;
      const direction = event.deltaY > 0 ? 1 : -1;
      const scroller = scrollableAncestor(event.target, node);
      if (scroller && canScrollBy(scroller, direction)) {
        lastInnerScrollAt.current = performance.now();
        return;
      }
      if (Math.abs(event.deltaY) < SCROLL_THRESHOLD) return;
      event.preventDefault();
      // Trackpad momentum that runs past the panel's edge must not also move the wheel.
      if (performance.now() - lastInnerScrollAt.current < SCROLL_SETTLE_MS) return;
      step(direction, true);
    };

    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => node.removeEventListener("wheel", handleWheel);
  }, [step, introActive]);

  useEffect(() => {
    if (introActive) return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;

      if (event.key === "Enter") {
        if (isInteractiveTarget(event.target)) return;
        event.preventDefault();
        commit(highlightIndex);
        return;
      }

      if (/^[1-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const index = Number(event.key) - 1;
        if (index < itemCount) {
          event.preventDefault();
          browse(index);
        }
        return;
      }

      const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!direction) return;
      const scroller = scrollableAncestor(event.target, document.body);
      if (scroller && canScrollBy(scroller, direction)) return;
      event.preventDefault();
      step(direction);
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [step, commit, browse, highlightIndex, itemCount, introActive]);

  return { activeIndex, highlightIndex, compact, ready, commit, browse, setNear, containerRef };
}
