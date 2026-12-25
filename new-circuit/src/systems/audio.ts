/** Synthesized sound effects (WebAudio). No files, no network. Unlocked by the first user gesture. */
export type Sfx = 'rotate' | 'error' | 'terminal' | 'power' | 'warn' | 'win' | 'lose';

interface Tone { f: number; to?: number; d: number; t?: OscillatorType; v?: number; at?: number }

const RECIPES: Record<Sfx, Tone[]> = {
  rotate: [{ f: 150, to: 90, d: 0.07, t: 'square', v: 0.07 }, { f: 1800, d: 0.015, t: 'square', v: 0.05, at: 0.05 }],
  error: [{ f: 110, to: 70, d: 0.18, t: 'sawtooth', v: 0.09 }],
  terminal: [{ f: 520, d: 0.1, t: 'triangle', v: 0.1 }, { f: 780, d: 0.16, t: 'triangle', v: 0.1, at: 0.09 }],
  power: [{ f: 90, to: 140, d: 0.16, t: 'sawtooth', v: 0.04 }],
  warn: [{ f: 880, d: 0.08, t: 'square', v: 0.05 }],
  win: [{ f: 392, d: 0.14, t: 'triangle', v: 0.1 }, { f: 523, d: 0.14, t: 'triangle', v: 0.1, at: 0.12 }, { f: 784, d: 0.3, t: 'triangle', v: 0.1, at: 0.24 }],
  lose: [{ f: 220, to: 55, d: 0.7, t: 'sawtooth', v: 0.11 }],
};

/** Recorded effects (public/sfx). Anything not listed here, or not loaded yet, falls back to the synth above. */
const SAMPLES: Partial<Record<Sfx, { files: string[]; gain: number; maxSeconds?: number }>> = {
  rotate: { files: ['rotate-1.mp3'], gain: 0.45 },
  error: { files: ['error.mp3'], gain: 0.8 },
  terminal: { files: ['terminal.mp3'], gain: 0.9 },
  lose: { files: ['crt-off.mp3'], gain: 1 },
};

export class Audio {
  private ctx: AudioContext | null = null;
  private master = 0.7;
  private buffers = new Map<string, AudioBuffer>();
  private turns: Record<string, number> = {};

  private load(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const base = import.meta.env.BASE_URL;
    for (const spec of Object.values(SAMPLES)) {
      for (const f of spec.files) {
        if (this.buffers.has(f)) continue;
        this.buffers.set(f, null as unknown as AudioBuffer); // mark as requested
        fetch(`${base}sfx/${f}`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
          .then((b) => ctx.decodeAudioData(b))
          .then((buf) => this.buffers.set(f, buf))
          .catch(() => this.buffers.delete(f)); // keep the synth fallback
      }
    }
  }

  private playSample(name: Sfx): boolean {
    const ctx = this.ctx;
    const spec = SAMPLES[name];
    if (!ctx || !spec) return false;
    const n = this.turns[name] ?? 0;
    this.turns[name] = n + 1;
    const file = spec.files[n % spec.files.length];
    const buf = this.buffers.get(file);
    if (!buf) return false;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    src.buffer = buf;
    gain.gain.setValueAtTime(spec.gain * this.master / 0.7, now);
    if (spec.maxSeconds && buf.duration > spec.maxSeconds) {
      gain.gain.setValueAtTime(spec.gain * this.master / 0.7, now + spec.maxSeconds - 0.12);
      gain.gain.linearRampToValueAtTime(0, now + spec.maxSeconds);
    }
    src.connect(gain).connect(ctx.destination);
    src.start(now, 0, spec.maxSeconds);
    return true;
  }

  unlock(): void {
    try {
      if (!this.ctx) {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.load();
    } catch { /* audio is optional */ }
  }

  play(name: Sfx): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.playSample(name)) return;
    const now = ctx.currentTime;
    for (const tone of RECIPES[name]) {
      const start = now + (tone.at ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.t ?? 'sine';
      osc.frequency.setValueAtTime(tone.f, start);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.d);
      const peak = (tone.v ?? 0.08) * this.master;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + tone.d + 0.02);
    }
  }
}
