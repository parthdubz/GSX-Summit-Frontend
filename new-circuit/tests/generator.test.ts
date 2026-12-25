import { describe, it, expect } from 'vitest';
import { generatePuzzle, attemptGenerate, GenParams } from '../src/engine/generator';
import { fallbackPuzzle } from '../src/engine/fallback';
import { verifyCertificate } from '../src/engine/validator';
import { computePower } from '../src/engine/power-flow';
import { solve } from '../src/engine/solver';
import { Rng } from '../src/engine/rng';
import { clicksToCover } from '../src/engine/generator';
import { rotateTile, brokenPorts, openPorts, isRotatable } from '../src/engine/circuit';

function randomParams(r: Rng): GenParams {
  const width = r.int(3, 7);
  const height = r.int(3, 7);
  return {
    width, height,
    destinations: r.int(1, Math.min(4, Math.floor(width * height / 8) + 1)),
    broken: r.int(0, 4), locked: r.int(0, 5), loops: r.int(0, 3), spurs: r.int(0, 3),
    emptyChance: r.next() * 0.3, winding: r.next() * 3,
  };
}

describe('generator (AC-10)', () => {
  it('1,000 seeded puzzles all have a verified solution', () => {
    const r = new Rng(12345);
    let fallbacks = 0;
    for (let seed = 1; seed <= 1000; seed++) {
      const params = randomParams(r);
      const p = generatePuzzle(params, seed);
      if (p.fallback) { fallbacks++; continue; }
      // Independent verifier accepts the known solution...
      const v = verifyCertificate(p.board, p.solution);
      expect(v.ok, `seed ${seed}: ${v.reason}`).toBe(true);
      // ...the main engine agrees when the solution is actually applied through legal rotations...
      const applied = { ...p.board, tiles: p.board.tiles.map((t) => ({ ...t })) };
      applied.tiles.forEach((t, i) => {
        let guard = 0;
        while (t.rotation !== p.solution[i] && guard++ < 4) expect(rotateTile(t)).toBe(true);
      });
      expect(computePower(applied).solved, `seed ${seed}`).toBe(true);
      // ...and the starting position is neither already solved nor trivially short.
      expect(computePower(p.board).solved).toBe(false);
      expect(p.par).toBeGreaterThanOrEqual(2);
      // Locked / fixed tiles are untouched by the solution; damage never lies on a used port.
      p.board.tiles.forEach((t, i) => { if (!isRotatable(t)) expect(p.solution[i]).toBe(t.rotation); });
      applied.tiles.forEach((t) => expect(openPorts(t) & brokenPorts(t)).toBe(0));
    }
    expect(fallbacks).toBeLessThan(10);
  }, 120000);

  it('is deterministic for a given seed', () => {
    const params: GenParams = { width: 5, height: 5, destinations: 2, broken: 2, locked: 2, loops: 1, spurs: 1, emptyChance: 0.1, winding: 1.5 };
    const a = generatePuzzle(params, 777);
    const b = generatePuzzle(params, 777);
    expect(JSON.stringify(a.board)).toBe(JSON.stringify(b.board));
    expect(a.solution).toEqual(b.solution);
    const c = generatePuzzle(params, 778);
    expect(JSON.stringify(c.board)).not.toBe(JSON.stringify(a.board));
  });

  it('independent search solver agrees on 200 puzzles up to 5x5', () => {
    const r = new Rng(99);
    let solved = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const params = { ...randomParams(r) };
      params.width = r.int(3, 5); params.height = r.int(3, 5);
      params.destinations = Math.min(params.destinations, 3);
      const p = generatePuzzle(params, seed * 7);
      if (p.fallback) continue;
      const res = solve(p.board, 300000);
      expect(res.exhausted && !res.solved, `seed ${seed} proven unsolvable but generator claims solvable`).toBe(false);
      if (res.solved) {
        solved++;
        expect(verifyCertificate(p.board, res.solution!).ok, `seed ${seed}`).toBe(true);
      }
    }
    expect(solved).toBeGreaterThan(180);
  }, 120000);

  it('par is achievable: clicking only the trunk tiles by exactly par wins', () => {
    const r = new Rng(5);
    for (let seed = 1; seed <= 300; seed++) {
      const p = generatePuzzle(randomParams(r), seed);
      if (p.fallback) continue;
      const b = { ...p.board, tiles: p.board.tiles.map((t) => ({ ...t })) };
      let clicks = 0;
      b.tiles.forEach((t, i) => {
        if (!p.required[i] || !isRotatable(t)) return;
        const k = clicksToCover(t, p.required[i]);
        for (let c = 0; c < k; c++) { rotateTile(t); clicks++; }
      });
      expect(clicks, `seed ${seed}`).toBe(p.par);
      expect(computePower(b).solved, `seed ${seed}`).toBe(true);
    }
  });

  it('falls back to a valid hand-made puzzle', () => {
    const f = fallbackPuzzle(1);
    expect(verifyCertificate(f.board, f.solution).ok).toBe(true);
    expect(computePower(f.board).solved).toBe(false);
    expect(solve(f.board).solved).toBe(true);
    // impossible parameters (more destinations than cells) must not hang or throw
    const bad = generatePuzzle({ width: 3, height: 3, destinations: 20, broken: 0, locked: 0, loops: 0, spurs: 0, emptyChance: 0, winding: 0 }, 5);
    expect(bad.fallback).toBe(true);
  });

  it('can produce every modifier', () => {
    const params: GenParams = { width: 6, height: 6, destinations: 3, broken: 3, locked: 4, loops: 2, spurs: 2, emptyChance: 0.1, winding: 2 };
    const p = attemptGenerate(params, 4242) ?? generatePuzzle(params, 4242);
    expect(p.metrics.destinations).toBeGreaterThan(1);
    expect(p.metrics.broken).toBeGreaterThan(0);
    expect(p.metrics.locked).toBeGreaterThan(0);
  });
});
