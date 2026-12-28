import { TTL } from "./tuning";

// A polite live region that exists before it speaks, so screen readers pick the text up. It is created when the intro starts and removed shortly after it has spoken; a skipped intro never says anything.
export function announce() {
  const region = document.createElement("div");
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  region.dataset.introLive = "";
  region.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
  document.body.append(region);
  let timer = 0;
  return {
    say(text: string) {
      region.textContent = text;
      timer = window.setTimeout(() => region.remove(), TTL.liveRegionMs);
    },
    dispose() {
      window.clearTimeout(timer);
      region.remove();
    },
  };
}

// The wheel group is not in the tab order, so it is made focusable for this one call; the ring is drawn by CSS while data-intro-focus is set.
export function focusWheel() {
  const group = document.querySelector<HTMLElement>('[role="group"][aria-label="Section wheel"]');
  if (!group) return false;
  if (!group.hasAttribute("tabindex")) group.tabIndex = -1;
  group.setAttribute("data-intro-focus", "");
  group.addEventListener("blur", () => group.removeAttribute("data-intro-focus"), { once: true });
  group.focus({ preventScroll: true });
  return document.activeElement === group;
}
