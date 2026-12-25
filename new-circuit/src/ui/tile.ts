import { Tile, rotateMask } from '../engine/circuit';
import type { PowerState } from '../engine/power-flow';

const BITS = [1, 2, 4, 8];
const ANGLE: Record<number, number> = { 1: 0, 2: 90, 4: 180, 8: 270 };
const ARC = 'M50 50L51.5 43 48 36 51 28 49 21 51.5 13 48.5 7 50 0';

/**
 * One conductor arm, drawn pointing north and rotated into place. Layers: recessed trench, insulated
 * cable, bare conductor, live glow, crackling arc, and a coupling ferrule with a status lamp at the
 * module edge. A damaged arm stops short, frays and sparks.
 */
function arm(bit: number, broken: boolean): string {
  const g = (inner: string) => `<g class="p${broken ? ' bad' : ''}" data-b="${bit}" transform="rotate(${ANGLE[bit]} 50 50)">${inner}</g>`;
  const ferrule = '<rect class="ferrule" x="40" y="0" width="20" height="6.5" rx="1.6"/><circle class="led" cx="50" cy="3.2" r="1.7"/>';
  if (broken) {
    const d = 'M50 50V35';
    return g(
      `<path class="trench" d="M50 50V0"/><path class="cable" d="${d}"/><path class="wire" d="${d}"/>` +
      '<path class="fray" d="M50 35 45.5 28.5M50 35 51 26M50 35 55 29.5"/>' +
      '<circle class="spark" cx="50" cy="29" r="3.2"/><circle class="spark s2" cx="53" cy="26" r="1.8"/>' + ferrule,
    );
  }
  const d = 'M50 50V0';
  return g(
    `<path class="trench" d="${d}"/><path class="cable" d="${d}"/><path class="wire" d="${d}"/>` +
    `<path class="glow" d="${d}"/><path class="current" d="${d}"/><path class="arc" d="${ARC}"/>` + ferrule,
  );
}

const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3h1.5v10h-13V11zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';

function deco(t: Tile): string {
  switch (t.type) {
    case 'source':
      return '<rect class="housing" x="19" y="19" width="62" height="62" rx="6"/>' +
        '<path class="vent" d="M28 30h44M28 35h44M28 40h44"/>' +
        '<circle class="src-lamp" cx="50" cy="56" r="9.5"/><path class="bolt" d="M52 48 44.5 58h5.5l-2 8 8-11h-5.5z"/>' +
        '<circle class="bolt-head" cx="25" cy="25" r="2"/><circle class="bolt-head" cx="75" cy="25" r="2"/><circle class="bolt-head" cx="25" cy="75" r="2"/><circle class="bolt-head" cx="75" cy="75" r="2"/>';
    case 'destination':
      return '<circle class="rim" cx="50" cy="50" r="27"/><circle class="lens" cx="50" cy="50" r="19"/>' +
        '<path class="glint" d="M38 41a15 15 0 0 1 12-8"/><circle class="bolt-head" cx="50" cy="19.5" r="1.8"/><circle class="bolt-head" cx="50" cy="80.5" r="1.8"/>';
    case 'empty':
      return '<path class="vent" d="M30 40h40M30 50h40M30 60h40"/>';
    default:
      return '<circle class="hub-ring" cx="50" cy="50" r="12.5"/><circle class="hub-cap" cx="50" cy="50" r="8.5"/><path class="slot" d="M45.5 50h9"/>';
  }
}

/** Create the DOM for a tile. Logical state is applied separately by paintTile. */
export function createTileEl(t: Tile, index: number, x: number, y: number): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `tile t-${t.type}`;
  el.dataset.i = String(index);
  el.setAttribute('role', 'gridcell');
  el.tabIndex = -1;
  el.setAttribute('aria-label', label(t, x, y));
  let arms = '';
  for (const b of BITS) if (t.base & b) arms += arm(b, (t.broken & b) !== 0);
  const turns = t.type !== 'source' && t.type !== 'destination' && t.type !== 'empty';
  el.innerHTML =
    '<span class="socket"></span>' +
    `<span class="plate${turns ? ' rot' : ''}"><svg class="art" viewBox="0 0 100 100" aria-hidden="true">${arms}</svg></span>` +
    `<svg class="deco" viewBox="0 0 100 100" aria-hidden="true">${deco(t)}</svg>${t.locked ? LOCK : ''}`;
  if (t.locked) el.classList.add('locked');
  el.style.setProperty('--turn', String(t.rotation));
  el.style.setProperty('--s', `${(Math.random() * 5).toFixed(2)}s`); // desynchronise sparks (view only)
  return el;
}

function label(t: Tile, x: number, y: number): string {
  const kind = t.type === 'dead-end' ? 'dead end' : t.type;
  return `${kind}${t.locked ? ', bolted' : ''}${t.broken ? ', damaged' : ''}, row ${y + 1} column ${x + 1}`;
}

/** Apply logical state to a tile's classes. Skips work when nothing relevant changed. */
export function paintTile(el: HTMLButtonElement, t: Tile, i: number, p: PowerState): void {
  const sig = `${t.rotation}|${p.powered[i]}|${p.live[i]}|${p.linked[i]}|${p.depth[i]}`;
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.classList.toggle('powered', p.powered[i] === 1);
  el.style.setProperty('--d', String(p.powered[i] ? p.depth[i] : 0));
  el.querySelectorAll<SVGGElement>('.art g.p').forEach((g) => {
    const eff = rotateMask(Number(g.dataset.b), t.rotation);
    const bad = g.classList.contains('bad');
    g.classList.toggle('on', !bad && (p.live[i] & eff) !== 0);
    g.classList.toggle('link', !bad && (p.live[i] & eff) === 0 && (p.linked[i] & eff) !== 0);
  });
  if (t.type === 'destination') el.classList.toggle('lit', p.powered[i] === 1);
  if (t.type === 'source') el.classList.add('lit');
}

/** Turn the visual by one more quarter (cw) or back (ccw), independent of the logical 0-3 value. */
export function spin(el: HTMLElement, clockwise: boolean): void {
  const cur = Number(el.style.getPropertyValue('--turn')) || 0;
  el.style.setProperty('--turn', String(cur + (clockwise ? 1 : -1)));
}
