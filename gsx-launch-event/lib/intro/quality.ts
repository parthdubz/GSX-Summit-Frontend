import { TUNING } from "./tuning";

export type Tier = "full" | "lite" | "minimal";

const ORDER: Tier[] = ["full", "lite", "minimal"];
const rank = (tier: Tier) => ORDER.indexOf(tier);
export const worstTier = (a: Tier, b: Tier): Tier => (rank(a) >= rank(b) ? a : b);

// What each tier keeps, as [full, lite, minimal]. A feature switched off at lite stays off at minimal.
export const TIER_MATRIX = {
  grain: [true, false, false],
  bloom: [true, false, false],
  trails: [true, false, false],
  teslaArcs: [true, false, false],
  cameraShake: [true, true, false],
  fieldLineCap: [40, 8, 0],
  debrisScale: [1, 0.5, 0.2],
  dprCap: [TUNING.dprCapDesktop, TUNING.dprCapMobile, 1],
} as const;

export type Feature = keyof typeof TIER_MATRIX;

export function tierValue<K extends Feature>(feature: K, tier: Tier): (typeof TIER_MATRIX)[K][number] {
  return TIER_MATRIX[feature][rank(tier)];
}

export interface QualityHints {
  reducedMotion: boolean;
  saveData: boolean;
  cores: number;
  memoryGB: number;
  width: number;
}

export function pickTier(hints: QualityHints): Tier {
  if (hints.reducedMotion) return "minimal";
  if (hints.saveData || hints.cores < 4 || hints.memoryGB <= 4) return "lite";
  return "full";
}

// ?intro=on plays the lite intro, ?intro=on&full the max one (full tier, pinned). ?intro=debug keeps the device's own pick so scrubbing and the tests see the full set.
export function introStartTier(search: string, hints: QualityHints): Tier {
  const params = new URLSearchParams(search);
  const own = pickTier(hints);
  return params.get("intro") === "on" && !params.has("full") ? worstTier(own, "lite") : own;
}

export function readQualityHints(): QualityHints {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    saveData: nav.connection?.saveData === true,
    cores: nav.hardwareConcurrency ?? 8,
    memoryGB: nav.deviceMemory ?? 8,
    width: window.innerWidth,
  };
}

// Canvas pixel ratio: capped per device class, then shrunk so a huge viewport never allocates an oversized backing store.
export function dprFor(width: number, height: number, deviceDpr: number, tier: Tier): number {
  const mobile = width < TUNING.mobileMaxWidth;
  const cap = Math.min(tierValue("dprCap", tier), mobile ? TUNING.dprCapMobile : TUNING.dprCapDesktop);
  const byPixels = Math.sqrt(TUNING.maxCanvasPixels / Math.max(1, width * height));
  // Below 1 on a huge viewport (zoomed far out): the canvas gets fewer pixels than CSS pixels and is stretched, so its memory stays bounded.
  return Math.max(0.25, Math.min(deviceDpr || 1, cap, byPixels));
}

// Counts consecutive slow frames; one stall (hidden tab, long GC) resets the count instead of counting as a slow frame.
export function createFrameMonitor(slowMs = TUNING.slowFrameMs, needed = TUNING.slowFrameCount, stallMs = TUNING.stallFrameMs) {
  let run = 0;
  return {
    push(deltaMs: number): boolean {
      if (deltaMs >= stallMs || deltaMs <= 0) {
        run = 0;
        return false;
      }
      run = deltaMs > slowMs ? run + 1 : 0;
      if (run < needed) return false;
      run = 0;
      return true;
    },
    reset() {
      run = 0;
    },
  };
}

type Listener = (tier: Tier) => void;

// One shared tier for the whole intro: the starting guess, the page's own tier as a floor, and drops observed while playing. Only ever steps down.
export function createQuality(initial: Tier = "full", settleMs: number = TUNING.dropSettleMs) {
  let settle = 0;
  let env = initial;
  let floor: Tier = "full";
  let dropped: Tier = "full";
  let last: Tier = initial;
  let max = false;
  const listeners = new Set<Listener>();
  const monitor = createFrameMonitor();
  const current = () => worstTier(worstTier(env, floor), dropped);
  const emit = () => {
    const next = current();
    if (next === last) return;
    last = next;
    listeners.forEach((listener) => listener(next));
  };
  return {
    tier: current,
    max: () => max,
    // max: ?intro=on&full. The piece counts then ignore the window size, so a normal browser window gets the same cloud as F11.
    reset(next: Tier, maxMode = false) {
      env = next;
      max = maxMode;
      dropped = "full";
      settle = 0;
      monitor.reset();
      last = current();
    },
    setFloor(next: Tier) {
      floor = next;
      emit();
    },
    // Called once per frame from the GSAP ticker; a quality drop never touches the timeline.
    frame(deltaMs: number) {
      if (settle > 0) {
        settle -= deltaMs;
        monitor.reset();
        return;
      }
      if (!monitor.push(deltaMs)) return;
      const next = ORDER[Math.min(ORDER.length - 1, rank(current()) + 1)];
      if (next !== current()) settle = settleMs;
      dropped = worstTier(dropped, next);
      emit();
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const quality = createQuality();
