// The one place the sound choice lives: the intro's speaker button and the page's own toggle both read and write it, and it survives a reload.
const KEY = "gsx:sound";
const listeners = new Set<() => void>();
// Storage can be blocked; the choice still lasts until the tab closes. It also lets an explicit click count in reduced-motion and save-data modes.
let memory: boolean | null = null;

function restricted() {
  try {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches || connection?.saveData === true;
  } catch {
    return false;
  }
}

// A saved "on" is not honoured on load in reduced-motion or save-data modes: sound there starts only when it is switched on in this visit.
export function resolveSound(stored: string | null, session: boolean | null, limited: boolean) {
  if (session !== null) return session;
  return stored === "on" && !limited;
}

export function getSoundOn(): boolean {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(KEY);
  } catch {
    stored = null;
  }
  return resolveSound(stored, memory, restricted());
}

export function setSoundOn(next: boolean) {
  memory = next;
  try {
    window.localStorage.setItem(KEY, next ? "on" : "off");
  } catch {
    // Storage blocked; the in-memory choice above still applies.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) {
      memory = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
