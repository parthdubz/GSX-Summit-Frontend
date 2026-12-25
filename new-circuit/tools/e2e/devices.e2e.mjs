const { suite } = await import(process.env.WEB_GAME_QA);
import { READY, play, center, tileSel } from './_helpers.mjs';

const FITS = 'document.documentElement.scrollWidth <= innerWidth + 1';

await suite('devices', {}, async ({ page, ok, shot, url, noErrors }) => {
  for (const [device, landscape] of [['iphone', false], ['iphone', true], ['android', false], ['android', true], ['chromebook', false]]) {
    const label = `${device}${device === 'chromebook' ? '' : landscape ? ' landscape' : ' portrait'}`;
    await page.device(device, { landscape });
    ok(`${label}: menu loads without horizontal overflow`, await page.goto(`${url}?debug&d=${Math.random()}`, { ready: READY }) && await page.ev(FITS));
    await page.ev(`document.querySelector('#play').click(); true`);
    await page.until(`__game.phase === 'playing'`, 4000);
    // The biggest board stresses the layout most.
    await page.ev(`__game.level = 12; __game.newRound(); true`);
    ok(`${label}: no horizontal overflow in game`, await page.ev(FITS));
    const fits = await page.ev(`(() => { const b = document.getElementById('board').getBoundingClientRect(), c = document.getElementById('hud-best').getBoundingClientRect();
      return b.left >= 0 && b.right <= innerWidth + 1 && c.bottom <= innerHeight + 1 && c.top >= 0 && c.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1; })()`);
    ok(`${label}: board and score readout fit the screen`, fits, await page.ev('innerWidth + "x" + innerHeight'));
    ok(`${label}: countdown clock is on screen`, await page.ev(`(() => { const r = document.getElementById('hud-time').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 40; })()`));
    ok(`${label}: score and best score on screen`, await page.ev(`['hud-score', 'hud-best'].every(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight; })`));
    const tile = await center(page, tileSel(0));
    ok(`${label}: tiles are large enough to touch (>=34px)`, tile.w >= 34, `${Math.round(tile.w)}px`);
    // touch rotation (AC-14)
    const i = await page.ev(`__game.board.tiles.findIndex(t => !t.locked && ['straight','corner','tee','dead-end'].includes(t.type))`);
    const c = await center(page, tileSel(i));
    await page.tap(c.x, c.y);
    ok(`${label}: tap rotates a tile`, await page.until(`__game.rotations === 1`, 2000));
    await shot(label.replace(/ /g, '-'));
  }
  noErrors();
});
