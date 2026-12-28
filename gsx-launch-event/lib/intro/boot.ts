import { DEBUG_ALLOWED } from "./debugFlag";
import { INTRO_STORAGE_KEY } from "./introState";

export type IntroAttr = "boot" | "play";

// Runs in <head> before first paint. It mirrors decideIntro's "will a full or short intro play" rule, so the cover exists exactly when a stage will follow.
export const BOOT_SCRIPT = `(function(){try{var q=new URLSearchParams(location.search).get("intro");if(q!=="on"&&!(q==="debug"&&${DEBUG_ALLOWED}))return;if(location.hash.length>1)return;if(!new URLSearchParams(location.search).has("full")&&sessionStorage.getItem(${JSON.stringify(INTRO_STORAGE_KEY)})!==null)return;if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;var c=navigator.connection;if(c&&c.saveData)return;document.documentElement.setAttribute("data-intro","boot")}catch(e){}})();`;

// Inline so no stylesheet has to arrive first. A fixed pseudo-element adds no layout, so there is no shift when it goes.
export const BOOT_CSS = `html[data-intro]{overflow:hidden;overscroll-behavior:none}html[data-intro="boot"]::before{content:"";position:fixed;inset:0;z-index:2147483647;background:#000}`;

const root = () => document.documentElement;

export function setIntroAttr(value: IntroAttr | null) {
  if (value) root().setAttribute("data-intro", value);
  else root().removeAttribute("data-intro");
}

export const hasCover = () => root().getAttribute("data-intro") === "boot";

// The cover goes only once the stage has really painted: two frames after it was committed.
export function afterPaint(fn: () => void) {
  let second = 0;
  const first = requestAnimationFrame(() => {
    second = requestAnimationFrame(fn);
  });
  return () => {
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
  };
}
