import { PULSE_S } from "../pulse";
import { ramp } from "../camera";
import { ledOnAt, landingSeconds, COUNTS, type PartKind } from "../explode";
import { coreCharge } from "../heat";
import { CHARGE_STOPS } from "../beats/wheel";
import { FLY_END_S, TITLE_END_S } from "../reveal";
import { letterDelay } from "../title";
import { mulberry32 } from "../rng";
import { capRate, type Ranked } from "./limiter";
import { crackleAt, debrisExtraCues, heroDuckAt, keptItems, rattleAt, isDebrisVoice } from "./debrisSound";
import { isPropVoice } from "./propSound";

import { beatTimes, panelOnAt, PANEL_COUNT } from "../charge";
import { CHARGE, FX, SND, TTL } from "../tuning";

export { capRate };

export type CueName = "thump" | "clack" | "led" | "boom" | "dip" | "weld" | "chime" | "thud" | "blast" | "scatter" | "click" | "beat" | "dthud" | "dtick" | "dting" | "dwoosh" | "dwooshs" | "dscrape" | "dtink" | "pnut" | "pbolt" | "pwasher" | "pratchet" | "pgrind" | "pball" | "pspring" | "pclang" | "pzap" | "ppop";

// arg is a pitch in Hz (clack body, led, weld, chime) or unused; gain is relative to the cue's own volume in tuning; pan, when set, is the cue's own stereo position.
export interface Cue {
  t: number;
  name: CueName;
  gain: number;
  arg: number;
  pan?: number;
  // Props only: the metal id (759, timbre) and the low-pass of a far layer in Hz, 0 = open (733).
  m?: number;
  lp?: number;
}

export const TITLE_LETTERS = 14;

const SEMITONES = [0, 2, 4, 7, 9];
const C5 = 523.25;

// A major pentatonic ladder: step 0 is the root, steps climb through five notes per octave, so any run of steps is consonant.
export function pentatonic(step: number, root = C5) {
  const octave = Math.floor(step / SEMITONES.length);
  const degree = ((step % SEMITONES.length) + SEMITONES.length) % SEMITONES.length;
  return root * 2 ** ((octave * 12 + SEMITONES[degree]) / 12);
}

// Body pitch of a part that lands: the big plates are deepest, the teeth the smallest and highest.
const KIND_HZ: Record<PartKind, number> = { plate: 78, pipe: 96, rail: 140, tooth: 230 };
const KIND_GAIN: Record<PartKind, number> = { plate: 0.85, pipe: 0.8, rail: 0.65, tooth: 0.5 };

// Parts of the wheel itself landing: a low clack each, thinned to a few per second so they stay under the shards.
function landingCues(): Cue[] {
  const all: Array<Ranked & { kind: PartKind; i: number }> = [];
  (Object.keys(COUNTS) as PartKind[]).forEach((kind) => {
    for (let i = 0; i < COUNTS[kind]; i++) all.push({ t: landingSeconds(kind, i), rank: (kind === "plate" ? 0 : kind === "pipe" ? 1 : kind === "rail" ? 2 : 3) * 100 + i, kind, i });
  });
  return capRate(all, SND.clackPartsPerSecond).map(({ t, kind, i }) => {
    const r = mulberry32(0x9a47 + i * 31 + kind.length)();
    return { t, name: "clack", gain: KIND_GAIN[kind] * (0.9 + 0.2 * r), arg: KIND_HZ[kind] * (0.96 + 0.08 * r), pan: 0 };
  });
}

// One clack per absorption event at the moment the piece reaches the core. Size sets the weight (large rim fragments are deeper and louder, small chunks higher; a mega piece deeper still), the seeded index adds a little variety, the arrival angle sets the pan. The thinning prefers later events, so the run gets denser toward the end instead of starting as a wall; the final hero slab, after its deliberate gap, is never thinned and lands heavier.
export function absorbCues(count = FX.debrisFull): Cue[] {
  return keptItems(count).map((x) => ({ t: x.t, name: "clack", gain: x.gain, arg: x.body, pan: x.pan }));
}

// One soft metallic click per rim panel as it lights, rising a little in pitch around the ring.
function panelCues(): Cue[] {
  return Array.from({ length: PANEL_COUNT }, (_, i) => ({ t: panelOnAt(i), name: "click" as const, gain: 0.7 + 0.04 * i, arg: 1700 * 2 ** (i / (PANEL_COUNT * 1.5)), pan: 0 }));
}

// The core's heartbeat: a lub-dub per beat from `beatTimes()`, higher and louder as the beats come faster. The last beat must be finished before the silence ahead of the pulse.
export const DUB_AFTER_S = 0.17;
function heartbeatCues(): Cue[] {
  const cues: Cue[] = [];
  const span = CHARGE.toS - CHARGE.beatFromS;
  for (const t of beatTimes()) {
    if (t + DUB_AFTER_S + 0.12 > SILENCE_AT) continue;
    const x = Math.min(1, Math.max(0, (t - CHARGE.beatFromS) / span));
    const hz = 46 * 1.6 ** x;
    cues.push({ t, name: "beat", gain: 0.5 + 0.5 * x, arg: hz, pan: 0 });
    cues.push({ t: t + DUB_AFTER_S, name: "beat", gain: (0.5 + 0.5 * x) * 0.7, arg: hz * 1.12, pan: 0 });
  }
  return cues;
}

const SILENCE_AT = PULSE_S - SND.silenceS;

// No more than `cap` cues in any tenth of a second: the prop voices (the quietest first, never the plate clangs) give way where the table is already full, so the cues of the story and the shards are never the ones thinned.
export const MAX_PER_TENTH = 12;
export function thinProps(cues: Cue[], cap = MAX_PER_TENTH): Cue[] {
  const sorted = [...cues].sort((a, b) => a.t - b.t);
  const crowded = (p: Cue) => sorted.some((a) => a.t > p.t - 0.1 && a.t <= p.t && sorted.filter((b) => b.t >= a.t && b.t < a.t + 0.1).length > cap);
  const weakest = sorted.filter((c) => isPropVoice(c.name) && c.name !== "pclang").sort((a, b) => a.gain - b.gain || b.t - a.t);
  for (const p of weakest) {
    if (!crowded(p)) continue;
    sorted.splice(sorted.indexOf(p), 1);
  }
  return sorted;
}

export function buildCues(): readonly Cue[] {
  const cues: Cue[] = [];
  [0.05, 0.38, 0.7].forEach((t, i) => cues.push({ t, name: "thump", gain: 0.6 + 0.2 * i + (i === 2 ? 0.2 : 0), arg: 0 }));
  cues.push(...landingCues(), ...debrisExtraCues(), ...panelCues(), ...heartbeatCues());
  for (let i = 0; i < 8; i++) cues.push({ t: ledOnAt(i), name: "led", gain: 0.7 + 0.04 * i, arg: pentatonic(i) });
  cues.push({ t: PULSE_S, name: "boom", gain: 1, arg: 0 });
  cues.push({ t: PULSE_S, name: "dip", gain: 1, arg: 0 });
  cues.push({ t: TTL.revealAtS, name: "chime", gain: 1, arg: 880 });
  for (let i = 0; i < TITLE_LETTERS; i++) {
    const t = TTL.titleFromS + TTL.titleSeconds * (letterDelay(i, TITLE_LETTERS) + 1 - TTL.titleSpread);
    cues.push({ t, name: "weld", gain: 0.6 + 0.4 * (i / (TITLE_LETTERS - 1)), arg: 2000 * 2 ** (i / (TITLE_LETTERS - 1) / 1.2) });
  }
  cues.push({ t: FLY_END_S, name: "thud", gain: 1, arg: 0 });
  return thinProps(cues).sort((a, b) => a.t - b.t || a.name.localeCompare(b.name));
}

export const CUES: readonly Cue[] = buildCues();

// Index of the first cue at or after time t: what a seek lands on, so nothing before it ever sounds.
export function cursorAt(cues: readonly Cue[], t: number) {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Cues that are due on this frame: everything up to `lookahead` seconds ahead of the timeline. Returns the new cursor.
export function dueCues(cues: readonly Cue[], cursor: number, t: number, lookahead: number) {
  let next = cursor;
  while (next < cues.length && cues[next].t <= t + lookahead) next++;
  return { from: cursor, to: next };
}

// A step that goes backwards, or further than `jump`, is a seek or a long stall: the continuous layers re-sync and no cue is replayed.
export const isJump = (previous: number, t: number, jump = SND.jumpS) => t < previous || t - previous > jump;

// Seconds from now on the audio clock at which a cue must start, for a timeline that runs `speed` seconds of timeline per real second.
export const delayFor = (cueT: number, t: number, speed = 1) => Math.max(0, (cueT - t) / speed);

export { offsetMs } from "./offset";

export const SILENCE_FROM_S = PULSE_S - SND.silenceS;
export const LOWPASS_OPEN_HZ = 18000;
export const DUCK_FROM_S = TTL.revealAtS - 0.05;
export const DUCK_TO_S = TITLE_END_S + 0.1;

// While the clacks roll the other layers sit 2 dB lower.
const clackTimes = CUES.filter((c) => c.name === "clack" || isDebrisVoice(c.name)).map((c) => c.t);
export const CLACK_FROM_S = clackTimes.length ? Math.min(...clackTimes) : Infinity;
export const CLACK_TO_S = clackTimes.length ? Math.max(...clackTimes) + 0.2 : -Infinity;

const smooth = (x: number) => x * x * (3 - 2 * x);
const dbToGain = (db: number) => 10 ** (-db / 20);

export interface Bed {
  drone: number;
  hum: number;
  riser: number;
  riserHz: number;
  riserCut: number;
  whoosh: number;
  whooshHz: number;
  duck: number;
  lowpassHz: number;
  // The debris layers: sparks, rattle (level, pitch, tremolo rate) and the extra duck under the hero pieces. Optional so older callers keep working.
  crackle?: number;
  rattle?: number;
  rattleHz?: number;
  rattleRate?: number;
  heroDuck?: number;
}

// The continuous layers as a pure function of timeline seconds, so playing and scrubbing agree. Levels are before the per-layer volumes.
export function bedAt(t: number): Bed {
  const quiet = t >= SILENCE_FROM_S && t < PULSE_S ? 0 : 1;
  const out = 1 - smooth(ramp(t, SND.droneEndS - SND.droneFadeS, SND.droneEndS));
  const afterPulse = t >= PULSE_S ? 0.35 : 1;
  const x = ramp(t, SND.riserFromS, SND.riserToS);
  const inRiser = t >= SND.riserFromS && t < SND.riserToS ? 1 : 0;
  const w = ramp(t, SND.whooshFromS, SND.whooshToS);
  const inWhoosh = t >= SND.whooshFromS && t < SND.whooshToS ? Math.sin(Math.PI * w) ** 1.5 : 0;
  const rattle = rattleAt(t);
  const heroDuck = heroDuckAt(t);
  return {
    crackle: crackleAt(t) * heroDuck,
    rattle: rattle.level,
    rattleHz: rattle.hz,
    rattleRate: rattle.rate,
    heroDuck,
    drone: quiet * out,
    hum: quiet * out * afterPulse * coreCharge(t, CHARGE_STOPS),
    riser: inRiser * Math.min(1, x * 6) * (0.25 + 0.75 * x),
    riserHz: SND.riserLowHz * (SND.riserHighHz / SND.riserLowHz) ** x,
    riserCut: 400 * 12 ** x,
    whoosh: inWhoosh,
    whooshHz: 500 * 6.4 ** (w < 0.6 ? w / 0.6 : 1 - (w - 0.6) * 0.5),
    lowpassHz: LOWPASS_OPEN_HZ * (SND.closeHz / LOWPASS_OPEN_HZ) ** (t >= PULSE_S ? 0 : ramp(t, SILENCE_FROM_S - SND.closeS, SILENCE_FROM_S)),
    duck: (t >= DUCK_FROM_S && t < DUCK_TO_S ? dbToGain(SND.duckDb) : 1) * (t >= CLACK_FROM_S && t < CLACK_TO_S ? dbToGain(SND.clackDuckDb) : 1),
  };
}

// -1 (left) to 1 (right) for a wheel centre at x px on a screen vw px wide.
export const panFor = (x: number, vw: number) => Math.max(-1, Math.min(1, ((x - vw / 2) / (vw / 2)) * SND.panReach));

// The first cue of each kind, for tests that pin the story of the sound.
export const firstOf = (name: CueName) => CUES.find((c) => c.name === name);

// Tier gate for the continuous debris layers: lite drops the sparks, minimal also the rattle and the hero duck.
export function gateBed(b: Bed, tier: "full" | "lite" | "minimal"): Bed {
  if (tier === "full") return b;
  if (tier === "lite") return { ...b, crackle: 0 };
  return { ...b, crackle: 0, rattle: 0, heroDuck: 1 };
}
