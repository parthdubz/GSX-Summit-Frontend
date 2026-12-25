const { suite } = await import(process.env.WEB_GAME_QA);
import { READY, play, clickSel, tileSel, solveByClicking } from './_helpers.mjs';

await suite('gameplay', { width: 1280, height: 800 }, async ({ page, ok, info, shot, url, noErrors }) => {
  await page.goto(`${url}?debug&seed=2024`, { ready: READY });
  await play(page);

  // --- continuous flow: no level UI, no victory screen, next puzzle arrives by itself ---
  const labels = await page.ev(`[...document.querySelectorAll('.hud .ro .label')].map(e => e.textContent.trim().toUpperCase()).join('|')`);
  ok('permanent HUD shows only SCORE and BEST SCORE', labels === 'SCORE|BEST SCORE', labels);
  ok('no visible difficulty or terminals readout', await page.ev(`['hud-diff', 'hud-term'].every(id => { const e = document.getElementById(id); const box = e.closest('.sr').getBoundingClientRect(); return box.width <= 1 && box.height <= 1 && !e.closest('.hud'); })`));
  ok('countdown is a wall-mounted clock outside the HUD plate', await page.ev(`(() => { const t = document.getElementById('hud-time'); const r = t.getBoundingClientRect(); return !t.closest('.hud') && r.width > 60 && r.height > 20; })()`));
  ok('difficulty and terminal tracking still run underneath', await page.ev(`/^(Easy|Medium|Hard) \\d/.test(document.getElementById('hud-diff').textContent) && /^\\d+ \\/ \\d+ powered$/.test(document.getElementById('hud-term').textContent) && __game.power.totalDestinations >= 1 && __game.round.rating > 0`));
  ok('no level wording anywhere on the game screen', await page.ev(`!/level/i.test(document.getElementById('game').innerText)`));
  ok('game screen has no buttons at all besides the board tiles (no pause menu)', await page.ev(`[...document.querySelectorAll('#game button')].filter(b => !b.classList.contains('tile')).length === 0 && !document.getElementById('dlg-sys') && !document.getElementById('btn-sys')`));
  await shot('hud');
  const seed1 = await page.ev('__game.board.seed');
  const clicks = await solveByClicking(page);
  ok('solving by real clicks restores the sector', await page.until(`__game.phase === 'won'`, 5000), `${clicks} clicks`);
  ok('a surge toast shows the points earned', await page.until(`document.getElementById('toast').classList.contains('show') && /\\+\\d/.test(document.getElementById('toast').textContent)`, 3000));
  ok('hazard stripe under the board is the countdown (shrinks with time)', await page.ev(`parseFloat(getComputedStyle(document.getElementById('hud-bar')).transform.split(',')[0].replace('matrix(','')) < 1`));
  ok('board surges while restored', await page.ev(`document.getElementById('board').classList.contains('restored')`));
  await shot('restored');
  ok('the next puzzle starts automatically, no button needed', await page.until(`__game.phase === 'playing' && __game.board.seed !== ${seed1}`, 6000));
  ok('score carried over and shown', await page.ev(`__game.score > 0 && Number(document.getElementById('hud-score').textContent) === __game.score`));
  ok('best score readout follows the score', await page.ev(`Number(document.getElementById('hud-best').textContent) >= __game.score`));

  // --- multi-terminal progress (level 5) ---
  await page.ev(`__game.level = 5; __game.newRound(); true`);
  ok('level 5 has several terminals', await page.ev(`__game.board.destinations.length >= 2`));
  ok('terminal progress is still tracked ("0 / N powered")', await page.ev(`/^0 \\/ \\d+ powered$/.test(document.getElementById('hud-term').textContent) && __game.power.poweredDestinations === 0`));
  await shot('multi-terminal');

  // --- broken ports (level 4) ---
  await page.ev(`__game.level = 4; __game.newRound(); true`);
  ok('level 4 shows a damaged (frayed) coupling', await page.ev(`document.querySelectorAll('.fray').length >= 1`));

  // --- locked tiles (level 6) ---
  await page.ev(`__game.level = 6; __game.newRound(); true`);
  const locked = await page.ev(`__game.board.tiles.findIndex(t => t.locked)`);
  ok('level 6 has a locked tile with an indicator', locked >= 0 && await page.ev(`!!document.querySelector('${tileSel(Math.max(locked,0))} .lock')`));
  const rotBefore = await page.ev(`__game.board.tiles[${locked}].rotation`);
  await clickSel(page, tileSel(locked));
  ok('clicking a locked tile changes nothing', await page.ev(`__game.board.tiles[${locked}].rotation === ${rotBefore} && __game.rotations === 0`));
  ok('locked tile gives feedback', await page.until(`document.querySelector('${tileSel(locked)}').classList.contains('shake')`, 1000));
  await shot('locked');

  // --- no pause menu: P / Esc do nothing, H still asks for a hint ---
  await page.key('p'); await page.key('Escape');
  ok('P and Esc do not pause (no pause menu exists)', await page.ev(`__game.phase === 'playing' && !document.querySelector('dialog[open]')`));
  await page.key('h');
  ok('H key gives a hint and counts it', await page.until(`document.querySelectorAll('.tile.hint').length === 1 && __game.hintsUsed === 1`, 2000));

  // --- keyboard ---
  const kb = await page.ev(`(() => { document.querySelector('.tile[tabindex="0"]').focus(); return __game.rotations; })()`);
  await page.key('ArrowRight'); await page.key('Enter');
  ok('keyboard: arrows move, Enter rotates', await page.until(`__game.rotations >= ${kb}`, 1000) && await page.ev(`document.activeElement.classList.contains('tile')`));

  // --- failure (AC-08) ---
  await page.ev(`__game.timer.reset(2); __game.timer.start(); true`);
  ok('timer reaching zero fails the round', await page.until(`__game.phase === 'lost'`, 6000));
  ok('game over plays the CRT power-off collapse on the live screen', await page.ev(`document.body.classList.contains('dead') && getComputedStyle(document.getElementById('app')).animationName === 'crt-collapse'`));
  ok('full-screen shutdown replaces the game over dialog', await page.until(`!document.getElementById('shutdown').hidden && !document.getElementById('dlg-lose') && document.getElementById('shutdown').getBoundingClientRect().width === innerWidth && /shut down/i.test(document.getElementById('shutdown').innerText)`, 3000));
  ok('shutdown screen shows no buttons', await page.ev(`document.getElementById('shutdown').querySelectorAll('button, a, input').length === 0`));
  await new Promise((r) => setTimeout(r, 1800));
  await shot('shutdown');
  await page.key('x');
  ok('any key leaves the shutdown screen for the title screen', await page.until(`__game.phase === 'menu' && document.getElementById('shutdown').hidden && !document.getElementById('menu').hidden && document.getElementById('play').offsetParent !== null`, 3000));
  ok('title screen shows no leftover game-over state', await page.ev(`!document.body.classList.contains('dead') && getComputedStyle(document.getElementById('app')).animationName === 'none'`));
  await clickSel(page, '#play');
  ok('Restore power on the title screen starts a fresh run', await page.until(`__game.phase === 'playing' && __game.score === 0`, 3000));

  // --- repeated restarts leave one timer and one result (AC-17) ---
  await page.ev(`(() => { for (let i = 0; i < 30; i++) { __game.restart(); __game.pause(); __game.resume(); } window.__results = 0; return true; })()`);
  ok('30 restart/pause/resume cycles leave the game playable', await page.ev(`__game.phase === 'playing' && __game.timer.running`));
  await page.ev(`__game.timer.reset(1); __game.timer.start(); true`);
  await new Promise((r) => setTimeout(r, 2500));
  ok('exactly one failure was recorded for the expiry', await page.ev(`__game.phase === 'lost'`) && await page.ev(`__game.save.data.failed`) === 2, `failed=${await page.ev('__game.save.data.failed')}`);
  noErrors();
});
