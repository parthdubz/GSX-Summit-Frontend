import { INTRO_STORAGE_KEY } from "./introState";

// Clears the once-per-session flag, then reloads with the intro switched on, so the replay plays again.
export function replayIntro() {
  try {
    window.sessionStorage.removeItem(INTRO_STORAGE_KEY);
  } catch {
    // Blocked storage: the reload below still plays it, because nothing is remembered.
  }
  window.location.assign(`${window.location.pathname}?intro=on`);
}
