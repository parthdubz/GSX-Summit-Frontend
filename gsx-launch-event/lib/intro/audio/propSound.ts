import { clamp } from "../math";
import { beatTimes } from "../charge";
import { makeShards, propContactsFor, shardAt, shardGeometry, newPose, type Geometry } from "../debris";
import { newPropPose, makeProps, propState, PROP_TYPES, type HostAt, type HostPose } from "../props";
import { hash3 } from "../propFx";
import { SEEDS } from "../rng";
import { DSND, FX } from "../tuning";
import { capRate } from "./limiter";
import type { Cue, CueName } from "./schedule";

// The sound of the mechanical props (docs/intro-debris-1000-ideas.md, items 701-760), as pure functions of the prop set at the nominal screen: where a prop lands, touches a shard or pops off its host, and which voice that is. Nothing here touches the audio context, and nothing here uses a clock or a random draw: pitch steps, order and timbre come from hashes of the prop's own index.

const NOMINAL: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 4 };
const SIZE_K = [1, 1.1, 0.9, 1.8] as const;

export type PropVoice = "pnut" | "pbolt" | "pwasher" | "pratchet" | "pgrind" | "pball" | "pspring" | "pclang" | "pzap" | "ppop";
export const PROP_VOICES: readonly PropVoice[] = ["pnut", "pbolt", "pwasher", "pratchet", "pgrind", "pball", "pspring", "pclang", "pzap", "ppop"];
const VOICES = new Set<string>(PROP_VOICES);
export const isPropVoice = (name: string): name is PropVoice => VOICES.has(name);
// Voices built from several nodes: the lite tier leaves them out (754).
const HEAVY = new Set<string>(["pball", "pspring", "pzap", "pwasher"]);
export const isHeavyPropVoice = (name: string) => HEAVY.has(name);

const id = (name: string) => PROP_TYPES.findIndex((t) => t.id === name);
// Which voice a prop row makes when it lands (null = nothing: rubber does not ring).
const FAMILY: Record<string, PropVoice | null> = {
  hexNut: "pnut",
  castleNut: "pnut",
  wingNut: "pnut",
  phillipsScrew: "pnut",
  slottedScrew: "pnut",
  rivetHead: "pnut",
  poppedRivet: "pnut",
  hexBolt: "pbolt",
  eyeBolt: "pbolt",
  hexStandoff: "pbolt",
  cotterPin: "pbolt",
  chainLinks: "pbolt",
  flatWasher: "pwasher",
  splitWasher: "pwasher",
  circlip: "pwasher",
  oRing: null,
  spurGear: "pratchet",
  shearedGear: "pratchet",
  ratchetWheel: "pratchet",
  ballBearing: "pball",
  rollerBearing: "pball",
  bearingRace: "pball",
  looseBall: "pball",
  coilSpring: "pspring",
  stretchedSpring: "pspring",
};
const VOICE_OF: (PropVoice | null)[] = PROP_TYPES.map((t) => FAMILY[t.id] ?? null);
const GEARS = new Set(["spurGear", "shearedGear", "ratchetWheel"].map(id));
// 712: a pipe-like bong needs a hollow prop; there is none in the table (the bearing race is a half ring, not a tube), so there is no bong voice.

// Base pitch of each voice in Hz.
const BASE_HZ: Record<PropVoice, number> = { pnut: 2600, pbolt: 900, pwasher: 3300, pratchet: 1700, pgrind: 520, pball: 2200, pspring: 420, pclang: 330, pzap: 1800, ppop: 2400 };
const gainOf = (v: PropVoice) => ({ pnut: DSND.vNut, pbolt: DSND.vBolt, pwasher: DSND.vWasher, pratchet: DSND.vRatchet, pgrind: DSND.vGrind, pball: DSND.vBall, pspring: DSND.vSpring, pclang: DSND.vClang, pzap: DSND.vZap, ppop: DSND.vPop })[v];
// 759: the pitch factor of each metal id (0 gunmetal, 1 brass, 2 copper, 3 violet anodised, 4 titanium, 5 ceramic, 6 blue, 7 gold, 8 red): brass and copper lower and warmer, titanium and ceramic higher.
export const MATERIAL_PITCH = [1, 0.92, 0.88, 1.06, 1.12, 1.2, 1.06, 0.95, 1.06] as const;
// 756, 757: a round-robin of six pitch steps picked by a hash of the prop's index, so two bolts side by side never ring the same note.
const STEPS = [0, 2, -1, 3, -2, 1] as const;
export const roundRobin = (index: number) => STEPS[(Math.imul(index + 1, 0x9e3779b1) >>> 20) % STEPS.length];
// 733: how closed the far layers sound (Hz of a low-pass; 0 = open), by depth layer (far, mid, near).
export const LAYER_CUT = [4800, 9000, 0] as const;
const LAYER_GAIN = [0.7, 0.88, 1] as const;

export interface PropHit {
  t: number;
  kind: "land" | "contact" | "pop";
  ty: number;
  metal: number;
  mass: number;
  layer: number;
  size: number;
  index: number;
  // Item 864: 1-based place in the bearing avalanche (0 = not in it).
  group: number;
  // -1 (left) to 1 (right) at the hit.
  pan: number;
}

const memo = new Map<number, PropHit[]>();

// Every landing, touch and pop-off of the prop set at the nominal screen. Cached by shard count.
export function propHits(count = FX.debrisFull): PropHit[] {
  const cached = memo.get(count);
  if (cached) return cached;
  const s = makeShards(count, SEEDS.debris, true);
  const p = makeProps(s, "full", (i) => shardGeometry(s, i));
  const tmp = newPose();
  const hostAt: HostAt = (i, t, out: HostPose) => {
    shardAt(s, i, t, NOMINAL, tmp);
    out.x = tmp.x;
    out.y = tmp.y;
    out.rot = tmp.rot;
    out.fx = tmp.fx;
    out.fy = tmp.fy;
    out.face = tmp.face;
    out.sizePx = s.size[i] * SIZE_K[s.kind[i]] * s.big[i] * tmp.scale * NOMINAL.unit;
    out.alive = tmp.alive;
  };
  const c = propContactsFor(s, p, NOMINAL);
  const pose = newPropPose();
  const hits: PropHit[] = [];
  const half = NOMINAL.w / 2 / NOMINAL.unit;
  for (let k = 0; k < p.n; k++) {
    const ty = p.type[k];
    const base = { ty, metal: p.metal[k], mass: clamp(Math.log(PROP_TYPES[ty].mass / 0.1) / Math.log(55), 0, 1), layer: p.layer[k], size: PROP_TYPES[ty].size * p.size[k], index: k, group: p.group[k] };
    propState(p, k, p.t1[k] - 0.004, NOMINAL, hostAt, pose);
    const a = pose.alive ? Math.atan2(pose.y, pose.x) : p.a0[k] + p.swirl[k];
    hits.push({ ...base, t: p.t1[k], kind: "land", pan: clamp(Math.cos(a) * 0.7, -0.7, 0.7) });
    if (c.t[k] >= 0) hits.push({ ...base, t: c.t[k], kind: "contact", pan: clamp((c.x[k] / half) * 0.9, -0.8, 0.8) });
    if (p.host[k] >= 0) {
      propState(p, k, p.detachAt[k] + 1e-4, NOMINAL, hostAt, pose);
      hits.push({ ...base, t: p.detachAt[k], kind: "pop", pan: clamp((pose.x / NOMINAL.unit / half) * 0.9, -0.8, 0.8) });
    }
  }
  hits.sort((a, b) => a.t - b.t || a.index - b.index);
  memo.set(count, hits);
  return hits;
}

const BEATS = beatTimes();
// 741: a time within `ms` of a heartbeat is moved onto it.
export function snapToBeat(t: number, ms = DSND.propSnapMs) {
  let best = t;
  let d = ms / 1000;
  for (const b of BEATS) {
    const e = Math.abs(b - t);
    if (e <= d) {
      d = e;
      best = b;
    }
  }
  return best;
}

// 760, 756, 757, 759: the pitch of a hit: the voice's own, lower for bigger props, stepped by the round robin, scaled by the metal.
export function pitchOf(voice: PropVoice, hit: Pick<PropHit, "size" | "metal" | "index">) {
  const size = Math.pow(5 / Math.max(2.5, hit.size), DSND.propSizePitch);
  const rr = 1 + DSND.propPitchSpread * (roundRobin(hit.index) / 3);
  // A hash of the index adds a hair of variation (about 1%) so the same step is never exactly the same.
  const hair = 1 + 0.01 * (hash3(SEEDS.propFx, hit.index, 950) * 2 - 1);
  return BASE_HZ[voice] * size * rr * hair * (MATERIAL_PITCH[hit.metal] ?? 1);
}

interface Item {
  t: number;
  rank: number;
  cue: Cue;
}

// The prop cues: one per landing (the family's voice), a grind where a gear touches something, the family voice at half level where another part touches, a click as a host bolt pops off, and a zap at the few heaviest landings (the arcs of 614, 615). Thinned by rate, by the tenth of a second and by the total, heaviest first (754); a landing within 20 ms of a heartbeat sits on the beat.
export function propCues(count = FX.debrisFull): Cue[] {
  const items: Item[] = [];
  const hits = propHits(count);
  const heavy = hits.filter((h) => h.kind === "land" && h.mass >= 0.5 && VOICE_OF[h.ty] !== "pwasher").sort((a, b) => b.mass - a.mass || a.index - b.index).slice(0, Math.round(FX.arcMax));
  for (const h of hits) {
    const family = VOICE_OF[h.ty];
    let voice: PropVoice | null = null;
    let level = 1;
    let t = h.t;
    if (h.kind === "land") {
      voice = family;
      t = snapToBeat(t);
    } else if (h.kind === "contact") {
      voice = GEARS.has(h.ty) ? "pgrind" : family;
      level = GEARS.has(h.ty) ? 1 : 0.5;
    } else voice = "ppop";
    if (!voice) continue;
    // The avalanche is a rattle: the broken race rings, the balls behind it are quieter and rank low, so they never push the fasteners' cues out of the table.
    const rattle = h.group > 1 ? 0.55 : 1;
    const gain = clamp((0.4 + 0.6 * h.mass) * LAYER_GAIN[h.layer] * level * rattle * gainOf(voice), 0, 1.4);
    items.push({ t, rank: -(h.mass * 10) - (h.kind === "pop" ? 2 : h.kind === "contact" ? 1 : 0) + (h.group > 1 ? 12 : 0), cue: { t, name: voice as CueName, gain, arg: pitchOf(voice, h), pan: h.pan, m: h.metal, lp: LAYER_CUT[h.layer] } });
  }
  heavy.forEach((h, i) => {
    const t = h.t - 0.05;
    items.push({ t, rank: -20 - i, cue: { t, name: "pzap", gain: clamp(0.5 * DSND.vZap * (0.6 + 0.4 * h.mass), 0, 1), arg: pitchOf("pzap", h), pan: h.pan, m: h.metal, lp: 0 } });
  });
  const ranked = items.map((x) => ({ ...x }));
  const kept = capRate(capRate(ranked, DSND.propPerTenth, 0.1), DSND.propPerSecond)
    .sort((a, b) => a.rank - b.rank || a.t - b.t)
    .slice(0, Math.round(DSND.propMax))
    .sort((a, b) => a.t - b.t || a.cue.name.localeCompare(b.cue.name));
  return kept.map((x) => x.cue);
}

// 714: a plate clang under each mega piece (not the final slab, which has its own thud and scrape): the body pitch of the landing, three octaves up, so the sheet rings.
export function clangCue(item: { t: number; body: number; index: number; pan: number; gain: number }): Cue {
  return { t: item.t, name: "pclang", gain: clamp(0.5 * item.gain * DSND.vClang, 0, 1.2), arg: item.body * 2.4 * (1 + DSND.propPitchSpread * (roundRobin(item.index) / 3)), pan: item.pan, m: 0, lp: 0 };
}
