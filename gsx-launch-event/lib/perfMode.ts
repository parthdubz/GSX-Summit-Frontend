export type PerfPreference = "auto" | "full" | "lite";

const KEY = "gsx:perf-mode";
const listeners = new Set<() => void>();
// Fallback for browsers that block storage: the choice still lasts until the tab closes.
let memory: PerfPreference | null = null;

export function getPreference(): PerfPreference {
  if (memory) return memory;
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === "full" || stored === "lite" ? stored : "auto";
  } catch {
    return "auto";
  }
}

export function setPreference(next: PerfPreference) {
  memory = next;
  try {
    if (next === "auto") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, next);
  } catch {
    // Storage blocked; the in-memory choice above still applies.
  }
  listeners.forEach((listener) => listener());
}

export function subscribePreference(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const SHOCKWAVE_KEY = "gsx:shockwave";
let shockwaveMemory: boolean | null = null;

// The commit shockwave is on unless the visitor switched it off.
export function getShockwave(): boolean {
  if (shockwaveMemory !== null) return shockwaveMemory;
  try {
    return window.localStorage.getItem(SHOCKWAVE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setShockwave(on: boolean) {
  shockwaveMemory = on;
  try {
    if (on) window.localStorage.removeItem(SHOCKWAVE_KEY);
    else window.localStorage.setItem(SHOCKWAVE_KEY, "off");
  } catch {
    // Storage blocked; the in-memory choice above still applies.
  }
  listeners.forEach((listener) => listener());
}
