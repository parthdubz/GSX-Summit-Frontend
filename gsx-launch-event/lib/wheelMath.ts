export function normalizeDelta(delta: number): number {
  return ((delta + 180) % 360 + 360) % 360 - 180;
}

// Where a thrown wheel should land: project the rotation forward by its velocity, then snap to the nearest item.
export function snapIndex(rotation: number, velocity: number, inertiaMs: number, anglePerItem: number, count: number): number {
  const projected = rotation + velocity * inertiaMs;
  return ((Math.round(-projected / anglePerItem) % count) + count) % count;
}

// Shortest signed step between two item indices on a looping wheel.
export function loopDelta(from: number, to: number, count: number): number {
  const delta = (((to - from) % count) + count) % count;
  return delta > count / 2 ? delta - count : delta;
}
