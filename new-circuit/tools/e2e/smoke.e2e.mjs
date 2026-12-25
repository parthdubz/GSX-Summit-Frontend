const { suite } = await import(process.env.WEB_GAME_QA);
import { READY, play, clickSel, tileSel } from './_helpers.mjs';

await suite('smoke', { width: 1280, height: 720 }, async ({ page, ok, shot, url, noErrors }) => {
  ok('game loads', await page.goto(`${url}?debug`, { ready: READY, timeout: 60000 }));
  ok('main menu shows title and Play', await page.ev(`document.querySelector('.logo').textContent === 'CIRCUIT' && !document.querySelector('#menu').hidden`));
  ok('menu lists best score and highest level', await page.ev(`!!document.querySelector('#stat-best') && !!document.querySelector('#stat-level')`));
  await shot('menu');
  ok('Play starts a round', await play(page));
  ok('board renders every tile', await page.ev(`document.querySelectorAll('.tile').length === __game.board.tiles.length`));
  ok('timer counts down by itself', await page.until(`__game.timer.remainingSeconds() < __game.round.seconds`, 4000));
  await shot('playing');
  const before = await page.ev(`__game.rotations`);
  const target = await page.ev(`__game.board.tiles.findIndex((t) => !t.locked && ['straight','corner','tee','dead-end'].includes(t.type))`);
  await clickSel(page, tileSel(target));
  ok('a real click rotates a tile 90 degrees clockwise', await page.until(`__game.rotations === ${before + 1}`, 2000));
  ok('rotation animates via CSS turn counter', await page.ev(`document.querySelector('${tileSel(target)}').style.getPropertyValue('--turn') !== ''`));
  ok('HUD shows terminals progress', await page.ev(`/\\d+ \\/ \\d+ powered/.test(document.getElementById('hud-term').textContent)`));
  ok('Instructions open from the menu', await (async () => {
    await page.ev(`__game.toMenu(); true`);
    for (const [btn, dlg] of [['open-how', 'dlg-how']]) {
      await clickSel(page, `#${btn}`);
      if (!(await page.until(`document.getElementById('${dlg}').open`, 2000))) return false;
      await page.ev(`document.querySelector('#${dlg} .close').click(); true`);
    }
    return true;
  })());
  ok('supplied sound effect files are served', await page.ev(`Promise.all(['error','rotate-1','terminal','crt-off'].map(n => fetch('sfx/' + n + '.mp3').then(r => r.ok && /audio/.test(r.headers.get('content-type') || '')))).then(a => a.every(Boolean))`));
  ok('menu shows only Play, readouts and Instructions: no Sound tab, Credits or flavour text', await (async () => {
    await page.ev(`__game.toMenu(); true`);
    return page.ev(`(() => { const t = document.getElementById('menu').innerText.toLowerCase(); return !/sound|credits|kestrel|sublevel|main bus/.test(t) && ['open-sound','open-credits','sys-sound','dlg-sound','dlg-credits'].every(id => !document.getElementById(id)); })()`);
  })());
  noErrors();
});
