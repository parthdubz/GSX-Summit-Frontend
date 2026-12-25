import { Board, makeTile, N, E } from './circuit';
import type { Puzzle, GenParams, Metrics } from './generator';

/**
 * Hand-written 3x3 puzzle used only if procedural generation keeps failing.
 * Layout (source S, destination D):   S - | D
 * Route: (0,0)S -> (1,0) straight -> (2,0) corner -> (2,1) straight -> (2,2)D
 */
export function fallbackPuzzle(seed = 0): Puzzle {
  const tiles = [
    makeTile('source', 0, { base: E }), makeTile('straight', 0), makeTile('corner', 0),
    makeTile('empty'), makeTile('tee', 2), makeTile('straight', 1),
    makeTile('dead-end', 3), makeTile('corner', 1), makeTile('destination', 0, { base: N }),
  ];
  const board: Board = { seed, width: 3, height: 3, tiles, source: 0, destinations: [8] };
  // Solution: straight(1,0) horizontal needs rotation 1; corner (2,0) must open W+S = rotation 2;
  // straight (2,1) vertical = rotation 0 (or 2).
  const solution = [0, 1, 2, 0, 2, 0, 3, 1, 0];
  const params: GenParams = {
    width: 3, height: 3, destinations: 1, broken: 0, locked: 0, loops: 0, spurs: 0, emptyChance: 0, winding: 0,
  };
  const metrics: Metrics = {
    cells: 9, destinations: 1, par: 4, locked: 0, lockedOnRoute: 0, broken: 0, brokenOnRoute: 0,
    branches: 0, loops: 0, deadEnds: 0, routeTiles: 3,
  };
  return { board, solution, network: [0, 8, 1, 2, 5], required: [2, 10, 12, 0, 0, 5, 0, 0, 1], par: 4, seed, params, metrics, fallback: true };
}
