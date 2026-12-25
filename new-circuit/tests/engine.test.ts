import { describe, it, expect } from 'vitest';
import { rotateClockwise, rotateMask, rotateTile, makeTile, openPorts, N, E, S, W, clicksToReach, isRotatable } from '../src/engine/circuit';
import { computePower } from '../src/engine/power-flow';
import { verifyCertificate } from '../src/engine/validator';
import { solve } from '../src/engine/solver';
import { board } from './helpers';

describe('rotation (AC-01, AC-02)', () => {
  it('rotates the port mask 90 degrees clockwise', () => {
    expect(rotateClockwise(N)).toBe(E);
    expect(rotateClockwise(E)).toBe(S);
    expect(rotateClockwise(S)).toBe(W);
    expect(rotateClockwise(W)).toBe(N);
    expect(rotateClockwise(N | E)).toBe(E | S);
  });
  it('four rotations restore the original orientation', () => {
    for (let m = 0; m < 16; m++) expect(rotateMask(m, 4)).toBe(m);
    const t = makeTile('tee', 0);
    const before = openPorts(t);
    for (let i = 0; i < 4; i++) rotateTile(t);
    expect(openPorts(t)).toBe(before);
    expect(t.rotation).toBe(0);
  });
  it('rotates counter-clockwise too', () => {
    const t = makeTile('corner', 0);
    rotateTile(t, false);
    expect(openPorts(t)).toBe(N | W);
  });
  it('plain cross tiles do not rotate; damaged crosses do', () => {
    expect(isRotatable(makeTile('cross'))).toBe(false);
    expect(isRotatable(makeTile('cross', 0, { broken: N }))).toBe(true);
  });
});

describe('connections (AC-03, AC-04, AC-05, AC-06)', () => {
  it('flows through matching reciprocal ports', () => {
    const b = board([['S>E', 's1', 'D>W']]);
    expect(computePower(b).solved).toBe(true);
  });
  it('does not flow through mismatched ports', () => {
    const b = board([['S>E', 's0', 'D>W']]);
    const p = computePower(b);
    expect(p.solved).toBe(false);
    expect(p.powered[1]).toBe(0);
  });
  it('requires the port to face back (one-way ports do not conduct)', () => {
    const b = board([['S>E', 'e3', 'D>W']]); // dead end opening W only: faces the source but not the destination
    const p = computePower(b);
    expect(p.powered[1]).toBe(1);
    expect(p.solved).toBe(false);
  });
  it('rejects a connection through a broken port, on either side', () => {
    // straight rotation 1 has ports E/W (base N/S); break base N => effective E
    expect(computePower(board([['S>E', 's1!N', 'D>W']])).solved).toBe(false);
    expect(computePower(board([['S>E', 's1!S', 'D>W']])).solved).toBe(false);
    expect(computePower(board([['S>E', 's1', 'D>W']])).solved).toBe(true);
  });
  it('damage rotates with the tile', () => {
    const b = board([['S>E', 's0!N', 'D>W']]);
    const t = b.tiles[1];
    expect(computePower(b).solved).toBe(false);
    rotateTile(t); // base N -> E: broken on the source side now, still dead
    expect(computePower(b).solved).toBe(false);
    rotateTile(t);
    rotateTile(t);
    expect(computePower(b).solved).toBe(false);
  });
  it('locked tiles ignore rotation (AC-06)', () => {
    const b = board([['S>E', 's0L', 'D>W']]);
    expect(rotateTile(b.tiles[1])).toBe(false);
    expect(b.tiles[1].rotation).toBe(0);
    expect(computePower(b).solved).toBe(false);
  });
  it('a source surrounded by blanks powers nothing', () => {
    const b = board([['.', '.', '.'], ['.', 'S>E', '.'], ['.', '.', 'D>N']]);
    const p = computePower(b);
    expect(p.powered.reduce((a, v) => a + v, 0)).toBe(1);
    expect(p.solved).toBe(false);
  });
});

describe('multiple destinations (AC-07)', () => {
  // S at (0,1); tee (1,1) feeds D up (1,0) and D right (2,1).
  const make = (rot: number) => board([
    ['.', 'D>S', '.'],
    ['S>E', `t${rot}`, 'D>W'],
    ['.', '.', '.'],
  ]);
  it('needs every destination', () => {
    // tee base N|E|S. rotation 3 -> W|N|E: opens W (source), N (dest), E (dest) -> solved
    expect(computePower(make(3)).solved).toBe(true);
    // rotation 0 -> N|E|S: no west port, source cannot enter
    expect(computePower(make(0)).solved).toBe(false);
  });
  it('partial power does not win and reports progress', () => {
    const b = board([
      ['.', 'D>S', '.'],
      ['S>E', 'c3', 'D>W'], // corner rotation 3 = W|N: reaches the top destination only
      ['.', '.', '.'],
    ]);
    const p = computePower(b);
    expect(p.poweredDestinations).toBe(1);
    expect(p.totalDestinations).toBe(2);
    expect(p.solved).toBe(false);
  });
  it('handles loops and cross intersections', () => {
    // A cross passes power straight through in every direction.
    const b = board([['S>E', 'x0', 'D>W']]);
    expect(computePower(b).solved).toBe(true);
    // A loop around a 2x2 block terminates.
    const loop = board([
      ['S>E', 'c1', '.'],
      ['.', 'c0', 'D>W'],
    ]);
    expect(() => computePower(loop)).not.toThrow();
  });
});

describe('click cost', () => {
  it('counts the cheapest equivalent orientation', () => {
    const t = makeTile('straight', 1);
    expect(clicksToReach(t, 0)).toBe(2 - 1 === 1 ? 1 : 1); // 1->2 equals orientation 0 => 1 click
    expect(clicksToReach(makeTile('corner', 0), 2)).toBe(2);
  });
});

describe('validator (independent)', () => {
  it('accepts a legal winning certificate and counts clicks', () => {
    const b = board([['S>E', 's0', 'D>W']]);
    const v = verifyCertificate(b, [0, 1, 0]);
    expect(v.ok).toBe(true);
    expect(v.clicks).toBe(1);
  });
  it('rejects certificates that rotate locked tiles or fail to power', () => {
    expect(verifyCertificate(board([['S>E', 's0L', 'D>W']]), [0, 1, 0]).ok).toBe(false);
    expect(verifyCertificate(board([['S>E', 's0', 'D>W']]), [0, 0, 0]).ok).toBe(false);
    expect(verifyCertificate(board([['S>E', 's0!N', 'D>W']]), [0, 1, 0]).ok).toBe(false);
  });
});

describe('solver (independent, bounded)', () => {
  it('solves small boards and proves unsolvable ones', () => {
    const solvable = board([['S>E', 's0', 'c0'], ['.', '.', 'D>N']]);
    const r = solve(solvable);
    expect(r.solved).toBe(true);
    expect(verifyCertificate(solvable, r.solution!).ok).toBe(true);

    const blocked = board([['S>E', 's0L', 'D>W']]);
    const u = solve(blocked);
    expect(u.solved).toBe(false);
    expect(u.exhausted).toBe(true);
  });
  it('detects a destination unreachable because of broken ports', () => {
    const b = board([['S>E', 's0!N', 'D>W']]);
    expect(solve(b).solved).toBe(false);
  });
  it('respects locked tiles on the critical route', () => {
    const b = board([['S>E', 'c0L', 'D>S'], ['.', '.', '.']]);
    expect(solve(b).solved).toBe(false);
  });
});

void S; void W;
