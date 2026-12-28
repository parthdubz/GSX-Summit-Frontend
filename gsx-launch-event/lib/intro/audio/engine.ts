import { mulberry32 } from "../rng";
import { DSND, SND, TUNING } from "../tuning";
import { landingReverb } from "./debrisSound";
import { createRateLimiter, createVoiceLimiter } from "./limiter";
import type { PreludeBed } from "./preludeSchedule";
import type { Bed, CueName } from "./schedule";

// The whole sound graph. It is its own lazy chunk: nothing here loads unless sound is switched on. The context is made by the caller inside the user's gesture.
const SILENT = 0.0001;
const SEED = 0x5d0;

export interface Engine {
  cue(name: CueName, delayS: number, gain: number, arg: number, k: number, pan: number, m?: number, lp?: number): number;
  bed(bed: Bed, pan: number): void;
  prelude(bed: PreludeBed): void;
  clear(fadeMs: number): void;
  setMuted(muted: boolean): void;
  release(): void;
  dispose(fadeMs?: number): void;
  now(): number;
  running(): boolean;
}

interface Live {
  env: GainNode;
  stop: (at: number, fade: number) => void;
}

const noiseCache = new Map<number, Float32Array>();
const impulseCache = new Map<number, Float32Array>();
const crackleCache = new Map<number, Float32Array>();

// Generated once per sample rate and shared: a second of white noise, and a mono 1.2 s decaying impulse for the tail.
function noiseData(rate: number) {
  let data = noiseCache.get(rate);
  if (!data) {
    const rnd = mulberry32(SEED);
    data = new Float32Array(rate);
    for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
    noiseCache.set(rate, data);
  }
  return data;
}

function impulseData(rate: number) {
  let data = impulseCache.get(rate);
  if (!data) {
    const rnd = mulberry32(SEED ^ 0xa5a5);
    data = new Float32Array(Math.floor(rate * SND.reverbS));
    for (let i = 0; i < data.length; i++) data[i] = (rnd() * 2 - 1) * (1 - i / data.length) ** 3;
    impulseCache.set(rate, data);
  }
  return data;
}

// One second of sparse, seeded clicks (about 70 of them, each a few milliseconds of decaying noise) that loops as the spark crackle.
function crackleData(rate: number) {
  let data = crackleCache.get(rate);
  if (!data) {
    const rnd = mulberry32(SEED ^ 0x5a17);
    data = new Float32Array(rate);
    for (let n = 0; n < 70; n++) {
      const at = Math.floor(rnd() * (rate - 400));
      const amp = 0.25 + 0.75 * rnd() ** 2;
      const len = 40 + Math.floor(rnd() * 120);
      for (let i = 0; i < len; i++) data[at + i] += (rnd() * 2 - 1) * amp * (1 - i / len) ** 2;
    }
    crackleCache.set(rate, data);
  }
  return data;
}

export function createEngine(ctx: AudioContext): Engine {
  const nodes = new Set<AudioNode>();
  const sources = new Set<AudioScheduledSourceNode>();
  const live = new Set<Live>();
  let disposed = false;
  let muted = false;
  let tail: ReturnType<typeof setTimeout> | undefined;
  const voices = createVoiceLimiter(SND.voiceCap, SND.layerVoices);
  const clacks = createRateLimiter(SND.clackPerSecond);
  // Flybys, scrapes and collision tinks share one more cap, so the debris voices as a whole stay bounded.
  const extras = createRateLimiter(DSND.extraPerSecond);
  // The prop voices (701-760) have their own rate cap and never take the last voices of the cap (745, 748), so a landing or a hero piece always finds one.
  const props = createRateLimiter(DSND.propPerSecond);

  // While a one-shot is being built, every node made joins its list so all of them are released together.
  let scope: AudioNode[] | null = null;
  const own = <T extends AudioNode>(node: T) => {
    nodes.add(node);
    scope?.push(node);
    return node;
  };
  const gain = (value: number) => {
    const node = own(ctx.createGain());
    node.gain.value = value;
    return node;
  };
  const osc = (type: OscillatorType, hz: number) => {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = hz;
    sources.add(node);
    return node;
  };
  const filter = (type: BiquadFilterType, hz: number, q = 1) => {
    const node = own(ctx.createBiquadFilter());
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    return node;
  };

  const out = gain(1);
  const dip = gain(1);
  const bus = gain(SND.master);
  const limiter = own(ctx.createDynamicsCompressor());
  limiter.threshold.value = -10;
  limiter.knee.value = 12;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  // A master low-pass that stays wide open except in the run-up to the pulse, where it closes to muffle everything before the silence.
  const closer = filter("lowpass", 18000, 0.5);
  bus.connect(dip).connect(out).connect(closer).connect(limiter).connect(ctx.destination);

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  noiseBuffer.getChannelData(0).set(noiseData(ctx.sampleRate));
  const noise = (loop: boolean) => {
    const node = ctx.createBufferSource();
    node.buffer = noiseBuffer;
    node.loop = loop;
    sources.add(node);
    return node;
  };

  const send = gain(SND.reverbSend);
  const convolver = own(ctx.createConvolver());
  const impulse = ctx.createBuffer(1, Math.floor(ctx.sampleRate * SND.reverbS), ctx.sampleRate);
  impulse.getChannelData(0).set(impulseData(ctx.sampleRate));
  convolver.buffer = impulse;
  send.connect(convolver).connect(bus);

  // Four layers stay allocated for the whole intro and are steered every frame from the pure `bedAt`.
  const duck = gain(1);
  duck.connect(bus);
  const droneGain = gain(0);
  const droneLow = filter("lowpass", SND.droneCutoffHz, 0.7);
  [-1, 1].forEach((side) => {
    const saw = osc("sawtooth", SND.droneHz);
    saw.detune.value = side * SND.droneDetuneCents;
    saw.connect(droneLow);
    saw.start();
  });
  droneLow.connect(droneGain).connect(duck);

  const humGain = gain(0);
  [1, 2, 3, 4].forEach((n) => {
    const h = osc("sine", SND.humHz * n);
    const level = gain(1 / (n * n));
    h.connect(level).connect(humGain);
    h.start();
  });
  humGain.connect(duck);

  const riserGain = gain(0);
  const riserBand = filter("bandpass", 400, 2);
  const riserNoise = noise(true);
  const riserNoiseGain = gain(0.7);
  riserNoise.connect(riserBand).connect(riserNoiseGain).connect(riserGain);
  riserNoise.start();
  const riserSine = osc("sine", SND.riserLowHz);
  const riserSineGain = gain(0.5);
  riserSine.connect(riserSineGain).connect(riserGain);
  riserSine.start();
  riserGain.connect(bus);

  const whooshGain = gain(0);
  const whooshBand = filter("bandpass", 500, 3);
  const whooshNoise = noise(true);
  const whooshPan = own(ctx.createStereoPanner());
  whooshNoise.connect(whooshBand).connect(whooshGain).connect(whooshPan).connect(bus);
  whooshPan.connect(send);
  whooshNoise.start();

  // The opening's two layers: a sub tone for the point of light and the spin whine (a low-passed saw), both under the shared duck.
  const subGain = gain(0);
  const subOsc = osc("sine", SND.subFromHz);
  subOsc.connect(subGain).connect(duck);
  subOsc.start();
  const whineGain = gain(0);
  const whineLow = filter("lowpass", SND.whineCutHz, 0.8);
  const whineOsc = osc("sawtooth", SND.whineLowHz);
  whineOsc.connect(whineLow).connect(whineGain).connect(duck);
  whineOsc.start();

  // The debris layers: a looped bed of sparse clicks through a high-pass, and a band-passed noise rattle whose gain is modulated by a tremolo that speeds up. Both are steered every frame from the pure `bedAt` and go straight to the bus, so the duck under the other layers does not hide them.
  const crackleGain = gain(0);
  const crackleSrc = ctx.createBufferSource();
  const crackleBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  crackleBuffer.getChannelData(0).set(crackleData(ctx.sampleRate));
  crackleSrc.buffer = crackleBuffer;
  crackleSrc.loop = true;
  sources.add(crackleSrc);
  crackleSrc.connect(filter("highpass", DSND.crackleHz, 0.7)).connect(crackleGain).connect(bus);
  crackleSrc.start();
  const rattleGain = gain(0);
  const rattleBand = filter("bandpass", DSND.rattleLowHz, 2.5);
  const rattleTremolo = gain(0.5);
  const rattleNoise = noise(true);
  const rattleLfo = osc("sine", DSND.rattleRateLow);
  const rattleDepth = gain(0.5);
  rattleNoise.connect(rattleBand).connect(rattleTremolo).connect(rattleGain).connect(bus);
  rattleLfo.connect(rattleDepth).connect(rattleTremolo.gain);
  rattleNoise.start();
  rattleLfo.start();

  const follow = (param: AudioParam, value: number, tc = 0.03) => param.setTargetAtTime(value, ctx.currentTime, tc);

  function bed(b: Bed, pan: number) {
    follow(droneGain.gain, b.drone * SND.vDrone);
    follow(humGain.gain, b.hum * SND.vHum);
    // A hero piece snaps the other layers down fast, then they come back at the usual pace.
    const hero = b.heroDuck ?? 1;
    follow(duck.gain, b.duck * hero, hero < 1 ? 0.025 : 0.06);
    follow(crackleGain.gain, (b.crackle ?? 0) * DSND.vCrackle);
    follow(rattleGain.gain, (b.rattle ?? 0) * DSND.vRattle);
    follow(rattleBand.frequency, b.rattleHz ?? DSND.rattleLowHz);
    follow(rattleLfo.frequency, b.rattleRate ?? DSND.rattleRateLow);
    follow(closer.frequency, b.lowpassHz, 0.02);
    follow(riserGain.gain, b.riser * SND.vRiser);
    follow(riserSine.frequency, b.riserHz);
    follow(riserBand.frequency, b.riserCut);
    follow(whooshGain.gain, b.whoosh * SND.vWhoosh);
    follow(whooshBand.frequency, b.whooshHz);
    follow(whooshPan.pan, pan, 0.05);
  }

  function prelude(b: PreludeBed) {
    follow(subGain.gain, b.sub * SND.vSub);
    follow(subOsc.frequency, b.subHz);
    follow(whineGain.gain, b.whine * SND.vWhine);
    follow(whineOsc.frequency, b.whineHz);
    follow(duck.gain, b.duck, 0.04);
    follow(riserGain.gain, b.riser * SND.vRiser);
    follow(riserSine.frequency, b.riserHz);
    follow(riserBand.frequency, b.riserCut);
  }

  // One-shot voice: its own envelope gain, every node released when the last source ends.
  function shot(at: number, length: number, peak: number, attack: number, reverb: number, pan: number, build: (env: GainNode, end: (src: AudioScheduledSourceNode) => void) => void, soft = false) {
    if (soft && voices.active(at) + DSND.propHeadroom >= SND.voiceCap) return false;
    if (!voices.acquire(at, length + 0.05)) return false;
    const env = own(ctx.createGain());
    const made: AudioNode[] = [env];
    env.gain.setValueAtTime(SILENT, at);
    env.gain.exponentialRampToValueAtTime(Math.max(peak, SILENT * 2), at + attack);
    env.gain.exponentialRampToValueAtTime(SILENT, at + length);
    let tailNode: AudioNode = env;
    if (pan !== 0) {
      const panner = own(ctx.createStereoPanner());
      panner.pan.value = pan;
      env.connect(panner);
      tailNode = panner;
      made.push(panner);
    }
    tailNode.connect(bus);
    if (reverb > 0) {
      const wet = gain(reverb);
      tailNode.connect(wet).connect(send);
      made.push(wet);
    }
    const entry: Live = { env, stop: () => {} };
    const mine: AudioScheduledSourceNode[] = [];
    scope = made;
    const finish = () => {
      mine.forEach((s) => {
        s.onended = null;
        try {
          s.disconnect();
        } catch {
          // Already gone.
        }
        sources.delete(s);
      });
      made.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // Already gone.
        }
        nodes.delete(n);
      });
      live.delete(entry);
    };
    let open = 0;
    build(env, (src) => {
      mine.push(src);
      open++;
      src.onended = () => {
        if (--open === 0) finish();
      };
      src.start(at);
      src.stop(at + length + 0.02);
    });
    scope = null;
    entry.stop = (when, fade) => {
      env.gain.cancelScheduledValues(when);
      env.gain.setValueAtTime(Math.max(env.gain.value, SILENT), when);
      env.gain.linearRampToValueAtTime(SILENT, when + fade);
      mine.forEach((s) => s.stop(when + fade + 0.01));
    };
    live.add(entry);
    return true;
  }

  const tone = (type: OscillatorType, from: number, to: number, at: number, over: number) => (env: GainNode, end: (src: AudioScheduledSourceNode) => void) => {
    const o = osc(type, from);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + over);
    o.connect(env);
    end(o);
  };

  // A pulse train through the gain `g`: from `at`, a spike of `amp` at each offset that dies in `len` seconds.
  const pulses = (g: GainNode, at: number, offsets: readonly number[], amps: readonly number[], len: number) => {
    g.gain.setValueAtTime(SILENT, at);
    offsets.forEach((o, i) => {
      g.gain.setValueAtTime(amps[i], at + o);
      g.gain.exponentialRampToValueAtTime(SILENT, at + o + len);
    });
  };
  // 759: how the metals ring. Second partial ratio and decay factor by metal id (0 gunmetal, 1 brass, 2 copper, 3 violet anodised, 4 titanium, 5 ceramic, 6 blue, 7 gold, 8 red).
  const PARTIAL = [2.76, 2.0, 2.4, 2.9, 3.1, 1.8, 2.9, 2.1, 2.9];
  const DECAY = [1, 1.3, 0.8, 1, 1.5, 0.45, 1, 1.3, 1];
  // 733: a far layer sounds closed. Returns where the voice's sources should connect: the envelope itself, or a low-pass in front of it.
  const sink = (env: GainNode, lp: number): AudioNode => {
    if (lp <= 0) return env;
    const f = filter("lowpass", lp, 0.7);
    f.connect(env);
    return f;
  };
  // A ringing partial pair at `hz` into `dest`, each dying in `len` seconds.
  const ring = (dest: AudioNode, end: (src: AudioScheduledSourceNode) => void, at: number, hz: number, m: number, len: number, level = 1) => {
    [1, PARTIAL[m] ?? 2.76].forEach((r, i) => {
      const o = osc("sine", hz * r);
      const g = gain(level * (i === 0 ? 1 : 0.4));
      g.gain.setValueAtTime(level * (i === 0 ? 1 : 0.4), at);
      g.gain.exponentialRampToValueAtTime(SILENT, at + len * (i === 0 ? 1 : 0.5));
      o.connect(g).connect(dest);
      end(o);
    });
  };

  function cue(name: CueName, delayS: number, level: number, arg: number, k: number, pan: number, m = 0, lp = 0) {
    if (disposed) return -1;
    const at = ctx.currentTime + Math.max(0, delayS);
    let ok = false;
    switch (name) {
      case "thump":
        ok = shot(at, SND.thumpS * k, SND.vThump * level, 0.008, 0.12, 0, (env, end) => {
          const low = osc("sine", SND.thumpHz * 1.12);
          low.frequency.setValueAtTime(SND.thumpHz * 1.12, at);
          low.frequency.exponentialRampToValueAtTime(SND.thumpHz, at + 0.06 * k);
          low.connect(env);
          end(low);
          // A phone speaker cannot play 55 Hz; the octave above keeps the thump audible there.
          const up = osc("sine", SND.thumpHz * 2);
          const upGain = gain(0.35);
          up.connect(upGain).connect(env);
          end(up);
        });
        break;
      case "clack":
        if (!clacks.allow(at)) return -1;
        // A piece of metal snapping onto the wheel: a band-passed noise click (2 ms attack), a low body thump, and a small inharmonic ring.
        ok = shot(at, 0.2 * k, SND.vClack * level, 0.002, 0.12, pan, (env, end) => {
          const click = noise(false);
          const band = filter("bandpass", SND.clackNoiseHz * (0.8 + 0.4 * (arg / SND.clackHighHz)), 1.6);
          const clickEnv = gain(1);
          clickEnv.gain.setValueAtTime(1, at);
          clickEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.035 * k);
          click.connect(band).connect(clickEnv).connect(env);
          end(click);
          const body = osc("sine", arg * 1.25);
          body.frequency.setValueAtTime(arg * 1.25, at);
          body.frequency.exponentialRampToValueAtTime(arg, at + 0.05 * k);
          const bodyEnv = gain(0.9);
          bodyEnv.gain.setValueAtTime(0.9, at);
          bodyEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.12 * k);
          body.connect(bodyEnv).connect(env);
          end(body);
          const ring = osc("sine", arg * SND.clackRingMul);
          const ringEnv = gain(0.1);
          ringEnv.gain.setValueAtTime(0.1, at);
          ringEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.18 * k);
          ring.connect(ringEnv).connect(env);
          end(ring);
        });
        break;
      case "dthud":
        // A big piece landing: a low body that drops in pitch, a dull noise thump, a sub octave, and the most reverb.
        if (!clacks.allow(at)) return -1;
        ok = shot(at, 0.5 * k, SND.vClack * level, 0.003, landingReverb(level), pan, (env, end) => {
          const body = osc("sine", arg * 1.3);
          body.frequency.setValueAtTime(arg * 1.3, at);
          body.frequency.exponentialRampToValueAtTime(arg * 0.7, at + 0.22 * k);
          const bodyEnv = gain(1);
          bodyEnv.gain.setValueAtTime(1, at);
          bodyEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.42 * k);
          body.connect(bodyEnv).connect(env);
          end(body);
          const sub = osc("sine", arg * 0.5);
          const subEnv = gain(0.7);
          subEnv.gain.setValueAtTime(0.7, at);
          subEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.3 * k);
          sub.connect(subEnv).connect(env);
          end(sub);
          const thump = noise(false);
          const dull = filter("lowpass", 420, 0.8);
          const thumpEnv = gain(0.9);
          thumpEnv.gain.setValueAtTime(0.9, at);
          thumpEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.05 * k);
          thump.connect(dull).connect(thumpEnv).connect(env);
          end(thump);
        });
        break;
      case "dtick":
        // A small piece: a short bright noise tick and a small body, almost no reverb.
        if (!clacks.allow(at)) return -1;
        ok = shot(at, 0.12 * k, SND.vClack * level, 0.001, 0.08, pan, (env, end) => {
          const tick = noise(false);
          const band = filter("bandpass", SND.clackNoiseHz * (0.9 + 0.5 * (arg / SND.clackHighHz)), 2);
          const tickEnv = gain(1);
          tickEnv.gain.setValueAtTime(1, at);
          tickEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.03 * k);
          tick.connect(band).connect(tickEnv).connect(env);
          end(tick);
          const body = osc("sine", arg * 1.1);
          const bodyEnv = gain(0.6);
          bodyEnv.gain.setValueAtTime(0.6, at);
          bodyEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.07 * k);
          body.connect(bodyEnv).connect(env);
          end(body);
        });
        break;
      case "dting":
        // The tiniest chips: two inharmonic high partials that die in a few hundredths of a second.
        if (!clacks.allow(at)) return -1;
        ok = shot(at, 0.16 * k, SND.vClack * level, 0.001, 0.2, pan, (env, end) => {
          [1, 2.76].forEach((m, i) => {
            const o = osc("sine", arg * m);
            const g = gain(i === 0 ? 1 : 0.4);
            g.gain.setValueAtTime(i === 0 ? 1 : 0.4, at);
            g.gain.exponentialRampToValueAtTime(SILENT, at + (i === 0 ? 0.14 : 0.07) * k);
            o.connect(g).connect(env);
            end(o);
          });
        });
        break;
      case "dwoosh":
      case "dwooshs": {
        // A flyby: band-passed noise whose pitch climbs as the piece comes in and drops once it has passed, loudest just after the closest point, with the pan sliding toward the middle.
        if (!extras.allow(at)) return -1;
        const length = (name === "dwoosh" ? DSND.whooshS : 0.16) * k;
        const peakAt = at + length * 0.68;
        ok = shot(at, length, DSND.vFlyby * level, length * 0.68, 0.25, 0, (env, end) => {
          const src = noise(false);
          const band = filter("bandpass", arg * 0.55, 3.2);
          band.frequency.setValueAtTime(arg * 0.55, at);
          band.frequency.exponentialRampToValueAtTime(arg * 1.15, peakAt);
          band.frequency.exponentialRampToValueAtTime(arg * 0.45, at + length);
          const panner = own(ctx.createStereoPanner());
          panner.pan.setValueAtTime(pan, at);
          panner.pan.linearRampToValueAtTime(pan * 0.2, at + length);
          src.connect(band).connect(panner).connect(env);
          end(src);
        });
        break;
      }
      case "dscrape":
        // Metal sliding into place: noise through a narrow band, chopped by a rough 40 Hz tremolo so it grates instead of hissing.
        if (!extras.allow(at)) return -1;
        ok = shot(at, DSND.scrapeS * k, DSND.vScrape * level, 0.05 * k, 0.3, pan, (env, end) => {
          const src = noise(false);
          const band = filter("bandpass", arg * 0.7, 7);
          band.frequency.setValueAtTime(arg * 0.7, at);
          band.frequency.exponentialRampToValueAtTime(arg * 1.3, at + DSND.scrapeS * k);
          const chop = gain(0.5);
          const lfo = osc("square", 38);
          const depth = gain(0.5);
          lfo.connect(depth).connect(chop.gain);
          src.connect(band).connect(chop).connect(env);
          end(src);
          end(lfo);
        });
        break;
      case "dtink":
        // Two pieces touching: a very small, high, metallic tink.
        if (!extras.allow(at)) return -1;
        ok = shot(at, 0.1 * k, DSND.vTink * level, 0.001, 0.25, pan, (env, end) => {
          [1, 2.41].forEach((m, i) => {
            const o = osc("sine", arg * m);
            const g = gain(i === 0 ? 1 : 0.35);
            g.gain.setValueAtTime(i === 0 ? 1 : 0.35, at);
            g.gain.exponentialRampToValueAtTime(SILENT, at + (i === 0 ? 0.09 : 0.05) * k);
            o.connect(g).connect(env);
            end(o);
          });
        });
        break;
      case "pnut": {
        // 701: a nut tinks: a 1.5 ms tick and two inharmonic partials of the metal.
        if (!props.allow(at)) return -1;
        const len = 0.2 * k * (DECAY[m] ?? 1);
        ok = shot(at, len, SND.vClack * level, 0.001, 0.2, pan, (env, end) => {
          const dest = sink(env, lp);
          const tick = noise(false);
          const tickEnv = gain(0.5);
          tickEnv.gain.setValueAtTime(0.5, at);
          tickEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.012);
          tick.connect(filter("highpass", 3000)).connect(tickEnv).connect(dest);
          end(tick);
          ring(dest, end, at, arg, m, len * 0.8);
        }, true);
        break;
      }
      case "pbolt": {
        // 702: a bolt clatters: three short noise knocks, each a little lower and softer, over a dull body.
        if (!props.allow(at)) return -1;
        const len = 0.24 * k;
        ok = shot(at, len, SND.vClack * level, 0.001, 0.15, pan, (env, end) => {
          const dest = sink(env, lp);
          const src = noise(false);
          const band = filter("bandpass", arg * 1.4, 2.2);
          const knocks = gain(SILENT);
          pulses(knocks, at, [0, 0.045, 0.1], [1, 0.6, 0.35], 0.03 * k);
          src.connect(band).connect(knocks).connect(dest);
          end(src);
          const body = osc("sine", arg * 0.55);
          body.frequency.setValueAtTime(arg * 0.6, at);
          body.frequency.exponentialRampToValueAtTime(arg * 0.45, at + 0.1 * k);
          const bodyEnv = gain(0.7);
          bodyEnv.gain.setValueAtTime(0.7, at);
          bodyEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.12 * k);
          body.connect(bodyEnv).connect(dest);
          end(body);
        }, true);
        break;
      }
      case "pwasher": {
        // 704: a washer rings out: a high partial pair, long, thin and bright.
        if (!props.allow(at)) return -1;
        const len = 0.55 * k * (DECAY[m] ?? 1);
        ok = shot(at, len, SND.vClack * level, 0.001, 0.45, pan, (env, end) => {
          const dest = sink(env, lp);
          ring(dest, end, at, arg, m, len * 0.9, 0.9);
          const third = osc("sine", arg * 4.1);
          const g = gain(0.12);
          g.gain.setValueAtTime(0.12, at);
          g.gain.exponentialRampToValueAtTime(SILENT, at + len * 0.3);
          third.connect(g).connect(dest);
          end(third);
        }, true);
        break;
      }
      case "pratchet": {
        // 705: a gear ratchets: five small clicks that slow down, the last one the loudest.
        if (!props.allow(at)) return -1;
        const len = 0.24 * k;
        ok = shot(at, len, SND.vClack * level, 0.001, 0.12, pan, (env, end) => {
          const dest = sink(env, lp);
          const src = noise(false);
          const band = filter("bandpass", arg, 4);
          const clicks = gain(SILENT);
          pulses(clicks, at, [0, 0.03, 0.065, 0.11, 0.17], [0.5, 0.5, 0.55, 0.65, 0.9], 0.012 * k);
          src.connect(band).connect(clicks).connect(dest);
          end(src);
        }, true);
        break;
      }
      case "pgrind": {
        // 706: a gear grinds on a bump: band-passed noise chopped hard by a 55 Hz square, with a low growl.
        if (!props.allow(at)) return -1;
        const len = 0.22 * k;
        ok = shot(at, len, SND.vClack * level, 0.02 * k, 0.2, pan, (env, end) => {
          const dest = sink(env, lp);
          const src = noise(false);
          const band = filter("bandpass", arg, 5);
          band.frequency.setValueAtTime(arg, at);
          band.frequency.exponentialRampToValueAtTime(arg * 1.5, at + len);
          const chop = gain(0.5);
          const lfo = osc("square", 55);
          const depth = gain(0.5);
          lfo.connect(depth).connect(chop.gain);
          src.connect(band).connect(chop).connect(dest);
          end(src);
          end(lfo);
        }, true);
        break;
      }
      case "pball": {
        // 707: a bearing's balls rattle: five tiny pings at uneven gaps, each a hair different in pitch.
        if (!props.allow(at)) return -1;
        const len = 0.3 * k;
        ok = shot(at, len, SND.vClack * level, 0.001, 0.25, pan, (env, end) => {
          const dest = sink(env, lp);
          [0, 0.035, 0.07, 0.12, 0.19].forEach((o, i) => {
            const hz = arg * [1, 1.06, 0.95, 1.12, 0.98][i];
            const osc1 = osc("sine", hz);
            const g = gain(SILENT);
            g.gain.setValueAtTime(SILENT, at);
            g.gain.setValueAtTime(0.8 - 0.1 * i, at + o);
            g.gain.exponentialRampToValueAtTime(SILENT, at + o + 0.05 * k);
            osc1.connect(g).connect(dest);
            end(osc1);
          });
        }, true);
        break;
      }
      case "pspring": {
        // 708: a spring boings: a tone that drops and wobbles at 22 Hz, with a metallic tick on top.
        if (!props.allow(at)) return -1;
        const len = 0.38 * k;
        ok = shot(at, len, SND.vClack * level, 0.002, 0.3, pan, (env, end) => {
          const dest = sink(env, lp);
          const o = osc("sine", arg * 1.6);
          o.frequency.setValueAtTime(arg * 1.6, at);
          o.frequency.exponentialRampToValueAtTime(arg, at + len * 0.7);
          const lfo = osc("sine", 22);
          const depth = gain(arg * 0.06);
          lfo.connect(depth).connect(o.frequency);
          o.connect(dest);
          end(o);
          end(lfo);
          const tick = noise(false);
          const tickEnv = gain(0.4);
          tickEnv.gain.setValueAtTime(0.4, at);
          tickEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.02);
          tick.connect(filter("bandpass", arg * 4, 2)).connect(tickEnv).connect(dest);
          end(tick);
        }, true);
        break;
      }
      case "pclang": {
        // 714: a plate clangs: five inharmonic partials that die at different speeds, with a noise strike and the most reverb of the prop voices.
        if (!props.allow(at)) return -1;
        const len = 0.7 * k;
        ok = shot(at, len, SND.vClack * level, 0.002, 0.6, pan, (env, end) => {
          [1, 1.58, 2.24, 2.83, 3.9].forEach((r, i) => {
            const o = osc("sine", arg * r);
            const g = gain(0.7 / (i + 1));
            g.gain.setValueAtTime(0.7 / (i + 1), at);
            g.gain.exponentialRampToValueAtTime(SILENT, at + len * (0.9 - 0.14 * i));
            o.connect(g).connect(env);
            end(o);
          });
          const strike = noise(false);
          const strikeEnv = gain(0.6);
          strikeEnv.gain.setValueAtTime(0.6, at);
          strikeEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.03);
          strike.connect(filter("bandpass", arg * 5, 1.4)).connect(strikeEnv).connect(env);
          end(strike);
        }, true);
        break;
      }
      case "pzap": {
        // 720: an arc zaps: noise swept down through a narrow band, chopped at 90 Hz, over a falling sine.
        if (!props.allow(at)) return -1;
        const len = 0.11 * k;
        ok = shot(at, len, SND.vClack * level, 0.002, 0.2, pan, (env, end) => {
          const src = noise(false);
          const band = filter("bandpass", arg * 1.8, 3);
          band.frequency.setValueAtTime(arg * 1.8, at);
          band.frequency.exponentialRampToValueAtTime(arg * 0.45, at + len);
          const chop = gain(0.5);
          const lfo = osc("square", 90);
          const depth = gain(0.5);
          lfo.connect(depth).connect(chop.gain);
          src.connect(band).connect(chop).connect(env);
          end(src);
          end(lfo);
          const down = osc("sine", arg);
          down.frequency.setValueAtTime(arg, at);
          down.frequency.exponentialRampToValueAtTime(arg * 0.25, at + len);
          const downEnv = gain(0.3);
          down.connect(downEnv).connect(env);
          end(down);
        }, true);
        break;
      }
      case "ppop": {
        // 721: a bolt pops off its host: a hard 6 ms click and a small drop in pitch, like a capacitor letting go.
        if (!props.allow(at)) return -1;
        const len = 0.1 * k;
        ok = shot(at, len, SND.vClack * level, 0.001, 0.15, pan, (env, end) => {
          const dest = sink(env, lp);
          const click = noise(false);
          const g = gain(0.8);
          g.gain.setValueAtTime(0.8, at);
          g.gain.exponentialRampToValueAtTime(SILENT, at + 0.006);
          click.connect(filter("highpass", 2500)).connect(g).connect(dest);
          end(click);
          const o = osc("sine", arg);
          o.frequency.setValueAtTime(arg, at);
          o.frequency.exponentialRampToValueAtTime(arg * 0.5, at + 0.04 * k);
          const og = gain(0.5);
          og.gain.setValueAtTime(0.5, at);
          og.gain.exponentialRampToValueAtTime(SILENT, at + 0.05 * k);
          o.connect(og).connect(dest);
          end(o);
        }, true);
        break;
      }
      case "click":
        ok = shot(at, 0.09 * k, SND.vClickPanel * level, 0.002, 0.15, 0, (env, end) => {
          const tick = noise(false);
          tick.connect(filter("bandpass", arg * 1.6, 3)).connect(env);
          end(tick);
          const ring = osc("sine", arg);
          const g = gain(0.25);
          ring.connect(g).connect(env);
          end(ring);
        });
        break;
      case "beat":
        ok = shot(at, 0.22 * k, SND.vBeat * level, 0.01, 0.1, 0, (env, end) => {
          const low = osc("sine", arg);
          low.frequency.setValueAtTime(arg * 1.2, at);
          low.frequency.exponentialRampToValueAtTime(arg, at + 0.08);
          low.connect(env);
          end(low);
          // The octave above keeps it audible on small speakers.
          const up = osc("sine", arg * 2);
          const g = gain(0.3);
          up.connect(g).connect(env);
          end(up);
        });
        break;
      case "led":
        ok = shot(at, 0.16 * k, SND.vLed * level, 0.004, 0.2, 0, tone("triangle", arg, arg, at, 0));
        break;
      case "boom":
        ok = shot(at, SND.boomS * k, SND.vBoom * level, 0.006, 0.9, 0, (env, end) => {
          tone("sine", SND.boomFromHz, SND.boomToHz, at, SND.boomS * k)(env, end);
          const crack = noise(false);
          const crackEnv = gain(0.6);
          crackEnv.gain.setValueAtTime(0.6, at);
          crackEnv.gain.exponentialRampToValueAtTime(SILENT, at + SND.crackS * k);
          crack.connect(filter("highpass", 900)).connect(crackEnv).connect(env);
          end(crack);
        });
        break;
      case "dip": {
        const to = at + SND.hitDipS * k;
        dip.gain.cancelScheduledValues(at);
        dip.gain.setValueAtTime(SND.hitDip, at);
        dip.gain.linearRampToValueAtTime(1, to + 0.02);
        return at;
      }
      case "weld":
        ok = shot(at, 0.07 * k, SND.vWeld * level, 0.002, 0.15, pan, tone("sine", arg, arg * 1.05, at, 0.03));
        break;
      case "chime":
        ok = shot(at, 1.1 * k, SND.vChime * level, 0.012, 0.7, 0, (env, end) => {
          [1, 1.5, 2].forEach((m, i) => {
            const o = osc("sine", arg * m);
            const g = gain(1 / (i + 1));
            o.connect(g).connect(env);
            end(o);
          });
        });
        break;
      case "blast":
        ok = shot(at, SND.blastRingS, SND.vBlast * level, 0.008, 1, 0, (env, end) => {
          tone("sine", 78, 22, at, 1.1)(env, end);
          const crack = noise(false);
          const crackEnv = gain(0.9);
          crackEnv.gain.setValueAtTime(0.9, at);
          crackEnv.gain.exponentialRampToValueAtTime(SILENT, at + 0.12);
          crack.connect(filter("highpass", 700)).connect(crackEnv).connect(env);
          end(crack);
          [196, 294, 437].forEach((hz, i) => {
            const ring = osc("sine", hz);
            const g = gain(0.14 / (i + 1));
            g.gain.setValueAtTime(0.14 / (i + 1), at);
            g.gain.exponentialRampToValueAtTime(SILENT, at + SND.blastRingS * 0.95);
            ring.connect(g).connect(env);
            end(ring);
          });
        });
        break;
      case "scatter":
        ok = shot(at, 0.55, SND.vScatter * level, 0.04, 0.5, 0, (env, end) => {
          const src = noise(false);
          const band = filter("bandpass", 3200, 1.4);
          band.frequency.setValueAtTime(3200, at);
          band.frequency.exponentialRampToValueAtTime(380, at + 0.5);
          src.connect(band).connect(env);
          end(src);
        });
        break;
      case "thud":
        ok = shot(at, 0.28 * k, SND.vThud * level, 0.006, 0.3, pan, tone("sine", 70, 38, at, 0.2 * k));
        break;
    }
    return ok ? at : -1;
  }

  function clear(fadeMs: number) {
    voices.reset();
    clacks.reset();
    extras.reset();
    props.reset();
    const when = ctx.currentTime;
    live.forEach((entry) => entry.stop(when, fadeMs / 1000));
    dip.gain.cancelScheduledValues(when);
    dip.gain.setValueAtTime(1, when);
  }

  const onVisibility = () => {
    if (disposed) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (!muted) void ctx.resume().catch(() => {});
  };
  document.addEventListener("visibilitychange", onVisibility);

  function setMuted(next: boolean) {
    if (disposed || next === muted) return;
    muted = next;
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setValueAtTime(out.gain.value, now);
    out.gain.linearRampToValueAtTime(next ? 0 : 1, now + SND.muteFadeMs / 1000);
    if (!next && ctx.state === "suspended" && !document.hidden) void ctx.resume().catch(() => {});
  }

  function dispose(fadeMs: number = TUNING.skipAudioFadeMs) {
    if (disposed) return;
    disposed = true;
    clearTimeout(tail);
    document.removeEventListener("visibilitychange", onVisibility);
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setValueAtTime(out.gain.value, now);
    out.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
    setTimeout(() => {
      sources.forEach((s) => {
        s.onended = null;
        try {
          s.stop();
        } catch {
          // Never started or already stopped.
        }
        try {
          s.disconnect();
        } catch {
          // Already gone.
        }
      });
      sources.clear();
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // Already gone.
        }
      });
      nodes.clear();
      live.clear();
      void ctx.close().catch(() => {});
    }, fadeMs + 30);
  }

  // The intro ended: whatever is still ringing (the reverb above all) is let go, then a short fade, then everything is released.
  function release() {
    if (disposed || tail) return;
    tail = setTimeout(() => dispose(SND.tailFadeMs), SND.tailMs);
  }

  return { cue, bed, prelude, clear, setMuted, release, dispose, now: () => ctx.currentTime, running: () => !disposed && ctx.state === "running" };
}
