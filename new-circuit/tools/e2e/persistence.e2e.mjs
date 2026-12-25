const { suite } = await import(process.env.WEB_GAME_QA);
import { READY, play, solveByClicking, clickSel } from './_helpers.mjs';

await suite('persistence', {}, async ({ page, ok, url, noErrors }) => {
  await page.goto(`${url}?debug&seed=11`, { ready: READY });
  await page.ev(`localStorage.clear(); true`);
  await page.goto(`${url}?debug&seed=11`, { ready: READY });
  await play(page);
  await solveByClicking(page);
  await page.until(`__game.phase === 'won'`, 5000);
  const score = await page.ev('__game.score');
  await page.goto(`${url}?debug&seed=12`, { ready: READY });
  ok('best score survives a refresh (AC-12)', await page.ev(`Number(document.getElementById('stat-best').textContent) === ${score}`), `score ${score}`);
  ok('longest run survives a refresh', await page.ev(`Number(document.getElementById('stat-level').textContent) >= 1`));
  // corrupted data must not break the game
  await page.ev(`localStorage.setItem('circuit.save.v1', '{"bestScore":"lots","completed":"x"}'); true`);
  ok('corrupted save is ignored on reload', await page.goto(`${url}?debug`, { ready: READY }) && await page.ev(`Number(document.getElementById('stat-best').textContent) === 0`));
  await page.ev(`localStorage.setItem('circuit.save.v1', 'not json at all'); true`);
  ok('garbage save does not crash', await page.goto(`${url}?debug`, { ready: READY }));
  await play(page);
  noErrors();
});
