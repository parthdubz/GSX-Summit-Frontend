import {
  Board, Tile, TileType, BASE_MASK, DIRS, N, E, S, W, makeTile, popcount, rotateMask, opposite,
  neighbour, isRotatable, openPorts,
} from './circuit';
import { Rng, deriveSeed } from './rng';
import { computePower } from './power-flow';
import { verifyCertificate } from './validator';
import { fallbackPuzzle } from './fallback';

export interface GenParams {
  width: number;
  height: number;
  /** Required destinations (>= 1). */
  destinations: number;
  /** Damaged ports to place. */
  broken: number;
  /** Locked tiles to place. */
  locked: number;
  /** Extra edges that close loops in the network. */
  loops: number;
  /** Dead-end spurs hanging off the network. */
  spurs: number;
  /** Chance that a decoy cell is blank. */
  emptyChance: number;
  /** Route winding: 0 = shortest paths, higher = more detours. */
  winding: number;
}

export interface Metrics {
  cells: number;
  destinations: number;
  par: number;
  locked: number;
  lockedOnRoute: number;
  broken: number;
  brokenOnRoute: number;
  branches: number;
  loops: number;
  deadEnds: number;
  routeTiles: number;
}

export interface Puzzle {
  board: Board;
  /** A known valid configuration: the rotation of every tile in one winning layout. */
  solution: number[];
  /** Tiles that belong to the intended network (source, destinations, route tiles). */
  network: number[];
  /** Ports each tile must conduct for the source-to-destination trunk of the known solution. */
  required: number[];
  /** Fewest clicks that satisfy `required` from the starting position (the efficiency yardstick). */
  par: number;
  seed: number;
  params: GenParams;
  metrics: Metrics;
  /** True when the hard-coded safe puzzle was served. */
  fallback: boolean;
}

const MAX_ATTEMPTS = 24;

function typeForMask(mask: number): TileType {
  switch (popcount(mask)) {
    case 1: return 'dead-end';
    case 2: return (mask === (N | S) || mask === (E | W)) ? 'straight' : 'corner';
    case 3: return 'tee';
    default: return 'cross';
  }
}

/** Rotation r such that rotating the canonical mask of `type` r times gives `mask`. */
function rotationFor(type: TileType, mask: number): number {
  for (let r = 0; r < 4; r++) if (rotateMask(BASE_MASK[type], r) === mask) return r;
  throw new Error(`mask ${mask} is not a rotation of ${type}`);
}

interface Net {
  adj: Uint8Array;
}

/** Fewest clockwise clicks after which tile `t` conducts every port in `req` (Infinity if none). */
export function clicksToCover(t: Tile, req: number): number {
  const saved = t.rotation;
  let best = Infinity;
  for (let k = 0; k < 4; k++) {
    t.rotation = ((saved + k) % 4) as 0 | 1 | 2 | 3;
    if ((openPorts(t) & req) === req) { best = k; break; }
  }
  t.rotation = saved;
  return best;
}

function manhattan(w: number, a: number, b: number): number {
  return Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w));
}

/** Random-weight shortest path from `from` to the first cell satisfying `isTarget`. */
function route(
  w: number, h: number, from: number, isTarget: (i: number) => boolean, blocked: (i: number) => boolean,
  cost: number[],
): number[] | null {
  const n = w * h;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  dist[from] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) return null;
    done[u] = true;
    if (u !== from && isTarget(u)) {
      const path = [u];
      while (path[path.length - 1] !== from) path.push(prev[path[path.length - 1]]);
      return path.reverse();
    }
    const x = u % w;
    const y = Math.floor(u / w);
    const next = [
      y > 0 ? u - w : -1, x < w - 1 ? u + 1 : -1, y < h - 1 ? u + w : -1, x > 0 ? u - 1 : -1,
    ];
    for (const v of next) {
      if (v < 0 || done[v]) continue;
      if (!isTarget(v) && blocked(v)) continue;
      const nd = dist[u] + cost[v];
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
    }
  }
}

function dirBetween(w: number, a: number, b: number): number {
  if (b === a - w) return N;
  if (b === a + 1) return E;
  if (b === a + w) return S;
  return W;
}

function link(net: Net, w: number, a: number, b: number): void {
  const d = dirBetween(w, a, b);
  net.adj[a] |= d;
  net.adj[b] |= opposite(d);
}

/** One generation attempt. Returns null when the random layout cannot satisfy the parameters. */
export function attemptGenerate(params: GenParams, seed: number): Puzzle | null {
  const rng = new Rng(seed);
  const { width: w, height: h } = params;
  const n = w * h;
  const net: Net = { adj: new Uint8Array(n) };

  // 2-3. Source, destinations and a connected network that reaches all of them.
  const source = rng.int(0, n - 1);
  const minDist = n >= 25 ? 3 : 2;
  const cand = rng.shuffle(Array.from({ length: n }, (_, i) => i).filter((i) => i !== source));
  const dests: number[] = [];
  for (const c of cand) {
    if (dests.length === params.destinations) break;
    if (manhattan(w, c, source) < minDist) continue;
    if (dests.some((d) => manhattan(w, c, d) < 2)) continue;
    dests.push(c);
  }
  if (dests.length < params.destinations) return null;
  const isDest = (i: number) => dests.includes(i);

  const inTree = new Uint8Array(n);
  inTree[source] = 1;
  let first = true;
  for (const d of rng.shuffle([...dests])) {
    const cost = Array.from({ length: n }, () => 1 + rng.next() * params.winding);
    const target = first
      ? (i: number) => i === source
      : (i: number) => inTree[i] === 1 && i !== source && !isDest(i) && popcount(net.adj[i]) < 4;
    const path = route(w, h, d, target, (i) => i === source || isDest(i) || false, cost);
    if (!path) return null;
    for (let k = 0; k + 1 < path.length; k++) link(net, w, path[k], path[k + 1]);
    for (const p of path) inTree[p] = 1;
    first = false;
  }

  const trunk = Uint8Array.from(net.adj); // ports needed to reach every destination
  const routeCell = (i: number) => inTree[i] === 1 && i !== source && !isDest(i);
  const neighbours = (i: number) => DIRS.map((d) => ({ d, j: neighbour({ width: w, height: h } as Board, i, d) })).filter((o) => o.j >= 0);

  // Loops: connect two adjacent route cells that are not yet linked.
  let loops = 0;
  for (let tries = 0; loops < params.loops && tries < 40; tries++) {
    const a = rng.int(0, n - 1);
    if (!routeCell(a) || popcount(net.adj[a]) >= 4) continue;
    const opts = neighbours(a).filter(({ d, j }) => routeCell(j) && !(net.adj[a] & d) && popcount(net.adj[j]) < 4);
    if (!opts.length) continue;
    link(net, w, a, rng.pick(opts).j);
    loops++;
  }
  // Spurs: dead-end stubs that lead nowhere.
  let spurs = 0;
  for (let tries = 0; spurs < params.spurs && tries < 40; tries++) {
    const a = rng.int(0, n - 1);
    if (!routeCell(a) || popcount(net.adj[a]) >= 4) continue;
    const opts = neighbours(a).filter(({ d, j }) => !(net.adj[a] & d) && !inTree[j] && j !== source && !isDest(j));
    if (!opts.length) continue;
    const { j } = rng.pick(opts);
    link(net, w, a, j);
    inTree[j] = 1;
    spurs++;
  }

  // 4-5. Tile types, target orientations and damaged ports.
  const tiles: Tile[] = new Array<Tile>(n);
  const target = new Array<number>(n).fill(0);
  const routeIdx: number[] = [];
  for (let i = 0; i < n; i++) if (routeCell(i)) routeIdx.push(i);
  let brokenLeft = params.broken;
  let brokenOnRoute = 0;
  const brokenSites = new Set(rng.shuffle([...routeIdx]).slice(0, Math.ceil(brokenLeft * 0.7)));

  for (let i = 0; i < n; i++) {
    if (i === source) { tiles[i] = makeTile('source', 0, { base: net.adj[i] }); continue; }
    if (isDest(i)) { tiles[i] = makeTile('destination', 0, { base: net.adj[i] }); continue; }
    if (!inTree[i]) continue;
    const req = net.adj[i];
    let full = req;
    let damage = 0;
    if (brokenLeft > 0 && brokenSites.has(i) && popcount(req) < 4) {
      const free = DIRS.filter((d) => !(req & d) && neighbour({ width: w, height: h } as Board, i, d) >= 0);
      if (free.length) {
        damage = rng.pick(free);
        full = req | damage;
        brokenLeft--;
        brokenOnRoute++;
      }
    }
    const type = typeForMask(full);
    const r = rotationFor(type, full);
    target[i] = r;
    tiles[i] = makeTile(type, r, { broken: rotateMask(damage, (4 - r) % 4) });
  }

  // Decoys fill the remaining cells.
  for (let i = 0; i < n; i++) {
    if (tiles[i]) continue;
    if (rng.chance(params.emptyChance)) { tiles[i] = makeTile('empty'); continue; }
    const r = rng.next() * 100;
    const type: TileType = r < 16 ? 'dead-end' : r < 42 ? 'straight' : r < 76 ? 'corner' : r < 96 ? 'tee' : 'cross';
    tiles[i] = makeTile(type, rng.int(0, 3));
  }
  // Remaining damage goes to decoys.
  const decoys = rng.shuffle(Array.from({ length: n }, (_, i) => i).filter((i) => !inTree[i] && tiles[i].type !== 'empty'));
  for (const i of decoys) {
    if (brokenLeft <= 0) break;
    const ports = DIRS.filter((d) => tiles[i].base & d);
    tiles[i].broken = rng.pick(ports);
    brokenLeft--;
  }

  // 6. Locked tiles (fixed at a valid orientation).
  const lockPool = rng.shuffle([...routeIdx.filter((i) => tiles[i].type !== 'cross' || tiles[i].broken)]);
  const decoyPool = decoys.filter((i) => tiles[i].type !== 'cross' || tiles[i].broken);
  let lockedOnRoute = 0;
  let locked = 0;
  const maxRouteLocks = Math.max(0, routeIdx.length - 2);
  for (let k = 0; k < params.locked; k++) {
    const useRoute = lockPool.length > 0 && lockedOnRoute < maxRouteLocks && (decoyPool.length === 0 || rng.chance(0.65));
    const i = useRoute ? lockPool.pop()! : decoyPool.pop();
    if (i === undefined) break;
    tiles[i].locked = true;
    if (useRoute) lockedOnRoute++;
    locked++;
  }

  // 7. Scramble only rotatable tiles; keep the known solution.
  const board: Board = { seed, width: w, height: h, tiles, source, destinations: dests };
  const networkRotatable = routeIdx.filter((i) => isRotatable(tiles[i]));
  const minPar = Math.max(2, Math.ceil(networkRotatable.length * 0.5));
  let par = 0;
  let ok = false;
  for (let tries = 0; tries < 40 && !ok; tries++) {
    for (const t of tiles) if (isRotatable(t)) t.rotation = rng.int(0, 3) as 0 | 1 | 2 | 3;
    par = 0;
    for (const i of routeIdx) if (isRotatable(tiles[i])) par += clicksToCover(tiles[i], trunk[i]);
    ok = par >= minPar && !computePower(board).solved;
  }
  if (!ok) return null;

  // The known solution: network tiles at target orientation, everything else untouched.
  const solution = tiles.map((t, i) => (routeIdx.includes(i) && isRotatable(t) ? target[i] : t.rotation));

  const network = [source, ...dests, ...routeIdx];
  const deg = (i: number) => popcount(net.adj[i]);
  let edges = 0;
  for (const i of network) edges += deg(i);
  edges /= 2;
  const metrics: Metrics = {
    cells: n,
    destinations: dests.length,
    par,
    locked,
    lockedOnRoute,
    broken: params.broken - brokenLeft,
    brokenOnRoute,
    branches: routeIdx.filter((i) => deg(i) >= 3).length,
    loops: Math.max(0, edges - network.length + 1),
    deadEnds: routeIdx.filter((i) => deg(i) === 1).length,
    routeTiles: routeIdx.length,
  };
  return { board, solution, network, required: Array.from(trunk), par, seed, params, metrics, fallback: false };
}

/**
 * Generate a verified puzzle. Bounded retries; every candidate is checked by the independent
 * validator; if nothing passes the hard-coded fallback is returned.
 * `accept` lets the caller reject candidates (e.g. measured difficulty out of range); the best
 * rejected candidate is kept if nothing is accepted within the attempt budget.
 */
export function generatePuzzle(
  params: GenParams, seed: number, accept?: (p: Puzzle) => number,
): Puzzle {
  let best: Puzzle | null = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const s = attempt === 0 ? seed : deriveSeed(seed, attempt);
    let p: Puzzle | null = null;
    try {
      p = attemptGenerate(params, s);
    } catch {
      p = null;
    }
    if (!p) continue;
    if (!verifyCertificate(p.board, p.solution).ok) continue;
    const penalty = accept ? accept(p) : 0;
    if (penalty === 0) return p;
    if (penalty < bestScore) { best = p; bestScore = penalty; }
  }
  return best ?? fallbackPuzzle(seed);
}

export { fallbackPuzzle };
