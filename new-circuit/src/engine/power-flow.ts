import { Board, N, E, S, W, DIRS, openPorts, opposite, neighbour } from './circuit';

export interface PowerState {
  /** 1 when the tile receives power. */
  powered: Uint8Array;
  /** Per tile: ports (current orientation) that carry power to a neighbour. */
  live: Uint8Array;
  /** Per tile: ports that form a valid reciprocal connection, powered or not. */
  linked: Uint8Array;
  /** Per tile: hops from the source along the shortest powered path (drives the visual surge order). */
  depth: Uint8Array;
  poweredDestinations: number;
  totalDestinations: number;
  solved: boolean;
}

/** True when tile `i` and its neighbour in direction `dir` form a valid conducting connection. */
export function connected(b: Board, i: number, dir: number): boolean {
  const j = neighbour(b, i, dir);
  if (j < 0) return false;
  return (openPorts(b.tiles[i]) & dir) !== 0 && (openPorts(b.tiles[j]) & opposite(dir)) !== 0;
}

/** Breadth-first power propagation over logical port data only. */
export function computePower(b: Board): PowerState {
  const n = b.tiles.length;
  const powered = new Uint8Array(n);
  const live = new Uint8Array(n);
  const linked = new Uint8Array(n);
  const depth = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    for (const d of DIRS) if (connected(b, i, d)) linked[i] |= d;
  }
  const queue: number[] = [b.source];
  powered[b.source] = 1;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (const d of DIRS) {
      if (!(linked[i] & d)) continue;
      const j = neighbour(b, i, d);
      live[i] |= d;
      if (!powered[j]) {
        powered[j] = 1;
        depth[j] = Math.min(255, depth[i] + 1);
        queue.push(j);
      }
    }
  }
  let count = 0;
  for (const d of b.destinations) if (powered[d]) count++;
  return {
    powered,
    live,
    linked,
    depth,
    poweredDestinations: count,
    totalDestinations: b.destinations.length,
    solved: b.destinations.length > 0 && count === b.destinations.length,
  };
}

export const ALL_PORTS = N | E | S | W;
