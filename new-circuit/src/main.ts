import './styles/main.css';
import { Audio } from './systems/audio';
import { Game, Phase } from './game';
import { SaveStore } from './systems/save';
import { BoardView } from './ui/board';
import { DIRS, brokenPorts, openPorts, neighbour, opposite } from './engine/circuit';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const audio = new Audio();
let shutdownTimer = 0;
const CRT_MS = 1150;
const save = new SaveStore();
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const game = new Game(save, {}, { seed: seedParam && /^\d+$/.test(seedParam) ? Number(seedParam) >>> 0 : undefined });
const boardView = new BoardView($('board'), game);

const el = {
  menu: $('menu'), game: $('game'), score: $('hud-score'), best: $('hud-best'), diff: $('hud-diff'),
  time: $('hud-time'), bar: $('hud-bar'), timerCell: $('timer-cell'), term: $('hud-term'),
  live: $('live'), toast: $('toast'), frameId: $('frame-id'),
  shutdown: $('shutdown'), sdScore: $('sd-score'),
};
const dlg = {
  how: $<HTMLDialogElement>('dlg-how'),
};

const open = (d: HTMLDialogElement) => { if (!d.open) d.showModal(); };
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const pad = (n: number) => String(n).padStart(6, '0');
const ADVANCE_MS = 1700;
let advance = 0;

function refreshMenu(): void {
  $('stat-best').textContent = pad(save.data.bestScore);
  $('stat-level').textContent = String(Math.max(0, save.data.highestLevel - 1)).padStart(3, '0');
}

function refreshHud(): void {
  const r = game.round;
  el.score.textContent = pad(game.score);
  el.best.textContent = pad(Math.max(save.data.bestScore, game.score));
  // Difficulty and terminal progress are tracked but not shown as readouts (screen readers still get them).
  el.diff.textContent = `${r.band} ${r.rating.toFixed(1)}`;
  const { poweredDestinations: p, totalDestinations: t } = game.power;
  el.term.textContent = `${p} / ${t} powered`;
}

function setTimerClasses(s: number): void {
  const warn = s <= 15 && s > 5;
  const crit = s <= 5;
  el.timerCell.classList.toggle('warn', warn);
  el.timerCell.classList.toggle('crit', crit);
  document.body.classList.toggle('caution', warn && game.phase === 'playing');
  document.body.classList.toggle('alarm', crit && game.phase === 'playing');
}

/** Damage that stops a connection which would otherwise work (a tile faces a live port across a crack). */
function damageBlocks(i: number): number[] {
  const b = game.board;
  const out: number[] = [];
  for (const d of DIRS) {
    const j = neighbour(b, i, d);
    if (j < 0) continue;
    const a = b.tiles[i];
    const c = b.tiles[j];
    const iBroken = (brokenPorts(a) & d) !== 0 && (openPorts(c) & opposite(d)) !== 0;
    const jBroken = (brokenPorts(c) & opposite(d)) !== 0 && (openPorts(a) & d) !== 0;
    if (iBroken || jBroken) out.push(j);
  }
  return out;
}

function clearAdvance(): void {
  clearTimeout(advance);
  boardView.restored(false);
  el.toast.classList.remove('show');
}

game.setEvents({
  onRound: () => {
    clearAdvance();
    boardView.render();
    refreshHud();
    el.frameId.textContent = `UNIT B3-${(game.board.seed % 900) + 100}`;
    el.time.textContent = fmtTime(game.round.seconds);
    el.bar.style.transform = 'scaleX(1)';
    setTimerClasses(game.round.seconds);
    boardView.focusFirst();
  },
  onChange: (g, tile, newly) => {
    boardView.update(tile, boardView.direction, newly);
    refreshHud();
    audio.play('rotate');
    if (damageBlocks(tile).length) { boardView.shake(tile); audio.play('error'); }
    if (newly.length) audio.play('terminal');
    else if (g.power.powered.some((v, k) => v && k !== g.board.source)) audio.play('power');
    el.live.textContent = `${g.power.poweredDestinations} of ${g.power.totalDestinations} terminals powered`;
  },
  onLocked: (i) => { boardView.shake(i); audio.play('error'); },
  onHint: (i) => { boardView.showHint(i); refreshHud(); },
  onTick: (s) => {
    el.time.textContent = fmtTime(s);
    el.bar.style.transform = `scaleX(${Math.max(0, s / game.round.seconds)})`;
    setTimerClasses(s);
    if (game.warning(s) || (s <= 5 && s > 0 && game.phase === 'playing')) audio.play('warn');
  },
  onPhase: (phase: Phase) => {
    const inGame = phase !== 'menu';
    el.menu.hidden = inGame;
    el.game.hidden = !inGame;
    window.clearTimeout(shutdownTimer);
    document.body.classList.toggle('dead', phase === 'lost');
    if (phase === 'lost') {
      // CRT power-off: the live screen collapses to a line, then a dot, then the black shutdown screen takes over.
      shutdownTimer = window.setTimeout(() => { if (game.phase === 'lost') el.shutdown.hidden = false; }, CRT_MS);
    } else el.shutdown.hidden = true;
    el.game.classList.toggle('over', phase === 'won' || phase === 'lost');
    if (phase !== 'playing') { document.body.classList.remove('caution', 'alarm'); }
    if (phase === 'menu') { clearAdvance(); refreshMenu(); }
    if (phase === 'playing') boardView.focusFirst();
  },
  onWin: (s, g) => {
    audio.play('win');
    refreshHud();
    boardView.restored(true);
    el.toast.innerHTML = `<b>Sector restored</b><span>+${s.total.toLocaleString()}</span><small>time ${s.timeBonus} \u00b7 efficiency ${Math.round(s.efficiency * 100)}%${s.hintPenalty ? ` \u00b7 hints \u2212${s.hintPenalty}` : ''}</small>`;
    el.toast.classList.add('show');
    advance = window.setTimeout(() => { if (game.phase === 'won') g.continueRun(); }, ADVANCE_MS);
  },
  onLose: (g) => {
    audio.play('lose');
    el.sdScore.textContent = pad(g.score);
    rebootAt = performance.now() + CRT_MS + 1200;
  },
});

/** Browsers only allow audio after a gesture. */
document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
document.addEventListener('keydown', () => audio.unlock(), { capture: true });

const on = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
on('play', () => game.startRun());
on('open-how', () => open(dlg.how));
/** Shutdown screen: after a short lockout (so a stray tap cannot skip it) any tap or key returns to the title screen. */
let rebootAt = 0;
const reboot = () => { if (game.phase === 'lost' && performance.now() >= rebootAt) game.toMenu(); };
el.shutdown.addEventListener('pointerdown', reboot);
document.addEventListener('keydown', reboot);
document.querySelectorAll<HTMLButtonElement>('dialog .close').forEach((b) =>
  b.addEventListener('click', () => (b.closest('dialog') as HTMLDialogElement).close()));

// Esc on the pause dialog resumes; the result dialogs cannot be dismissed without choosing.

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (game.phase === 'playing' && (e.key === 'h' || e.key === 'H')) game.hint();
});

// A backgrounded tab throttles timeouts; re-check the clock the moment we are visible again.
document.addEventListener('visibilitychange', () => { if (!document.hidden) game.timer.check(); });

refreshMenu();
if (params.has('debug')) (window as unknown as { __game: Game }).__game = game;

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol !== 'file:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
}
