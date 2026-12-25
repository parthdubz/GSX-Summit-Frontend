import { buildRound, Adaptive } from '../src/systems/difficulty';
const a = new Adaptive();
for (const level of [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 20]) {
  const rows: string[] = [];
  let sum = 0, fb = 0, t0 = Date.now();
  const N = 60;
  const sizes = new Set<string>();
  for (let s = 1; s <= N; s++) {
    const r = buildRound(level, a, s * 31 + level);
    sum += r.rating; if (r.puzzle.fallback) fb++;
    sizes.add(`${r.puzzle.board.width}x${r.puzzle.board.height}`);
    if (s <= 3) rows.push(`${r.recipe}:${r.rating}/${r.puzzle.par}p/${r.seconds}s`);
  }
  console.log(`L${level} target ${a.target(level)} avg ${(sum / N).toFixed(2)} fb ${fb} ${Date.now() - t0}ms sizes ${[...sizes].join(',')} | ${rows.join(' ')}`);
}
