import { describe, expect, it } from "vitest";
import { createEngine } from "@/lib/intro/audio/engine";
import { createRateLimiter, createVoiceLimiter } from "@/lib/intro/audio/limiter";
import { panelOnAt } from "@/lib/intro/charge";
import { absorbCues, bedAt, capRate, CUES, cursorAt, delayFor, dueCues, isJump, offsetMs, panFor, pentatonic, DUB_AFTER_S, SILENCE_FROM_S, TITLE_LETTERS } from "@/lib/intro/audio/schedule";
import { PRELUDE_CUES, preludeBedAt } from "@/lib/intro/audio/preludeSchedule";
import { resolveSound } from "@/lib/intro/audio/store";
import { PRE, spinSpeed } from "@/lib/intro/prelude";
import { PULSE_S } from "@/lib/intro/pulse";
import { FX, LABELS, SND, TTL } from "@/lib/intro/tuning";

describe("pentatonic scale", () => {
  it("climbs through five notes per octave", () => {
    expect(pentatonic(0)).toBeCloseTo(523.25, 1);
    expect(pentatonic(5)).toBeCloseTo(1046.5, 1);
    expect(pentatonic(2) / pentatonic(0)).toBeCloseTo(2 ** (4 / 12), 5);
    for (let i = 1; i < 8; i++) expect(pentatonic(i)).toBeGreaterThan(pentatonic(i - 1));
  });
});

describe("rate and voice caps", () => {
  it("never leaves more than N events in any second, keeping the best-ranked", () => {
    const items = Array.from({ length: 43 }, (_, i) => ({ t: 1 + i * 0.03, rank: i % 4 === 0 ? 0 : 1 }));
    const kept = capRate(items, 20);
    for (const a of kept) expect(kept.filter((b) => b.t >= a.t && b.t < a.t + 1).length).toBeLessThanOrEqual(20);
    expect(kept.filter((k) => k.rank === 0).length).toBe(items.filter((k) => k.rank === 0).length);
  });
  it("limiters refuse past the cap and release as time passes", () => {
    const rate = createRateLimiter(3);
    expect([0, 0.1, 0.2, 0.3].map((t) => rate.allow(t))).toEqual([true, true, true, false]);
    expect(rate.allow(1.05)).toBe(true);
    const voices = createVoiceLimiter(12, 4);
    expect(Array.from({ length: 10 }, () => voices.acquire(0, 1)).filter(Boolean).length).toBe(8);
    expect(voices.active(0)).toBe(12);
    expect(voices.acquire(1.01, 1)).toBe(true);
  });
  it("the engine's cap is 12 voices including the layers", () => {
    const voices = createVoiceLimiter(SND.voiceCap, SND.layerVoices);
    let granted = 0;
    for (let i = 0; i < 100; i++) if (voices.acquire(0, 0.5)) granted++;
    expect(granted + SND.layerVoices).toBe(SND.voiceCap);
  });
});

describe("cue schedule", () => {
  it("is sorted, inside the timeline, with finite values", () => {
    for (let i = 1; i < CUES.length; i++) expect(CUES[i].t).toBeGreaterThanOrEqual(CUES[i - 1].t);
    for (const c of CUES) {
      expect(c.t).toBeGreaterThanOrEqual(0);
      expect(c.t).toBeLessThan(6.4);
      expect(Number.isFinite(c.gain) && Number.isFinite(c.arg)).toBe(true);
    }
  });
  it("has the rising thumps, eight LED blips, one boom at the pulse and one weld per letter", () => {
    const thumps = CUES.filter((c) => c.name === "thump");
    expect(thumps.length).toBe(3);
    expect(thumps[0].gain).toBeLessThan(thumps[2].gain);
    const leds = CUES.filter((c) => c.name === "led");
    expect(leds.length).toBe(8);
    for (let i = 1; i < 8; i++) expect(leds[i].arg).toBeGreaterThan(leds[i - 1].arg);
    expect(CUES.filter((c) => c.name === "boom").map((c) => c.t)).toEqual([LABELS.pulse]);
    expect(PULSE_S).toBe(LABELS.pulse);
    const welds = CUES.filter((c) => c.name === "weld");
    expect(welds.length).toBe(TITLE_LETTERS);
    expect(welds[13].arg).toBeGreaterThan(welds[0].arg);
    expect(CUES.find((c) => c.name === "chime")?.t).toBe(TTL.revealAtS);
  });
  it("keeps 130 ms of silence before the pulse", () => {
    expect(PULSE_S - SILENCE_FROM_S).toBeCloseTo(0.13, 5);
    expect(CUES.filter((c) => c.t > SILENCE_FROM_S && c.t < PULSE_S)).toEqual([]);
    const b = bedAt(SILENCE_FROM_S + 0.05);
    expect(b.drone + b.hum + b.riser + b.whoosh).toBe(0);
  });
  it("the clacks of snapping parts are capped per family and in total, and use no whistle or sine ticks", () => {
    const clacks = CUES.filter((c) => c.name === "clack" || c.name === "dthud" || c.name === "dtick" || c.name === "dting");
    expect(clacks.length).toBeGreaterThan(10);
    for (const a of clacks) expect(clacks.filter((b) => b.t >= a.t && b.t < a.t + 1).length).toBeLessThanOrEqual(SND.clackPerSecond);
    expect(CUES.some((c) => (c.name as string) === "whistle" || (c.name as string) === "tick")).toBe(false);
  });
  it("a seek lands on the next cue and replays nothing; due cues are taken once", () => {
    const at = cursorAt(CUES, 3.2);
    expect(CUES[at].t).toBeGreaterThanOrEqual(3.2);
    expect(at === 0 || CUES[at - 1].t < 3.2).toBe(true);
    let cursor = 0;
    let fired = 0;
    for (let t = 0; t <= 6.4; t += 1 / 60) {
      const { from, to } = dueCues(CUES, cursor, t, 0.02);
      fired += to - from;
      cursor = to;
    }
    expect(fired).toBe(CUES.length);
  });
  it("treats backward or large steps as jumps", () => {
    expect(isJump(2, 1.9)).toBe(true);
    expect(isJump(2, 2.5)).toBe(true);
    expect(isJump(2, 2.016)).toBe(false);
  });
  it("starts a cue on the audio clock within 30 ms of the timeline, at any speed", () => {
    for (const speed of [1, 0.5, 2.56]) {
      const origin = 10;
      for (let t = 0; t < 6; t += 0.37) {
        const cueT = t + 0.017;
        const start = origin + t / speed + delayFor(cueT, t, speed);
        expect(Math.abs(offsetMs(start, origin, cueT, speed))).toBeLessThan(SND.maxOffsetMs);
      }
    }
  });
});

describe("debris clacks", () => {
  const shards = absorbCues();
  it("one clack per kept shard, inside the pull, deterministic, with pan from the entry angle", () => {
    expect(shards.length).toBeGreaterThan(10);
    expect(shards.length).toBeLessThanOrEqual(FX.debrisFull);
    for (const c of shards) {
      expect(c.t).toBeGreaterThan(1);
      expect(c.t).toBeLessThanOrEqual(2.3);
      expect(Math.abs(c.pan ?? 0)).toBeLessThanOrEqual(0.7);
    }
    expect(absorbCues()).toEqual(shards);
    expect(shards.some((c) => (c.pan ?? 0) < -0.1) && shards.some((c) => (c.pan ?? 0) > 0.1)).toBe(true);
  });
  it("bigger shards are deeper and louder; every pitch stays inside the tuned range", () => {
    const sorted = [...shards].sort((a, b) => a.arg - b.arg);
    const low = sorted.slice(0, 5);
    const high = sorted.slice(-5);
    expect(low.reduce((a, c) => a + c.gain, 0)).toBeGreaterThan(high.reduce((a, c) => a + c.gain, 0));
    for (const c of shards) {
      expect(c.arg).toBeGreaterThanOrEqual(SND.clackLowHz * 0.6 - 1e-9);
      expect(c.arg).toBeLessThan(SND.clackHighHz * 1.25);
    }
  });
  it("is capped per second and rolls denser toward the end", () => {
    for (const a of shards) expect(shards.filter((b) => b.t >= a.t && b.t < a.t + 1).length).toBeLessThanOrEqual(SND.clackShardsPerSecond);
    // The final hero slab lands after a deliberate gap; density is judged before it.
    const run = shards.slice(0, -1);
    const from = run[0].t;
    const to = run[run.length - 1].t;
    const third = (to - from) / 3;
    const early = run.filter((c) => c.t < from + third).length;
    const late = run.filter((c) => c.t >= to - third).length;
    expect(late).toBeGreaterThanOrEqual(early);
  });
  it("the final hero slab is kept, later than the run, and heavier", () => {
    const last = shards[shards.length - 1];
    const before = shards[shards.length - 2];
    expect(last.t - before.t).toBeGreaterThan(0.15);
    expect(last.gain).toBeGreaterThan(before.gain);
    expect(last.arg).toBeLessThan(before.arg);
  });
  it("ducks the other layers by 2 dB while they roll", () => {
    const mid = shards[Math.floor(shards.length / 2)].t;
    expect(bedAt(mid).duck).toBeLessThanOrEqual(10 ** (-SND.clackDuckDb / 20) + 1e-9);
  });
  it("an empty debris count gives no cues", () => {
    expect(absorbCues(0)).toEqual([]);
  });
});

describe("charge sounds", () => {
  const clicks = CUES.filter((c) => c.name === "click");
  const beats = CUES.filter((c) => c.name === "beat");
  it("one click per rim panel at its light-up time, rising in pitch", () => {
    expect(clicks.length).toBe(8);
    clicks.forEach((c, i) => expect(c.t).toBeCloseTo(panelOnAt(i), 6));
    for (let i = 1; i < 8; i++) expect(clicks[i].arg).toBeGreaterThan(clicks[i - 1].arg);
  });
  it("a lub-dub per heartbeat, faster, higher and louder over time, none inside the silence", () => {
    expect(beats.length).toBeGreaterThanOrEqual(6);
    expect(beats.length % 2).toBe(0);
    const lubs = beats.filter((_, i) => i % 2 === 0);
    for (let i = 1; i < lubs.length; i++) {
      if (i > 1) expect(lubs[i].t - lubs[i - 1].t).toBeLessThan(lubs[i - 1].t - lubs[i - 2].t);
      expect(lubs[i].arg).toBeGreaterThan(lubs[i - 1].arg);
      expect(lubs[i].gain).toBeGreaterThan(lubs[i - 1].gain);
    }
    for (const b of beats) expect(b.t).toBeLessThan(SILENCE_FROM_S);
    expect(beats[1].t - beats[0].t).toBeCloseTo(DUB_AFTER_S, 6);
  });
  it("never leaves more than 12 cues starting in a tenth of a second", () => {
    for (const a of CUES) expect(CUES.filter((b) => b.t >= a.t && b.t < a.t + 0.1).length).toBeLessThanOrEqual(12);
  });
});

describe("prelude", () => {
  it("blasts once at the label, with the scatter right after", () => {
    expect(PRELUDE_CUES.map((c) => c.name)).toEqual(["blast", "scatter"]);
    expect(PRELUDE_CUES[0].t).toBe(PRE.blastAt);
    expect(PRELUDE_CUES[1].t).toBeGreaterThan(PRE.blastAt);
  });
  it("the whine follows the spin, never exceeds its cap, and the sub rises from the point", () => {
    let last = 0;
    for (let u = 0.5; u <= PRE.blastAt; u += 0.1) {
      const b = preludeBedAt(u);
      expect(b.whine).toBeGreaterThanOrEqual(last);
      last = b.whine;
      expect(b.whine * SND.vWhine).toBeLessThanOrEqual(SND.vWhine + 1e-9);
      expect(b.whineHz).toBeLessThanOrEqual(SND.whineHighHz + 1e-6);
    }
    expect(preludeBedAt(PRE.blastAt).whineHz).toBeCloseTo(SND.whineHighHz, 0);
    expect(spinSpeed(PRE.blastAt)).toBeGreaterThan(spinSpeed(0.9));
    expect(preludeBedAt(0.4).subHz).toBeGreaterThan(preludeBedAt(0.05).subHz);
    expect(preludeBedAt(0).sub).toBe(0);
    expect(preludeBedAt(0.4).sub).toBeGreaterThan(0);
  });
  it("rises into the blast, then ducks the others by 6 dB and lets the whine fall", () => {
    expect(preludeBedAt(1.4).riser).toBeGreaterThan(preludeBedAt(1.1).riser);
    expect(preludeBedAt(PRE.blastAt + 0.01).riser).toBe(0);
    expect(preludeBedAt(1.2).duck).toBe(1);
    expect(preludeBedAt(PRE.blastAt + 0.3).duck).toBeCloseTo(10 ** (-6 / 20), 3);
    expect(preludeBedAt(1.95).whine).toBeLessThan(preludeBedAt(PRE.blastAt).whine);
  });
});

describe("continuous layers", () => {
  it("run the drone from 0 and let it go by 5.4 s", () => {
    expect(bedAt(0.5).drone).toBe(1);
    expect(bedAt(5.4).drone).toBe(0);
    expect(bedAt(5.0).drone).toBeGreaterThan(0);
  });
  it("hum rises with charge; riser glides 120 to 900 Hz between 2.3 and 3.07 s", () => {
    expect(bedAt(2.2).hum).toBeGreaterThan(bedAt(1.2).hum);
    expect(bedAt(2.29).riser).toBe(0);
    expect(bedAt(3.071).riser).toBe(0);
    expect(bedAt(2.31).riserHz).toBeCloseTo(SND.riserLowHz, -1);
    expect(bedAt(3.06).riserHz).toBeGreaterThan(800);
    expect(bedAt(2.8).riser).toBeGreaterThan(0);
  });
  it("ducks the drone by 6 dB while the UI sounds", () => {
    expect(bedAt(1).duck).toBe(1);
    expect(bedAt(4.5).duck).toBeCloseTo(10 ** (-6 / 20), 3);
  });
  it("closes the master low-pass to about 200 Hz before the pulse and opens it at the pulse", () => {
    expect(bedAt(2.5).lowpassHz).toBeGreaterThan(17000);
    expect(bedAt(SILENCE_FROM_S).lowpassHz).toBeCloseTo(SND.closeHz, 0);
    expect(bedAt(3.0).lowpassHz).toBeLessThan(bedAt(2.8).lowpassHz);
    expect(bedAt(PULSE_S).lowpassHz).toBeGreaterThan(17000);
    expect(SILENCE_FROM_S).toBeCloseTo(LABELS.pulse - SND.silenceS, 6);
  });
  it("pans from the wheel's x", () => {
    expect(panFor(640, 1280)).toBe(0);
    expect(panFor(200, 1280)).toBeLessThan(0);
    expect(panFor(5000, 1280)).toBe(1);
  });
});

describe("stored choice", () => {
  it("honours a saved on, except in reduced-motion or save-data modes unless set this visit", () => {
    expect(resolveSound("on", null, false)).toBe(true);
    expect(resolveSound("on", null, true)).toBe(false);
    expect(resolveSound("off", null, false)).toBe(false);
    expect(resolveSound("off", true, true)).toBe(true);
    expect(resolveSound("on", false, false)).toBe(false);
  });
});

// A bare-bones audio context that counts nodes, to prove everything made is let go.
function fakeContext() {
  let created = 0;
  let released = 0;
  const ended: Array<() => void> = [];
  const param = (value = 0) => ({ value, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (extra: object = {}) => {
    created++;
    let gone = false;
    const n: Record<string, unknown> = {
      connect: (to: unknown) => to,
      disconnect() {
        if (!gone) released++;
        gone = true;
      },
      start() {},
      stop() {
        ended.push(() => (n.onended as (() => void) | null)?.());
      },
      onended: null,
      ...extra,
    };
    return n;
  };
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: "running",
    destination: {},
    createGain: () => node({ gain: param(1) }),
    createOscillator: () => node({ frequency: param(), detune: param() }),
    createBufferSource: () => node(),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node(),
    createStereoPanner: () => node({ pan: param() }),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    suspend: async () => {},
    resume: async () => {},
    close: async () => {
      ctx.state = "closed";
    },
  };
  return { ctx, ended, counts: () => ({ created, released }) };
}

describe("engine bookkeeping", () => {
  it("releases every node it made over ten replays", async () => {
    const globals = globalThis as unknown as { document?: unknown };
    const saved = globals.document;
    globals.document = { addEventListener() {}, removeEventListener() {}, hidden: false };
    try {
      for (let round = 0; round < 10; round++) {
        const f = fakeContext();
        const engine = createEngine(f.ctx as unknown as AudioContext);
        for (const c of [...CUES, ...PRELUDE_CUES]) engine.cue(c.name, 0, c.gain, c.arg, 1, c.pan ?? 0);
        engine.bed(bedAt(1), 0);
        engine.prelude(preludeBedAt(1.2));
        engine.clear(60);
        f.ended.splice(0).forEach((fn) => fn());
        engine.dispose(0);
        await new Promise((r) => setTimeout(r, 60));
        const { created, released } = f.counts();
        expect(released).toBe(created);
        expect(f.ctx.state).toBe("closed");
      }
    } finally {
      globals.document = saved;
    }
  });
});
