/**
 * Independent bounded solver. It never looks at the generator's solution: it searches for *any*
 * assignment of orientations that powers every destination, respecting locks and damaged ports.
 *
 * Model: a solution is a set of required ports per tile, closed under reciprocity, forming a
 * connected network from the source that contains every destination. Starting from the fixed
 * ports of source and destinations, mandatory propagation is forced; when separate islands remain
 * the search grows the source island by one edge at a time (depth-first, nearest-target first).
 */
import { Board, Tile, DIRS, N, E, S, W, rotateMask, opposite, neighbour } from './circuit';

export interface SolveResult {
  solved: boolean;
  /** True when the search space was fully explored without a solution (a proof of unsolvability). */
  exhausted: boolean;
  solution: number[] | null;
  nodes: number;
}

function fixedTile(t: Tile): boolean {
  return t.locked || t.type === 'source' || t.type === 'destination' || t.type === 'empty';
}

/** Cheapest rotation of `t` whose conducting ports include every port in `req`, or -1. */
function bestRotation(t: Tile, req: number): number {
  if (req === 0) return t.rotation;
  let best = -1;
  let bestCost = 99;
  for (let r = 0; r < 4; r++) {
    if (fixedTile(t) && r !== t.rotation) continue;
    if (t.type === 'cross' && t.broken === 0 && r !== t.rotation) continue;
    const open = rotateMask(t.base & ~t.broken, r);
    if ((open & req) !== req) continue;
    const cost = (r - t.rotation + 4) % 4;
    if (cost < bestCost) { bestCost = cost; best = r; }
  }
  return best;
}

export function solve(board: Board, maxNodes = 200000): SolveResult {
  const n = board.tiles.length;
  const { source, destinations, tiles } = board;
  let nodes = 0;
  let budgetHit = false;
  const seen = new Set<string>();

  const feasible = (i: number, req: number) => bestRotation(tiles[i], req) >= 0;

  /** Close the requirement map under reciprocity. Returns false on contradiction. */
  const propagate = (req: Uint8Array): boolean => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < n; i++) {
        if (!req[i]) continue;
        for (const d of DIRS) {
          if (!(req[i] & d)) continue;
          const j = neighbour(board, i, d);
          if (j < 0) return false;
          const need = opposite(d);
          if (req[j] & need) continue;
          req[j] |= need;
          if (!feasible(j, req[j])) return false;
          changed = true;
        }
      }
    }
    return true;
  };

  const island = (req: Uint8Array): Uint8Array => {
    const inIsland = new Uint8Array(n);
    const stack = [source];
    inIsland[source] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      for (const d of DIRS) {
        if (!(req[i] & d)) continue;
        const j = neighbour(board, i, d);
        if (j >= 0 && (req[j] & opposite(d)) && !inIsland[j]) { inIsland[j] = 1; stack.push(j); }
      }
    }
    return inIsland;
  };

  const dist = (a: number, b: number) =>
    Math.abs((a % board.width) - (b % board.width)) + Math.abs(Math.floor(a / board.width) - Math.floor(b / board.width));

  const search = (req: Uint8Array): Uint8Array | null => {
    if (++nodes > maxNodes) { budgetHit = true; return null; }
    const key = req.join(',');
    if (seen.has(key)) return null;
    seen.add(key);
    const inIsland = island(req);
    const missing = destinations.filter((d) => !inIsland[d]);
    if (missing.length === 0) return req;

    const candidates: Array<{ i: number; d: number; j: number; score: number }> = [];
    for (let i = 0; i < n; i++) {
      if (!inIsland[i]) continue;
      for (const d of DIRS) {
        if (req[i] & d) continue;
        const j = neighbour(board, i, d);
        if (j < 0 || !feasible(i, req[i] | d) || !feasible(j, req[j] | opposite(d))) continue;
        const score = Math.min(...missing.map((m) => dist(j, m)));
        candidates.push({ i, d, j, score });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const c of candidates) {
      const next = Uint8Array.from(req);
      next[c.i] |= c.d;
      next[c.j] |= opposite(c.d);
      if (!propagate(next)) continue;
      const found = search(next);
      if (found) return found;
      if (budgetHit) return null;
    }
    return null;
  };

  const req = new Uint8Array(n);
  req[source] = tiles[source].base & ~tiles[source].broken;
  for (const d of destinations) req[d] = tiles[d].base & ~tiles[d].broken;
  const fixedOk = [source, ...destinations].every((i) => req[i] !== 0);
  if (!fixedOk || !propagate(req)) return { solved: false, exhausted: true, solution: null, nodes };
  const found = search(req);
  if (!found) return { solved: false, exhausted: !budgetHit, solution: null, nodes };
  const solution = tiles.map((t, i) => bestRotation(t, found[i]));
  return { solved: true, exhausted: false, solution, nodes };
}

// Re-exported so tests can name the directions without importing circuit.ts as well.
export const PORTS = { N, E, S, W };
