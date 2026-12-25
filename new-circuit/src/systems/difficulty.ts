import { GenParams, Metrics, Puzzle, generatePuzzle } from '../engine/generator';
import { Rng, deriveSeed } from '../engine/rng';

export type Band = 'Easy' | 'Medium' | 'Hard';
export type Modifier = 'multi' | 'broken' | 'locked';

/** Intended difficulty (1-10) of each level before adaptation. */
export function baseTarget(level: number): number {
  const table = [0, 1.5, 2.2, 3.0, 3.8, 4.4, 5.0, 5.4, 5.8, 6.0, 6.0];
  return level < table.length ? table[level] : 6.0;
}

/** Allowed target range per level: endless play stays inside 5-7 (stable Medium). */
export function targetRange(level: number): [number, number] {
  if (level <= 3) return [1, 3.4];
  if (level <= 10) return [3, 7];
  return [5, 7];
}

export function bandOf(rating: number): Band {
  const r = Math.round(rating);
  return r <= 3 ? 'Easy' : r <= 7 ? 'Medium' : 'Hard';
}

/** Measured complexity of a generated puzzle on a 1-10 scale. Grid size alone is not enough. */
export function rate(m: Metrics): number {
  const raw =
    m.cells * 0.06 +
    m.par * 0.25 +
    (m.destinations - 1) * 0.8 +
    m.lockedOnRoute * 0.4 + (m.locked - m.lockedOnRoute) * 0.08 +
    m.brokenOnRoute * 0.35 + (m.broken - m.brokenOnRoute) * 0.08 +
    m.branches * 0.2 + m.loops * 0.35 + m.deadEnds * 0.1 - 0.3;
  return Math.min(10, Math.max(1, Math.round(raw * 10) / 10));
}

/** Timer length: Easy 90, early Medium 75, stable Medium 60-75, complex Medium 75-90. */
export function timeLimit(level: number, rating: number, par: number): number {
  if (level <= 3) return 90;
  if (level <= 6) return 75;
  const base = rating >= 6.3 ? 75 : 60;
  const extra = Math.min(15, Math.max(0, Math.round(((par - 6) * 1.5) / 5) * 5));
  return base + extra;
}

export interface RoundResult {
  won: boolean;
  /** Seconds remaining / seconds available (0 when failed). */
  timeFraction: number;
  /** 0..1 rotation efficiency. */
  efficiency: number;
}

/** Player-performance tracker. Nudges the target a little; never escalates without bound. */
export class Adaptive {
  offset = 0;
  streak = 0;
  recent: RoundResult[] = [];
  private lastFailed = false;

  record(r: RoundResult): void {
    this.recent.push(r);
    if (this.recent.length > 5) this.recent.shift();
    if (!r.won) {
      this.streak = 0;
      this.offset -= this.lastFailed ? 0.7 : 0.4;
      this.lastFailed = true;
    } else {
      this.streak++;
      this.lastFailed = false;
      if (r.timeFraction >= 0.45 && r.efficiency >= 0.7) this.offset += this.streak >= 2 ? 0.35 : 0.25;
      else if (r.timeFraction < 0.15 || r.efficiency < 0.35) this.offset -= 0.2;
      else this.offset *= 0.8;
    }
    this.offset = Math.max(-1, Math.min(1, this.offset));
  }

  /** Target rating for a level including adaptation, clamped to that level's allowed range. */
  target(level: number): number {
    const [lo, hi] = targetRange(level);
    return Math.max(lo, Math.min(hi, baseTarget(level) + this.offset));
  }
}

const ALL: Modifier[] = ['broken', 'locked', 'multi'];

/** Modifier recipe for a level (a combination, introduced gradually, varied in endless play). */
export function chooseRecipe(level: number, rng: Rng, last: string): Modifier[] {
  if (level <= 3) return [];
  if (level === 4) return ['broken'];
  if (level === 5) return ['multi'];
  if (level === 6) return ['locked'];
  const pool: Modifier[][] = [];
  const subsets = [[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]];
  for (const s of subsets) {
    const size = s.length;
    if (level === 7 && size > 2) continue;
    if (level <= 10 && size < 2) continue;
    const weight = level <= 10 ? 1 : size === 1 ? 1 : size === 2 ? 2 : 1;
    for (let k = 0; k < weight; k++) pool.push(s.map((i) => ALL[i]));
  }
  const options = pool.filter((p) => key(p) !== last);
  return rng.pick(options.length ? options : pool);
}

export const key = (mods: Modifier[]): string => [...mods].sort().join('+') || 'plain';

/** Generation parameters for target difficulty `d` and a modifier recipe. */
export function paramsFor(level: number, d: number, mods: Modifier[], rng: Rng): GenParams {
  if (level === 1) {
    return { width: 3, height: 3, destinations: 1, broken: 0, locked: 0, loops: 0, spurs: 0, emptyChance: 0.2, winding: 0.5 };
  }
  let smin = Math.max(3, Math.min(6, Math.round(2.8 + d * 0.4)));
  let smax = Math.min(7, smin + 1 + (d >= 6.5 && rng.chance(0.25) ? 1 : 0));
  if (level <= 3) { smin = level === 2 ? 3 : 4; smax = 4; }
  const width = rng.int(smin, smax);
  const height = Math.max(smin, Math.min(smax, width + rng.int(-1, 1)));
  const multi = mods.includes('multi');
  return {
    width,
    height,
    destinations: multi ? (width * height >= 25 && d >= 5.5 && rng.chance(0.5) ? 3 : 2) : 1,
    broken: mods.includes('broken') ? Math.max(1, Math.min(4, Math.round(1 + (d - 3) * 0.5))) : 0,
    locked: mods.includes('locked') ? Math.max(1, Math.min(4, 1 + Math.floor((d - 3) / 1.5))) : 0,
    loops: d >= 4.5 ? rng.int(0, 3) : 0,
    spurs: d >= 3 ? rng.int(0, 2) : 0,
    emptyChance: 0.12,
    winding: 0.5 + d * 0.25,
  };
}

export interface Round {
  puzzle: Puzzle;
  level: number;
  rating: number;
  band: Band;
  seconds: number;
  recipe: string;
  target: number;
}

/** Build one round: choose a recipe, generate a verified puzzle, measure it, assign the timer. */
export function buildRound(level: number, adaptive: Adaptive, seed: number, lastRecipe = ''): Round {
  const rng = new Rng(deriveSeed(seed, level));
  const target = adaptive.target(level);
  const mods = chooseRecipe(level, rng, lastRecipe);
  const params = paramsFor(level, target, mods, rng);
  const tolerance = level <= 3 ? 1.2 : 1.0;
  const puzzle = generatePuzzle(params, seed, (p) => {
    const miss = Math.abs(rate(p.metrics) - target);
    return miss <= tolerance ? 0 : miss;
  });
  const rating = puzzle.fallback ? 1 : rate(puzzle.metrics);
  return {
    puzzle, level, rating, band: bandOf(rating), seconds: timeLimit(level, rating, puzzle.par),
    recipe: key(mods), target,
  };
}
