/**
 * Round countdown based on a monotonic clock, never on per-frame decrements.
 * Remaining time = duration - elapsed, where elapsed is accumulated from timestamps, so a
 * backgrounded tab or a sleeping device cannot make it drift. A single timeout drives the UI tick.
 */
export interface TimerEvents {
  /** Whole seconds remaining changed (also fires once on start). */
  onTick?: (secondsLeft: number) => void;
  /** Fires exactly once when the countdown reaches zero. */
  onExpire?: () => void;
}

export type Clock = () => number;

export class RoundTimer {
  private durationMs = 0;
  private elapsedMs = 0;
  private startedAt: number | null = null;
  private handle: ReturnType<typeof setTimeout> | null = null;
  private expired = false;
  private lastSeconds = -1;

  constructor(private events: TimerEvents = {}, private clock: Clock = () => performance.now()) {}

  /** Arm a fresh countdown (not running yet). */
  reset(seconds: number): void {
    this.cancel();
    this.durationMs = seconds * 1000;
    this.elapsedMs = 0;
    this.startedAt = null;
    this.expired = false;
    this.lastSeconds = -1;
  }

  start(): void {
    if (this.startedAt !== null || this.expired) return;
    this.startedAt = this.clock();
    this.emit();
    this.schedule();
  }

  pause(): void {
    if (this.startedAt === null) return;
    this.elapsedMs += this.clock() - this.startedAt;
    this.startedAt = null;
    this.cancel();
  }

  resume(): void {
    this.start();
  }

  /** Stop for good (success, failure, leaving the round). */
  stop(): void {
    this.pause();
  }

  get running(): boolean {
    return this.startedAt !== null;
  }

  get hasExpired(): boolean {
    return this.expired;
  }

  remainingMs(): number {
    const used = this.elapsedMs + (this.startedAt === null ? 0 : this.clock() - this.startedAt);
    return Math.max(0, this.durationMs - used);
  }

  /** Remaining whole seconds, rounded up (0 only when expired). */
  remainingSeconds(): number {
    return Math.ceil(this.remainingMs() / 1000);
  }

  /** Re-evaluate against the clock. Called by the internal timeout, on tab-visible, and before input. */
  check(): void {
    if (this.startedAt === null || this.expired) return;
    if (this.remainingMs() <= 0) {
      this.pause();
      this.expired = true;
      this.emit();
      this.events.onExpire?.();
      return;
    }
    this.emit();
    this.schedule();
  }

  private emit(): void {
    const s = this.remainingSeconds();
    if (s !== this.lastSeconds) {
      this.lastSeconds = s;
      this.events.onTick?.(s);
    }
  }

  private schedule(): void {
    this.cancel();
    const ms = this.remainingMs();
    // Wake at the next whole-second boundary (plus a hair so ceil() has changed).
    const wait = Math.max(20, (ms % 1000) + 5);
    this.handle = setTimeout(() => this.check(), wait);
  }

  private cancel(): void {
    if (this.handle !== null) clearTimeout(this.handle);
    this.handle = null;
  }

  dispose(): void {
    this.cancel();
    this.startedAt = null;
  }
}
