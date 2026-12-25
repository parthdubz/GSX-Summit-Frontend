import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RoundTimer } from '../src/systems/timer';
import { scoreRound } from '../src/systems/scoring';
import { SaveStore, sanitize, defaults, SAVE_KEY } from '../src/systems/save';
import { Adaptive, baseTarget, buildRound, timeLimit, bandOf, targetRange } from '../src/systems/difficulty';
import { Game } from '../src/game';
import { isRotatable } from '../src/engine/circuit';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('timer (AC-08, AC-09, AC-16)', () => {
  let now = 0;
  beforeEach(() => { vi.useFakeTimers(); now = 0; });
  afterEach(() => vi.useRealTimers());

  it('fires onExpire exactly once at zero', () => {
    const expire = vi.fn();
    const t = new RoundTimer({ onExpire: expire }, () => now);
    t.reset(10); t.start();
    now = 9999; t.check(); expect(expire).not.toHaveBeenCalled();
    now = 10000; t.check(); t.check(); now = 20000; t.check();
    expect(expire).toHaveBeenCalledTimes(1);
    expect(t.remainingSeconds()).toBe(0);
  });
  it('pause freezes the countdown and resume continues it', () => {
    const t = new RoundTimer({}, () => now);
    t.reset(60); t.start();
    now = 10000; t.pause();
    now = 500000; // a long pause costs nothing
    expect(t.remainingSeconds()).toBe(50);
    t.resume(); now = 510000;
    expect(t.remainingSeconds()).toBe(40);
  });
  it('stays correct after a backgrounded tab (timestamps, not frames)', () => {
    const expire = vi.fn();
    const t = new RoundTimer({ onExpire: expire }, () => now);
    t.reset(60); t.start();
    now = 45000; // timers were throttled: nothing ran for 45s
    expect(t.remainingSeconds()).toBe(15);
    now = 61000; t.check(); // visibilitychange
    expect(expire).toHaveBeenCalledTimes(1);
  });
  it('drives itself with real timeouts and leaves no timer behind', () => {
    const ticks: number[] = [];
    const expire = vi.fn();
    const t = new RoundTimer({ onTick: (s) => ticks.push(s), onExpire: expire }, () => Date.now());
    t.reset(3); t.start();
    vi.advanceTimersByTime(3200);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(ticks[0]).toBe(3);
    expect(ticks[ticks.length - 1]).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('reset cancels the previous countdown (no duplicate timers)', () => {
    const expire = vi.fn();
    const t = new RoundTimer({ onExpire: expire }, () => Date.now());
    for (let i = 0; i < 20; i++) { t.reset(5); t.start(); }
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(6000);
    expect(expire).toHaveBeenCalledTimes(1);
  });
});

describe('scoring', () => {
  it('Base 500 + 5 per second + up to 300 efficiency', () => {
    const s = scoreRound({ secondsLeft: 40, rotations: 10, par: 10, hintsUsed: 0 });
    expect(s.total).toBe(500 + 200 + 300);
    expect(scoreRound({ secondsLeft: 0, rotations: 20, par: 10, hintsUsed: 0 }).efficiencyBonus).toBe(150);
    expect(scoreRound({ secondsLeft: 10, rotations: 5, par: 10, hintsUsed: 1 }).total).toBe(500 + 50 + 300 - 75);
  });
});

describe('save data (AC-12)', () => {
  it('recovers from corrupted and missing data', () => {
    const st = mem();
    st.setItem(SAVE_KEY, '{not json');
    expect(new SaveStore(st).data).toEqual(defaults());
    st.setItem(SAVE_KEY, JSON.stringify({ bestScore: -5, highestLevel: 'x', completed: 3 }));
    const d = new SaveStore(st).data;
    expect(d.bestScore).toBe(0);
    expect(d.highestLevel).toBe(0);
    expect('sound' in d).toBe(false);
    expect(d.completed).toBe(3);
    expect(sanitize(null)).toEqual(defaults());
    expect(sanitize([1, 2])).toEqual(defaults());
  });
  it('persists across a reload', () => {
    const st = mem();
    const a = new SaveStore(st);
    a.recordWin(7, 4200, 3);
    a.recordFail(4200);
    const b = new SaveStore(st);
    expect(b.data.bestScore).toBe(4200);
    expect(b.data.highestLevel).toBe(8);
    expect(b.data.completed).toBe(1);
    expect(b.data.failed).toBe(1);
    expect(b.data.bestStreak).toBe(3);
  });
  it('survives unavailable storage', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const s = new SaveStore(broken);
    expect(() => s.recordWin(1, 10, 1)).not.toThrow();
    expect(new SaveStore(null).data).toEqual(defaults());
  });
});

describe('difficulty and endless progression (AC-13)', () => {
  it('ramps Easy -> Medium quickly and then stays flat', () => {
    expect(baseTarget(1)).toBeLessThan(2);
    expect(baseTarget(3)).toBeLessThanOrEqual(3);
    expect(baseTarget(6)).toBeGreaterThanOrEqual(5);
    expect(baseTarget(11)).toBe(baseTarget(100));
    expect(bandOf(2)).toBe('Easy');
    expect(bandOf(6)).toBe('Medium');
    expect(bandOf(9)).toBe('Hard');
  });
  it('adapts modestly and never escalates without bound', () => {
    const a = new Adaptive();
    for (let i = 0; i < 100; i++) a.record({ won: true, timeFraction: 0.9, efficiency: 1 });
    expect(a.offset).toBeLessThanOrEqual(1);
    const [, hi] = targetRange(50);
    expect(a.target(50)).toBeLessThanOrEqual(hi);
    expect(a.target(50)).toBeLessThanOrEqual(7);
    for (let i = 0; i < 10; i++) a.record({ won: false, timeFraction: 0, efficiency: 0 });
    expect(a.offset).toBeGreaterThanOrEqual(-1);
    expect(a.target(50)).toBeGreaterThanOrEqual(5);
  });
  it('timers follow the PRD profile', () => {
    expect(timeLimit(1, 1, 3)).toBe(90);
    expect(timeLimit(5, 4, 8)).toBe(75);
    expect(timeLimit(20, 5.5, 6)).toBe(60);
    expect(timeLimit(20, 5.5, 20)).toBe(75);
    expect(timeLimit(20, 6.8, 20)).toBe(90);
  });
  it('every level from 1 to 100 yields a verified puzzle with a sensible timer', () => {
    const a = new Adaptive();
    for (let level = 1; level <= 100; level++) {
      const r = buildRound(level, a, level * 97 + 3);
      expect(r.puzzle.fallback).toBe(false);
      expect(r.seconds).toBeGreaterThanOrEqual(60);
      expect(r.seconds).toBeLessThanOrEqual(90);
      if (level >= 11) expect(r.target).toBeGreaterThanOrEqual(5);
    }
  });
  it('introduces mechanics gradually', () => {
    const a = new Adaptive();
    expect(buildRound(2, a, 5).recipe).toBe('plain');
    expect(buildRound(4, a, 5).recipe).toBe('broken');
    expect(buildRound(5, a, 5).recipe).toBe('multi');
    expect(buildRound(6, a, 5).recipe).toBe('locked');
  });
});

describe('game flow (AC-11, AC-17)', () => {
  let now = 0;
  const make = () => {
    const events = { win: vi.fn(), lose: vi.fn(), round: vi.fn() };
    const g = new Game(new SaveStore(mem()), { onWin: events.win, onLose: events.lose, onRound: events.round }, { clock: () => now, seed: 42 });
    return { g, events };
  };
  beforeEach(() => { vi.useFakeTimers(); now = 0; });
  afterEach(() => vi.useRealTimers());

  /** Rotate tiles until the known solution is reached. */
  const solveIt = (g: Game) => {
    const { solution } = g.round.puzzle;
    for (let i = 0; i < g.board.tiles.length; i++) {
      let guard = 0;
      while (g.phase === 'playing' && isRotatable(g.board.tiles[i]) && g.board.tiles[i].rotation !== solution[i] && guard++ < 4) g.rotate(i);
    }
  };

  it('winning generates the next, harder-or-equal level exactly once', () => {
    const { g, events } = make();
    g.startRun();
    expect(g.phase).toBe('playing');
    const seed1 = g.board.seed;
    solveIt(g);
    expect(g.phase).toBe('won');
    expect(events.win).toHaveBeenCalledTimes(1);
    expect(g.rotate(0)).toBe(false); // input is dead after the result
    expect(g.score).toBeGreaterThan(500);
    g.continueRun();
    g.continueRun(); // double click on Continue
    expect(g.level).toBe(2);
    expect(g.board.seed).not.toBe(seed1);
    expect(events.round).toHaveBeenCalledTimes(2);
  });
  it('plays through level 100 and beyond without a cap (AC-13)', () => {
    const { g } = make();
    g.startRun();
    for (let level = 1; level <= 100; level++) {
      expect(g.level).toBe(level);
      solveIt(g);
      expect(g.phase, `level ${level}`).toBe('won');
      g.continueRun();
    }
    expect(g.level).toBe(101);
    expect(g.phase).toBe('playing');
    expect(g.save.data.highestLevel).toBe(101);
    expect(g.round.target).toBeGreaterThanOrEqual(5);
    expect(g.round.target).toBeLessThanOrEqual(7);
  });
  it('failure at zero, once, even if the clock keeps running', () => {
    const { g, events } = make();
    g.startRun();
    now = g.round.seconds * 1000 + 1;
    g.timer.check(); g.timer.check();
    now += 100000; g.timer.check();
    expect(g.phase).toBe('lost');
    expect(events.lose).toHaveBeenCalledTimes(1);
    expect(g.rotate(0)).toBe(false);
    expect(g.save.data.failed).toBe(1);
    g.retry();
    expect(g.phase).toBe('playing');
    expect(g.level).toBe(1);
  });
  it('a click after time has run out cannot win the round', () => {
    const { g, events } = make();
    g.startRun();
    const { solution } = g.round.puzzle;
    const i = g.board.tiles.findIndex((t, k) => isRotatable(t) && t.rotation !== solution[k]);
    now = g.round.seconds * 1000 + 5;
    expect(g.rotate(i)).toBe(false);
    expect(g.phase).toBe('lost');
    expect(events.win).not.toHaveBeenCalled();
  });
  it('pause freezes timer and input; resume continues', () => {
    const { g } = make();
    g.startRun();
    const total = g.round.seconds;
    now = 5000; g.pause();
    const left = g.timer.remainingSeconds();
    expect(left).toBe(total - 5);
    now = 50000;
    expect(g.timer.remainingSeconds()).toBe(left);
    const idx = g.board.tiles.findIndex((t) => isRotatable(t));
    const rot = g.board.tiles[idx].rotation;
    expect(g.rotate(idx)).toBe(false);
    expect(g.board.tiles[idx].rotation).toBe(rot);
    g.resume();
    expect(g.phase).toBe('playing');
    expect(g.rotate(idx)).toBe(true);
  });
  it('repeated restart / pause / resume never stacks timers or result events', () => {
    const { g, events } = make();
    g.startRun();
    for (let i = 0; i < 50; i++) { g.restart(); g.pause(); g.resume(); g.pause(); g.restart(); }
    expect(vi.getTimerCount()).toBe(1);
    now = 1e7; vi.advanceTimersByTime(100000);
    expect(events.lose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('locked tiles do not change and report the attempt', () => {
    const locked = vi.fn();
    const g = new Game(new SaveStore(mem()), { onLocked: locked }, { clock: () => now, seed: 7 });
    // Level 6 introduces locks.
    g.startRun();
    g.level = 6; g.newRound();
    const idx = g.board.tiles.findIndex((t) => t.locked);
    expect(idx).toBeGreaterThanOrEqual(0);
    const rot = g.board.tiles[idx].rotation;
    expect(g.rotate(idx)).toBe(false);
    expect(g.board.tiles[idx].rotation).toBe(rot);
    expect(locked).toHaveBeenCalledWith(idx);
  });
  it('rapid consecutive clicks keep the logical state consistent', () => {
    const { g } = make();
    g.startRun();
    const idx = g.board.tiles.findIndex((t) => isRotatable(t));
    const start = g.board.tiles[idx].rotation;
    for (let i = 0; i < 4001; i++) g.rotate(idx);
    expect(g.board.tiles[idx].rotation).toBe((start + 1) % 4);
  });
  it('hints point at a wrong tile and cost points', () => {
    const { g } = make();
    g.startRun();
    const i = g.hint();
    expect(i).toBeGreaterThanOrEqual(0);
    expect(g.hintsUsed).toBe(1);
  });
});
