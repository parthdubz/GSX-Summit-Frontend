// Keeps the number of voices sounding at once under a cap. Times are on the audio clock; a voice that would start when the cap is full is refused.
export function createVoiceLimiter(cap: number, reserved = 0) {
  let ends: number[] = [];
  return {
    acquire(at: number, length: number) {
      ends = ends.filter((end) => end > at);
      if (ends.length + reserved >= cap) return false;
      ends.push(at + length);
      return true;
    },
    active(at: number) {
      return ends.filter((end) => end > at).length + reserved;
    },
    reset() {
      ends = [];
    },
  };
}

// At most `max` starts in any window of `windowS` seconds.
export function createRateLimiter(max: number, windowS = 1) {
  let starts: number[] = [];
  return {
    allow(at: number) {
      starts = starts.filter((s) => s > at - windowS);
      if (starts.length >= max) return false;
      starts.push(at);
      return true;
    },
    reset() {
      starts = [];
    },
  };
}

export interface Ranked {
  t: number;
  rank: number;
}

// Keeps events in rank order (lower first, then earlier) as long as no window of `windowS` seconds (one by default) ends up holding more than `perSecond`.
export function capRate<T extends Ranked>(items: readonly T[], perSecond: number, windowS = 1): T[] {
  const order = [...items].sort((a, b) => a.rank - b.rank || a.t - b.t);
  const kept: T[] = [];
  for (const item of order) {
    const times = [...kept.map((k) => k.t), item.t].sort((a, b) => a - b);
    let worst = 0;
    for (let lo = 0, hi = 0; hi < times.length; hi++) {
      while (times[hi] - times[lo] >= windowS) lo++;
      worst = Math.max(worst, hi - lo + 1);
    }
    if (worst <= perSecond) kept.push(item);
  }
  return kept.sort((a, b) => a.t - b.t);
}
