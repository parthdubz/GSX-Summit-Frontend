// Shared helpers for the CIRCUIT browser suites: real mouse clicks at element centres.
export const READY = '!!window.__game';

export async function center(page, selector) {
  return page.ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
}

export async function clickSel(page, selector) {
  const c = await center(page, selector);
  if (!c) throw new Error(`no element ${selector}`);
  await page.click(c.x, c.y);
}

export const tileSel = (i) => `.tile[data-i="${i}"]`;

/** Start a run through the real Play button. */
export async function play(page) {
  await clickSel(page, '#play');
  return page.until(`__game.phase === 'playing'`, 5000);
}

/** Click tiles with the real mouse until the known solution (trunk ports) is in place. Returns clicks made. */
export async function solveByClicking(page) {
  let clicks = 0;
  const n = await page.ev('__game.board.tiles.length');
  for (let i = 0; i < n; i++) {
    for (let guard = 0; guard < 4; guard++) {
      const needs = await page.ev(`(() => { const g = __game, t = g.board.tiles[${i}], req = g.round.puzzle.required[${i}];
        if (g.phase !== 'playing' || !req || t.locked || ['source','destination','empty'].includes(t.type)) return false;
        let m = t.base & ~t.broken; for (let k = 0; k < t.rotation; k++) m = ((m << 1) & 15) | (m >> 3);
        return (m & req) !== req; })()`);
      if (!needs) break;
      await clickSel(page, tileSel(i));
      clicks++;
    }
  }
  return clicks;
}
