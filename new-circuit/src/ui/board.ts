import type { Game } from '../game';
import { createTileEl, paintTile, spin } from './tile';

/** Renders the board and forwards input. One set of delegated listeners for the board's lifetime. */
export class BoardView {
  private els: HTMLButtonElement[] = [];
  private focused = 0;
  private hintTimer = 0;

  constructor(private root: HTMLElement, private game: Game) {
    root.addEventListener('click', (e) => this.onPress(e, true));
    root.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.tile')) this.onPress(e, false);
    });
    root.addEventListener('keydown', (e) => this.onKey(e));
    root.addEventListener('focusin', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLButtonElement>('.tile');
      if (el) this.setFocus(Number(el.dataset.i), false);
    });
  }

  /** Rebuild for a new puzzle. */
  render(): void {
    const b = this.game.board;
    this.root.textContent = '';
    this.root.style.setProperty('--cols', String(b.width));
    this.root.style.setProperty('--rows', String(b.height));
    this.root.setAttribute('aria-rowcount', String(b.height));
    this.root.setAttribute('aria-colcount', String(b.width));
    this.els = b.tiles.map((t, i) => {
      const el = createTileEl(t, i, i % b.width, Math.floor(i / b.width));
      el.style.setProperty('--boot', `${((i % b.width) + Math.floor(i / b.width)) * 45}ms`);
      this.root.appendChild(el);
      return el;
    });
    this.root.classList.remove('boot');
    void this.root.offsetWidth;
    this.root.classList.add('boot');
    this.paintAll();
    this.focused = b.source;
    this.els[this.focused].tabIndex = 0;
  }

  paintAll(): void {
    const b = this.game.board;
    b.tiles.forEach((t, i) => paintTile(this.els[i], t, i, this.game.power));
  }

  /** Repaint after a logical change; `turned` is the rotated tile and the direction. */
  update(turned: number, clockwise: boolean, newlyPowered: number[]): void {
    const el = this.els[turned];
    if (el) spin(el, clockwise);
    this.paintAll();
    for (const d of newlyPowered) this.pulse(this.els[d], 'pop');
  }

  pulse(el: HTMLElement | undefined, cls: string): void {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // restart the CSS animation
    el.classList.add(cls);
  }

  /** Board-wide surge when the sector is restored. */
  restored(on: boolean): void {
    this.root.classList.toggle('restored', on);
  }

  shake(i: number): void {
    this.pulse(this.els[i], 'shake');
  }

  showHint(i: number): void {
    const el = this.els[i];
    if (!el) return;
    this.els.forEach((e) => e.classList.remove('hint'));
    el.classList.add('hint');
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => el.classList.remove('hint'), 3000);
  }

  focusFirst(): void {
    this.els[this.focused]?.focus({ preventScroll: true });
  }

  private lastDir = true;

  private onPress(e: Event, clockwise: boolean): void {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('.tile');
    if (!el) return;
    if (!clockwise) e.preventDefault();
    this.lastDir = clockwise;
    const i = Number(el.dataset.i);
    this.game.rotate(i, clockwise);
  }

  /** Direction of the most recent press, so the UI spins the right way. */
  get direction(): boolean {
    return this.lastDir;
  }

  private setFocus(i: number, move = true): void {
    if (!this.els[i]) return;
    this.els[this.focused].tabIndex = -1;
    this.focused = i;
    this.els[i].tabIndex = 0;
    if (move) this.els[i].focus({ preventScroll: true });
  }

  private onKey(e: KeyboardEvent): void {
    const b = this.game.board;
    const w = b.width;
    const x = this.focused % w;
    const y = Math.floor(this.focused / w);
    let next = -1;
    if (e.key === 'ArrowLeft' && x > 0) next = this.focused - 1;
    else if (e.key === 'ArrowRight' && x < w - 1) next = this.focused + 1;
    else if (e.key === 'ArrowUp' && y > 0) next = this.focused - w;
    else if (e.key === 'ArrowDown' && y < b.height - 1) next = this.focused + w;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      if (next >= 0) this.setFocus(next);
    } else if ((e.key === 'Enter' || e.key === ' ') && e.shiftKey) {
      e.preventDefault();
      this.lastDir = false;
      this.game.rotate(this.focused, false);
    }
  }
}
