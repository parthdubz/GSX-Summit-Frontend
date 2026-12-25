import { Board, isRotatable, rotateTile, neighbour, openPorts } from './engine/circuit';
import { PowerState, computePower } from './engine/power-flow';
import { deriveSeed } from './engine/rng';
import { Adaptive, Round, buildRound } from './systems/difficulty';
import { RoundTimer, Clock } from './systems/timer';
import { scoreRound, ScoreBreakdown } from './systems/scoring';
import { SaveStore } from './systems/save';

export type Phase = 'menu' | 'playing' | 'paused' | 'won' | 'lost';
export const MAX_HINTS = 3;

export interface GameEvents {
  /** A new puzzle is on screen (full re-render). */
  onRound?: (g: Game) => void;
  /** Tile `i` rotated (or a state change needs a repaint). */
  onChange?: (g: Game, tile: number, newlyPowered: number[]) => void;
  onTick?: (secondsLeft: number) => void;
  onPhase?: (phase: Phase, g: Game) => void;
  /** The player pressed a locked tile. */
  onLocked?: (tile: number) => void;
  onHint?: (tile: number) => void;
  onWin?: (score: ScoreBreakdown, g: Game) => void;
  onLose?: (g: Game) => void;
}

/** Game state machine. Pure of DOM: the UI subscribes through GameEvents. */
export class Game {
  phase: Phase = 'menu';
  level = 1;
  score = 0;
  streak = 0;
  rotations = 0;
  hintsUsed = 0;
  round!: Round;
  power!: PowerState;
  lastScore: ScoreBreakdown | null = null;
  adaptive = new Adaptive();
  readonly timer: RoundTimer;
  private resolved = false;
  private runSeed: number;
  private roundCounter = 0;
  private lastRecipe = '';
  private warned = new Set<number>();

  constructor(
    readonly save: SaveStore,
    private events: GameEvents = {},
    opts: { clock?: Clock; seed?: number } = {},
  ) {
    this.runSeed = opts.seed ?? (Math.random() * 0xffffffff) >>> 0;
    this.timer = new RoundTimer({
      onTick: (s) => this.events.onTick?.(s),
      onExpire: () => this.expire(),
    }, opts.clock);
  }

  get board(): Board {
    return this.round.puzzle.board;
  }

  setEvents(e: GameEvents): void {
    this.events = e;
  }

  /** Begin a fresh run at level 1. */
  startRun(seed?: number): void {
    if (seed !== undefined) this.runSeed = seed;
    this.level = 1;
    this.score = 0;
    this.streak = 0;
    this.adaptive = new Adaptive();
    this.lastRecipe = '';
    this.roundCounter = 0;
    this.newRound();
  }

  /** Generate and show a new puzzle at the current level; the countdown starts immediately. */
  newRound(): void {
    this.timer.stop();
    this.roundCounter++;
    const seed = deriveSeed(this.runSeed, this.roundCounter);
    this.round = buildRound(this.level, this.adaptive, seed, this.lastRecipe);
    this.lastRecipe = this.round.recipe;
    this.rotations = 0;
    this.hintsUsed = 0;
    this.lastScore = null;
    this.resolved = false;
    this.warned.clear();
    this.power = computePower(this.board);
    this.save.recordLevelReached(this.level);
    this.timer.reset(this.round.seconds);
    this.setPhase('playing');
    this.events.onRound?.(this);
    this.timer.start();
  }

  /** Rotate a tile. Ignored unless playing. Returns true when the tile actually turned. */
  rotate(i: number, clockwise = true): boolean {
    if (this.phase !== 'playing' || this.resolved) return false;
    this.timer.check(); // the clock decides first: a click after time ran out cannot win
    if (this.phase !== 'playing' || this.resolved) return false;
    const tile = this.board.tiles[i];
    if (!tile) return false;
    if (tile.locked) {
      this.events.onLocked?.(i);
      return false;
    }
    if (!isRotatable(tile)) return false;
    const before = this.power;
    rotateTile(tile, clockwise);
    this.rotations++;
    this.power = computePower(this.board);
    const newly = this.board.destinations.filter((d) => this.power.powered[d] && !before.powered[d]);
    this.events.onChange?.(this, i, newly);
    if (this.power.solved) this.win();
    return true;
  }

  private win(): void {
    if (this.resolved) return;
    this.resolved = true;
    const secondsLeft = this.timer.remainingSeconds();
    this.timer.stop();
    const s = scoreRound({
      secondsLeft, rotations: this.rotations, par: this.round.puzzle.par, hintsUsed: this.hintsUsed,
    });
    this.lastScore = s;
    this.score += s.total;
    this.streak++;
    this.adaptive.record({
      won: true, timeFraction: secondsLeft / this.round.seconds, efficiency: s.efficiency,
    });
    this.save.recordWin(this.level, this.score, this.streak);
    this.setPhase('won');
    this.events.onWin?.(s, this);
  }

  private expire(): void {
    if (this.resolved || this.phase !== 'playing') return;
    this.resolved = true;
    this.streak = 0;
    this.adaptive.record({ won: false, timeFraction: 0, efficiency: 0 });
    this.save.recordFail(this.score);
    this.setPhase('lost');
    this.events.onLose?.(this);
  }

  /** After a win: next level, fresh puzzle. */
  continueRun(): void {
    if (this.phase !== 'won') return;
    this.level++;
    this.newRound();
  }

  /** After a loss: a fresh run (score and difficulty ramp start over). */
  retry(): void {
    if (this.phase !== 'lost') return;
    this.startRun();
  }

  /** Puzzles restored in the current run (the game shows this instead of any level number). */
  get solved(): number {
    return this.level - 1 + (this.phase === 'won' ? 1 : 0);
  }

  /** Fresh puzzle, fresh timer, same level. Does not count as a failure. */
  restart(): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.newRound();
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.timer.pause();
    this.setPhase('paused');
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.setPhase('playing');
    this.timer.resume();
    this.timer.check();
  }

  toMenu(): void {
    this.timer.stop();
    this.resolved = true;
    this.setPhase('menu');
  }

  /** Highlight a tile that still has to turn, closest to the powered area. Costs points. */
  hint(): number {
    if (this.phase !== 'playing' || this.resolved || this.hintsUsed >= MAX_HINTS) return -1;
    const { required } = this.round.puzzle;
    const b = this.board;
    const wrong = b.tiles.map((_, i) => i).filter((i) =>
      required[i] !== 0 && isRotatable(b.tiles[i]) && (openPorts(b.tiles[i]) & required[i]) !== required[i]);
    if (!wrong.length) return -1;
    const touching = (i: number) => [1, 2, 4, 8].some((d) => {
      const j = neighbour(b, i, d);
      return j >= 0 && this.power.powered[j] === 1;
    });
    const pick = wrong.find(touching) ?? wrong[0];
    this.hintsUsed++;
    this.events.onHint?.(pick);
    return pick;
  }

  /** Called by the UI on each tick for warning thresholds; returns the threshold crossed once. */
  warning(secondsLeft: number): 15 | 5 | 0 {
    for (const t of [15, 5] as const) {
      if (secondsLeft <= t && !this.warned.has(t)) {
        this.warned.add(t);
        return t;
      }
    }
    return 0;
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.events.onPhase?.(p, this);
  }
}
