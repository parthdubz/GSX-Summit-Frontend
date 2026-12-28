import { useEffect, type RefObject } from "react";

const INITIAL_VISIBLE_MS = 2000;
const IDLE_MS = 1200;
const EDGE_HOT_ZONE_PX = 24;

export function useScrollActivity(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    let timer = 0;
    const settleAfter = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => delete node.dataset.active, ms);
    };
    const wake = () => {
      node.dataset.active = "true";
      settleAfter(IDLE_MS);
    };
    const wakeNearScrollbar = (event: PointerEvent) => {
      if (event.clientX > node.getBoundingClientRect().right - EDGE_HOT_ZONE_PX) wake();
    };

    node.dataset.active = "true";
    settleAfter(INITIAL_VISIBLE_MS);

    node.addEventListener("scroll", wake, { passive: true });
    node.addEventListener("pointerdown", wake);
    node.addEventListener("pointermove", wakeNearScrollbar);
    node.addEventListener("focus", wake);
    return () => {
      window.clearTimeout(timer);
      node.removeEventListener("scroll", wake);
      node.removeEventListener("pointerdown", wake);
      node.removeEventListener("pointermove", wakeNearScrollbar);
      node.removeEventListener("focus", wake);
    };
  }, [ref]);
}
