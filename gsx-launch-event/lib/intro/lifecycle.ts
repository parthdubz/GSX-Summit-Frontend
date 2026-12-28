import { TUNING } from "./tuning";

export type IntroPhase = "boot" | "intro" | "live";
export type PhaseEvent = "play" | "skip" | "end";

// One-way: boot decides once, intro can only end in live, live is final. Anything else is ignored.
export function nextPhase(phase: IntroPhase, event: PhaseEvent): IntroPhase {
  if (phase === "boot") return event === "play" ? "intro" : event === "skip" || event === "end" ? "live" : phase;
  if (phase === "intro") return event === "end" || event === "skip" ? "live" : phase;
  return phase;
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab"]);

// Esc, Space and Enter skip, and so does any other key that is not a modifier; Tab never does, so keyboard users can reach the skip button.
export const isSkipKey = (key: string) => !MODIFIER_KEYS.has(key);

// Everything the intro adds to the page is undone through one of these, whichever way the intro ends.
export function createCleanup() {
  const tasks: Array<() => void> = [];
  let ran = false;
  return {
    add(task: () => void) {
      if (ran) task();
      else tasks.push(task);
    },
    run() {
      if (ran) return;
      ran = true;
      for (let i = tasks.length - 1; i >= 0; i--) {
        try {
          tasks[i]();
        } catch {
          // One failing task must not leave the page half cleaned.
        }
      }
      tasks.length = 0;
    },
    get done() {
      return ran;
    },
  };
}

// Time only counts while the tab is visible and frames are flowing, so a hidden tab cannot trip it.
export function createWatchdog(limitMs = TUNING.watchdogMs) {
  let elapsed = 0;
  return {
    tick(deltaMs: number): boolean {
      elapsed += Math.min(Math.max(deltaMs, 0), TUNING.stallFrameMs);
      return elapsed >= limitMs;
    },
    get elapsed() {
      return elapsed;
    },
  };
}

// Item 972: an uncaught error from the page's own scripts while the intro plays means a frame function threw; the intro stops and the page shows. Errors from other origins ("Script error."), without an error object, or that are not Errors at all are not the intro's and are ignored.
export function isOwnFault(event: { error?: unknown; filename?: string }, origin: string): boolean {
  if (!(event.error instanceof Error)) return false;
  if (!event.filename) return true;
  return event.filename.startsWith(origin);
}

export type GateState = "wait" | "ready" | "fail";

// The wheel may show only once it has been measured and the first camera frame is applied; if measuring never works, skip instead of showing a broken frame.
export function stepGate(input: { measurable: boolean; started: boolean; waitedMs: number }, timeoutMs = TUNING.measureTimeoutMs): GateState {
  if (input.measurable && input.started) return "ready";
  return input.waitedMs >= timeoutMs ? "fail" : "wait";
}

export type VarMap = Record<string, number>;

export function lerpVars(from: VarMap, to: VarMap, t: number): VarMap {
  const k = Math.min(1, Math.max(0, t));
  const out: VarMap = {};
  for (const key of Object.keys(to)) out[key] = (from[key] ?? to[key]) + (to[key] - (from[key] ?? to[key])) * k;
  return out;
}

export async function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

export type HookName = "skip" | "hidden" | "visible" | "remeasure";

// Other workstreams plug in here: sound fades out on "skip", suspends on "hidden"; the wheel beats re-measure on "remeasure".
const hooks: Record<HookName, Set<() => void>> = { skip: new Set(), hidden: new Set(), visible: new Set(), remeasure: new Set() };

export function onIntroHook(name: HookName, fn: () => void) {
  hooks[name].add(fn);
  return () => void hooks[name].delete(fn);
}

export function emitIntroHook(name: HookName) {
  hooks[name].forEach((fn) => {
    try {
      fn();
    } catch {
      // A broken hook must not stop the rest.
    }
  });
}
