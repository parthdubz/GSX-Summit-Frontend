/**
 * Independent solution verifier. Deliberately shares no code with power-flow.ts or generator.ts:
 * it recomputes ports from the raw tile fields and uses union-find instead of breadth-first search.
 * It checks a *certificate*: a complete rotation assignment claimed to solve the board.
 */
import type { Board } from './circuit';

export interface Verdict {
  ok: boolean;
  reason: string;
  /** Clicks needed to go from the board's current rotations to the certificate. */
  clicks: number;
}

const BITS = [1, 2, 4, 8]; // N E S W
const STEP: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Conducting ports of a tile when rotated r quarter turns: damaged ports are skipped. */
function conducting(base: number, broken: number, r: number): boolean[] {
  const out = [false, false, false, false];
  for (let k = 0; k < 4; k++) {
    if ((base & BITS[k]) !== 0 && (broken & BITS[k]) === 0) out[(k + r) % 4] = true;
  }
  return out;
}

export function verifyCertificate(board: Board, rotationsToApply: number[]): Verdict {
  const { width: w, height: h, tiles } = board;
  if (rotationsToApply.length !== tiles.length) return { ok: false, reason: 'wrong certificate length', clicks: 0 };
  let clicks = 0;
  const open: boolean[][] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const r = rotationsToApply[i];
    if (!Number.isInteger(r) || r < 0 || r > 3) return { ok: false, reason: `tile ${i}: bad rotation`, clicks };
    const fixed = t.locked || t.type === 'source' || t.type === 'destination' || t.type === 'empty';
    if (fixed && r !== t.rotation) return { ok: false, reason: `tile ${i} may not rotate`, clicks };
    clicks += (r - t.rotation + 4) % 4;
    open.push(conducting(t.base, t.broken, r));
  }
  const parent = tiles.map((_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
    return a;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let k = 0; k < 4; k++) {
        const nx = x + STEP[k][0];
        const ny = y + STEP[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (open[i][k] && open[j][(k + 2) % 4]) parent[find(i)] = find(j);
      }
    }
  }
  const root = find(board.source);
  for (const d of board.destinations) {
    if (find(d) !== root) return { ok: false, reason: `destination ${d} not powered`, clicks };
  }
  if (board.destinations.length === 0) return { ok: false, reason: 'no destinations', clicks };
  return { ok: true, reason: 'ok', clicks };
}
