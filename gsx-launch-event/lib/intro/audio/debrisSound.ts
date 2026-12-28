import { clamp } from "../math";
import { ramp } from "../camera";
import { absorptionEvents, makeShards, shardAt, type Geometry, type ShardPose, newPose } from "../debris";
import { mulberry32 } from "../rng";
import type { Tier } from "../quality";
import { DSND, FX, SND } from "../tuning";
import { capRate, type Ranked } from "./limiter";
import { clangCue, isHeavyPropVoice, isPropVoice, propCues } from "./propSound";
import type { Cue } from "./schedule";

// Everything the debris adds to the sound, as pure functions of the debris' own absorption events and of timeline seconds, so a seek and a play agree. Nothing here touches the audio context.

const dbToGain = (db: number) => 10 ** (-db / 20);

export interface AbsorbItem extends Ranked {
  index: number;
  final: boolean;
  mega: boolean;
  weight: number;
  body: number;
  gain: number;
  pan: number;
  angle: number;
}

// One item per absorption event: its weight in the size range, its body pitch, loudness and pan. Unthinned.
export function absorbItems(count = FX.debrisFull): AbsorbItem[] {
  const events = absorptionEvents(makeShards(count));
  if (events.length === 0) return [];
  let lo = Infinity;
  let hi = -Infinity;
  for (const e of events) {
    lo = Math.min(lo, e.size);
    hi = Math.max(hi, e.size);
  }
  return events.map((e) => {
    const weight = hi > lo ? (e.size - lo) / (hi - lo) : 0.5;
    const r = mulberry32(0xc1ac ^ (e.index * 2654435761))();
    const r2 = mulberry32(0x51de ^ (e.index * 40503))();
    const mega = e.big > 1.5;
    const body = SND.clackHighHz * (SND.clackLowHz / SND.clackHighHz) ** weight * (0.94 + 0.12 * r) * (1 + e.kind * 0.03) * (mega ? 0.8 : 1) * (e.final ? 0.75 : 1);
    return {
      index: e.index,
      t: e.t,
      rank: e.final ? -1e6 : -e.t,
      final: e.final,
      mega,
      weight,
      angle: e.angle,
      body: Math.max(SND.clackLowHz * 0.6, body),
      gain: Math.min(1.2, (0.45 + 0.55 * weight) * (0.88 + 0.24 * r2) * (mega ? 1.25 : 1) * (e.final ? 1.4 : 1)),
      pan: clamp(Math.cos(e.angle) * 0.7, -0.7, 0.7),
    };
  });
}

// The events that survive the per-second table cap: these are the ones that sound.
// Two caps, the tight window first so the second cap thins what is left: no wall of them inside a tenth of a second, and sixteen a second (the final slab ranks first and is never dropped).
export const keptItems = (count = FX.debrisFull) => capRate(capRate(absorbItems(count), DSND.hitsPerTenth, 0.1), SND.clackShardsPerSecond);

export type HitVoice = "dthud" | "dtick" | "dting";

// 81: big pieces (and every hero piece) thud, small ones tick, the tiniest ting.
export function voiceFor(item: Pick<AbsorbItem, "weight" | "mega" | "final">): HitVoice {
  if (item.final || item.mega || item.weight >= DSND.thudFrom) return "dthud";
  if (item.weight < DSND.tingBelow) return "dting";
  return "dtick";
}

const VOICE_GAIN: Record<HitVoice, number> = { dthud: DSND.vThudHit, dtick: DSND.vTickHit, dting: DSND.vTingHit };

// 88: how much of a landing goes to the reverb. Only a thud rings; the hero slab rings most.
export const landingReverb = (level: number) => DSND.thudReverb + (DSND.finalReverb - DSND.thudReverb) * clamp((level - 0.8) / 0.4, 0, 1);

export function debrisHitCues(count = FX.debrisFull): Cue[] {
  return keptItems(count).map((x) => {
    const voice = voiceFor(x);
    return { t: x.t, name: voice, gain: x.gain * VOICE_GAIN[voice], arg: voice === "dting" ? x.body * DSND.tingMul : x.body, pan: x.pan };
  });
}

// 82 and 83: a flyby noise sweep ahead of the pieces that come closest (the big ones, all hero pieces). Its pitch rises as the piece comes in and falls after it passes (the Doppler shape is in the engine), and its pan starts at the piece's side of the screen and slides toward the middle.
export function whooshCues(count = FX.debrisFull): Cue[] {
  const picked = absorbItems(count).filter((x) => x.final || x.mega || x.weight >= DSND.whooshMin);
  const ranked = picked.map((x) => ({ ...x, rank: x.final ? -2e6 : x.mega ? -1e6 : -x.weight }));
  const kept = capRate(ranked, DSND.whooshPerSecond)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, DSND.whooshMax)
    .sort((a, b) => a.t - b.t);
  return kept.map((x) => {
    const high = 700 + (1 - x.weight) * 900;
    return { t: x.final ? x.t - 0.16 : x.t - DSND.whooshS, name: x.final ? "dwooshs" : "dwoosh", gain: clamp(0.5 + 0.5 * x.weight + (x.mega ? 0.2 : 0), 0, 1.2), arg: x.final ? 420 : high, pan: clamp(Math.cos(x.angle) * 0.85, -0.9, 0.9) } as Cue;
  });
}

// 87: the hero pieces slide into their slots with a rough metal scrape that starts just before the landing and settles just after it.
export function scrapeCues(count = FX.debrisFull): Cue[] {
  return absorbItems(count)
    .filter((x) => x.final || x.mega)
    .map((x) => ({ t: x.t - 0.16, name: "dscrape" as const, gain: x.final ? 1 : 0.75, arg: x.final ? 760 : 980 + 160 * (x.index % 3), pan: clamp(Math.cos(x.angle) * 0.5, -0.6, 0.6) }));
}

// 86: collisions come from the motion itself. Two pieces count as touching when their drawn discs overlap for the first time after the pull starts; nominal geometry (1280 x 720, wheel 400 px wide) is enough since the layout scales both distance and size.
const NOMINAL: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 4 };
const SIZE_K = [1, 1.1, 0.9, 1.8] as const;

export interface Collision {
  t: number;
  a: number;
  b: number;
  size: number;
  x: number;
}

export function collisions(count = FX.debrisFull, from = 1, to = 2.35, step = 1 / 50): Collision[] {
  const s = makeShards(count);
  const poses: ShardPose[] = Array.from({ length: s.n }, newPose);
  const radius = (i: number, p: ShardPose) => s.size[i] * SIZE_K[s.kind[i]] * s.big[i] * p.scale * NOMINAL.unit * DSND.tinkHitPx;
  const touching = new Uint8Array(s.n * s.n);
  const found: Collision[] = [];
  for (let t = from; t <= to + 1e-9; t += step) {
    for (let i = 0; i < s.n; i++) shardAt(s, i, t, NOMINAL, poses[i]);
    for (let i = 0; i < s.n; i++) {
      const pi = poses[i];
      if (!pi.alive) continue;
      for (let j = i + 1; j < s.n; j++) {
        const pj = poses[j];
        if (!pj.alive) continue;
        const dx = pi.x - pj.x;
        const dy = pi.y - pj.y;
        const reach = radius(i, pi) + radius(j, pj);
        const near = dx * dx + dy * dy < reach * reach;
        const key = i * s.n + j;
        // First frame is the baseline: pieces already overlapping while hanging do not count.
        if (near && !touching[key] && t > from + 1e-9 && pi.r > NOMINAL.unit * 14 && pj.r > NOMINAL.unit * 14) found.push({ t, a: i, b: j, size: reach, x: (pi.x + pj.x) / 2 });
        touching[key] = near ? 1 : 0;
      }
    }
  }
  return found;
}

export function tinkCues(count = FX.debrisFull): Cue[] {
  const items = collisions(count).map((c) => ({ ...c, rank: -c.size }));
  if (items.length === 0) return [];
  const biggest = Math.max(...items.map((c) => c.size));
  return capRate(items, DSND.tinkPerSecond)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, DSND.tinkMax)
    .sort((a, b) => a.t - b.t)
    .map((c) => {
      const r = mulberry32(0x7117 ^ (c.a * 977 + c.b * 31))();
      const small = 1 - c.size / biggest;
      return { t: c.t, name: "dtink" as const, gain: 0.45 + 0.4 * (c.size / biggest) * (0.85 + 0.3 * r), arg: 2300 + 1500 * small + 400 * r, pan: clamp((c.x / (NOMINAL.w / 2)) * 0.9, -0.8, 0.8) };
    });
}

// Everything the debris adds to the cue table, hits included.
export const debrisExtraCues = (count = FX.debrisFull): Cue[] => {
  // The flybys, scrapes and tinks share one per-second cap, so the order they are kept in matters: everything for the final slab first, then the megas, then the other flybys, and the tinks last.
  const priority = (c: Cue) => (c.name === "dwooshs" || (c.name === "dscrape" && c.gain >= 1) ? -4 : c.name === "dscrape" ? -3 : c.name === "dwoosh" ? -2 - 0.1 * c.gain : -0.1 * c.gain);
  const extras = [...whooshCues(count), ...scrapeCues(count), ...tinkCues(count)].map((c) => ({ ...c, rank: priority(c) }));
  const kept = capRate(capRate(extras, DSND.extraPerSecond), DSND.extrasPerTenth, 0.1).map(({ rank: _rank, ...c }) => c as Cue);
  // The prop voices (701-760) and the plate clang under each mega piece (714), after the existing ones so those are untouched.
  const clangs = absorbItems(count)
    .filter((x) => x.mega && !x.final)
    .map((x) => clangCue({ t: x.t, body: x.body, index: x.index, pan: x.pan, gain: x.gain }));
  return [...debrisHitCues(count), ...kept, ...propCues(count), ...clangs];
};

const EXTRA = new Set(["dwoosh", "dwooshs", "dscrape", "dtink"]);
const HITS = new Set<string>(["dthud", "dtick", "dting"]);
export const isDebrisVoice = (name: string) => HITS.has(name) || EXTRA.has(name) || isPropVoice(name);
export const isDebrisExtra = (name: string) => EXTRA.has(name);

// 90 and tiers: full keeps everything; lite drops the scrape, the collision tinks and everything built from several nodes; minimal turns the three hit voices back into the single clack of before and has no flybys.
export function tierCue(cue: Cue, tier: Tier): Cue | null {
  if (!isDebrisVoice(cue.name)) return cue;
  if (tier === "full") return cue;
  // 754: lite keeps the prop voices made of one or two nodes and only the louder ones; minimal has none.
  if (isPropVoice(cue.name)) return tier === "lite" && !isHeavyPropVoice(cue.name) && cue.gain >= DSND.propLiteMinGain ? cue : null;
  if (tier === "lite") return cue.name === "dscrape" || cue.name === "dtink" ? null : cue;
  if (HITS.has(cue.name)) return { ...cue, name: "clack", arg: cue.name === "dting" ? cue.arg / DSND.tingMul : cue.arg };
  return null;
}

// The continuous layers of the debris, one value per frame.
let eventsCache: { all: AbsorbItem[]; pre: AbsorbItem[]; heroes: AbsorbItem[]; lastPre: number } | null = null;
function events() {
  if (!eventsCache) {
    const all = absorbItems();
    const pre = all.filter((x) => !x.final);
    eventsCache = { all, pre, heroes: all.filter((x) => x.final || x.mega), lastPre: pre.length ? Math.max(...pre.map((x) => x.t)) : 0 };
  }
  return eventsCache;
}

// 84: a bed of tiny sparks. A soft base while the pieces are landing, plus a short burst after each event (more after a hero piece), then it stops with the last one; the gap before the final slab stays quiet, and the slab itself sparks once.
export function crackleAt(t: number): number {
  const { all, lastPre } = events();
  if (all.length === 0) return 0;
  const base = 0.22 * ramp(t, 1.2, 1.7) * (1 - ramp(t, lastPre, lastPre + 0.12));
  let burst = 0;
  for (const x of all) {
    const tau = t - x.t;
    if (tau < -0.02 || tau > (x.final ? 1.2 : 0.35)) continue;
    burst += (x.final ? 0.9 : x.mega ? 0.3 : 0.03 + 0.07 * x.weight) * Math.exp(Math.max(0, tau) / -(x.final ? 0.3 : 0.05)) * (tau < 0 ? 1 + tau / 0.02 : 1);
  }
  return clamp(base + burst, 0, 1);
}

export interface Rattle {
  level: number;
  hz: number;
  rate: number;
}

// 85: a rising rattle of loose pieces. It grows from the start of the pull to the last landing before the gap, getting louder, higher and faster, and stops short at the gap.
export function rattleAt(t: number): Rattle {
  const { lastPre } = events();
  const from = DSND.rattleFromS;
  if (lastPre <= from || t < from || t >= lastPre + 0.06) return { level: 0, hz: DSND.rattleLowHz, rate: DSND.rattleRateLow };
  const x = ramp(t, from, lastPre);
  const out = 1 - ramp(t, lastPre, lastPre + 0.06);
  return {
    level: clamp(0.08 + 0.92 * x ** 1.6, 0, 1) * ramp(t, from, from + 0.15) * out,
    hz: DSND.rattleLowHz * (DSND.rattleHighHz / DSND.rattleLowHz) ** x,
    rate: DSND.rattleRateLow + (DSND.rattleRateHigh - DSND.rattleRateLow) * x,
  };
}

// 89: the other layers sit lower under a mega piece and lower still under the final slab, snapping down just before it lands and recovering over a third of a second. 1 = untouched.
export function heroDuckAt(t: number): number {
  let gain = 1;
  for (const h of events().heroes) {
    const tau = t - h.t;
    if (tau < -DSND.heroDuckInS || tau > DSND.heroDuckOutS * 2.5) continue;
    const depth = 1 - dbToGain(h.final ? DSND.finalDuckDb : DSND.heroDuckDb);
    const env = tau < 0 ? 1 + tau / DSND.heroDuckInS : Math.exp(-tau / (DSND.heroDuckOutS / 2));
    gain = Math.min(gain, 1 - depth * env);
  }
  return gain;
}

// Every name that counts as one of the debris' own shots, for the ducking and the rate checks.
export const DEBRIS_SHOTS: readonly string[] = ["dthud", "dtick", "dting", "dwoosh", "dwooshs", "dscrape", "dtink", "pnut", "pbolt", "pwasher", "pratchet", "pgrind", "pball", "pspring", "pclang", "pzap", "ppop"];
