import { DEBUG_ALLOWED } from "./debugFlag";
export const INTRO_STORAGE_KEY = "gsx:intro:v1";

export type IntroMode = "full" | "short" | "fade" | "skip";

export interface IntroEnv {
  enabled: boolean;
  hash: string;
  seen: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  // ?intro=on&full: play the intro again even after it was seen this session. Reduced motion and save-data still win.
  force?: boolean;
}

// Order matters: an explicit switch-off or a deep link beats everything, then the once-per-session rule.
export function decideIntro(env: IntroEnv): IntroMode {
  if (!env.enabled) return "skip";
  if (env.hash.length > 1) return "skip";
  if (env.seen && !env.force) return "skip";
  if (env.reducedMotion || env.saveData) return "fade";
  return "full";
}

let seenInMemory = false;

function storageGet(storage: () => Storage, key: string): boolean {
  try {
    return storage().getItem(key) !== null;
  } catch {
    return false;
  }
}

export function hasSeenIntro(): boolean {
  return seenInMemory || storageGet(() => window.sessionStorage, INTRO_STORAGE_KEY);
}

export function markSeen() {
  seenInMemory = true;
  try {
    window.sessionStorage.setItem(INTRO_STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage can be blocked (private mode); the in-memory flag still covers this page life.
  }
}

// The intro is opt-in until its visuals exist: ?intro=on plays it, ?intro=debug pauses it for scrubbing, anything else leaves the page untouched.
export function readIntroEnv(): IntroEnv {
  const flag = new URLSearchParams(window.location.search).get("intro");
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return {
    enabled: flag === "on" || (flag === "debug" && DEBUG_ALLOWED),
    force: new URLSearchParams(window.location.search).has("full"),
    hash: window.location.hash,
    seen: hasSeenIntro(),
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    saveData: connection?.saveData === true,
  };
}

export function resetIntroMemory() {
  seenInMemory = false;
}
