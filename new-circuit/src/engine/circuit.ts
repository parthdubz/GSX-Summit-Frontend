/** Core circuit data model. Pure logic: no DOM, no timers, no randomness. */

export type Direction = 'N' | 'E' | 'S' | 'W';
export type TileType = 'straight' | 'corner' | 'tee' | 'cross' | 'dead-end' | 'source' | 'destination' | 'empty';

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
export const DIRS = [N, E, S, W] as const;
export const DIR_NAMES: Record<number, Direction> = { [N]: 'N', [E]: 'E', [S]: 'S', [W]: 'W' };

/** Rotation-0 port mask of each tile type. */
export const BASE_MASK: Record<TileType, number> = {
  straight: N | S,
  corner: N | E,
  tee: N | E | S,
  cross: N | E | S | W,
  'dead-end': N,
  source: 0,
  destination: 0,
  empty: 0,
};

export interface Tile {
  type: TileType;
  /** Port mask at rotation 0 (fixed for the lifetime of the tile). */
  base: number;
  /** Damaged ports, expressed in the rotation-0 frame so damage rotates with the tile. */
  broken: number;
  /** Number of clockwise quarter turns currently applied (0-3). */
  rotation: 0 | 1 | 2 | 3;
  locked: boolean;
}

export interface Board {
  seed: number;
  width: number;
  height: number;
  tiles: Tile[];
  /** Index of the single power source. */
  source: number;
  /** Indices of every required destination. */
  destinations: number[];
}

export function rotateClockwise(mask: number): number {
  return ((mask << 1) & 15) | (mask >> 3);
}

export function rotateMask(mask: number, turns: number): number {
  let m = mask & 15;
  for (let i = ((turns % 4) + 4) % 4; i > 0; i--) m = rotateClockwise(m);
  return m;
}

export function opposite(dir: number): number {
  return rotateMask(dir, 2);
}

export function popcount(mask: number): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
}

/** Ports that physically exist on the tile in its current orientation (damaged ones included). */
export function physicalPorts(t: Tile): number {
  return rotateMask(t.base, t.rotation);
}

/** Damaged ports in the current orientation. */
export function brokenPorts(t: Tile): number {
  return rotateMask(t.broken, t.rotation);
}

/** Ports that can conduct in the current orientation. */
export function openPorts(t: Tile): number {
  return rotateMask(t.base & ~t.broken, t.rotation);
}

export function makeTile(type: TileType, rotation = 0, opts: { locked?: boolean; broken?: number; base?: number } = {}): Tile {
  return {
    type,
    base: opts.base ?? BASE_MASK[type],
    broken: opts.broken ?? 0,
    rotation: (((rotation % 4) + 4) % 4) as 0 | 1 | 2 | 3,
    locked: opts.locked ?? false,
  };
}

/** Source and destination are fixed machinery; a plain cross looks identical in every orientation. */
export function isRotatable(t: Tile): boolean {
  if (t.locked) return false;
  switch (t.type) {
    case 'source':
    case 'destination':
    case 'empty':
      return false;
    case 'cross':
      return t.broken !== 0;
    default:
      return true;
  }
}

/** Rotate one tile 90 degrees. Returns false (and changes nothing) when the tile may not rotate. */
export function rotateTile(t: Tile, clockwise = true): boolean {
  if (!isRotatable(t)) return false;
  t.rotation = ((t.rotation + (clockwise ? 1 : 3)) % 4) as 0 | 1 | 2 | 3;
  return true;
}

export function inBounds(b: Board, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < b.width && y < b.height;
}

export const index = (b: Board, x: number, y: number): number => y * b.width + x;

const DX: Record<number, number> = { [N]: 0, [E]: 1, [S]: 0, [W]: -1 };
const DY: Record<number, number> = { [N]: -1, [E]: 0, [S]: 1, [W]: 0 };

/** Index of the neighbour in direction `dir`, or -1 outside the board. */
export function neighbour(b: Board, i: number, dir: number): number {
  const x = (i % b.width) + DX[dir];
  const y = Math.floor(i / b.width) + DY[dir];
  return inBounds(b, x, y) ? y * b.width + x : -1;
}

export function cloneBoard(b: Board): Board {
  return { ...b, tiles: b.tiles.map((t) => ({ ...t })), destinations: [...b.destinations] };
}

/** Rotation count of each tile as a compact array (used for solutions and snapshots). */
export function rotations(b: Board): number[] {
  return b.tiles.map((t) => t.rotation);
}

/** Minimum clockwise clicks that bring `t` to orientation `target` (same ports and same damage), or -1. */
export function clicksToReach(t: Tile, target: number): number {
  for (let k = 0; k < 4; k++) {
    const r = (t.rotation + k) % 4;
    if (rotateMask(t.base & ~t.broken, r) === rotateMask(t.base & ~t.broken, target) &&
        rotateMask(t.broken, r) === rotateMask(t.broken, target)) return k;
  }
  return -1;
}
