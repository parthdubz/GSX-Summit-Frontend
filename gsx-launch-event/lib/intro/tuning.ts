export interface TuningSpec {
  value: number;
  unit: string;
  min: number;
  max: number;
}

const spec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

// Authoring length: every beat, label and pure function is written in seconds 0 to TOTAL.
export const TOTAL = 6.4;
// Real playing time of the full intro. The beats are played through a nested timeline slowed by TOTAL / INTRO_SECONDS, so only this number changes the length.
export const INTRO_SECONDS = 17;
// Authoring seconds of the opening (point, spin, blast) that play before second 0 of the main timeline; only the full cut has it.
export const PRELUDE_S = 2;

// Where each act starts, in seconds on the full timeline; the shorter modes squeeze the same table.
export const LABELS = {
  ignite: 0,
  implode: 1,
  overcharge: 2.3,
  pulse: 3.2,
  bullet: 3.5,
  fly: 4.7,
  reveal: 5.4,
} as const;

/* tuning:FND */
export const TUNING_SPECS = {
  watchdogMs: spec(20000, "ms", 3000, 40000), // 973: INTRO_SECONDS is 17, so a run still going at 20 s of visible frames is forced to its end
  chunkTimeoutMs: spec(1200, "ms", 300, 5000),
  measureTimeoutMs: spec(700, "ms", 100, 3000),
  skipSnapMs: spec(150, "ms", 0, 600),
  skipAudioFadeMs: spec(60, "ms", 0, 300),
  skipShowDelayS: spec(0.6, "s", 0, 2),
  fadeSeconds: spec(0.4, "s", 0.1, 1),
  shortSeconds: spec(2.5, "s", 1, 4),
  veilAlpha: spec(0.85, "alpha", 0, 1),
  slowFrameMs: spec(24, "ms", 17, 60),
  slowFrameCount: spec(10, "frames", 3, 60),
  stallFrameMs: spec(250, "ms", 100, 1000),
  // After a tier drop the new tier needs time to show its real cost (sprites repaint, work is rebuilt), so frames in this window are not judged. Without it a slow machine fell full to minimal in under half a second.
  dropSettleMs: spec(1500, "ms", 0, 5000),
  dprCapDesktop: spec(1.5, "x", 1, 3),
  dprCapMobile: spec(1.25, "x", 1, 2),
  mobileMaxWidth: spec(640, "px", 320, 1024),
  maxCanvasPixels: spec(2_600_000, "px", 500_000, 8_000_000),
  maxCanvases: spec(2, "count", 1, 4),
  budgetJsGzipKB: spec(25, "KB", 5, 100),
  budgetCssKB: spec(6, "KB", 1, 20), // raised from 3 when the opening, blast, debris, charge and finale details landed
  budgetFrameMsDesktop: spec(8, "ms", 2, 16),
  budgetFrameMsPhone: spec(16, "ms", 4, 33),
} as const satisfies Record<string, TuningSpec>;

export type TuningKey = keyof typeof TUNING_SPECS;

export const TUNING = Object.fromEntries(Object.entries(TUNING_SPECS).map(([key, entry]) => [key, entry.value])) as Record<TuningKey, number>;
/* /tuning:FND */

/* tuning:CORE */
const coreSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const CORE_SPECS = {
  pullStartS: coreSpec(1, "s", 0.5, 2),
  pullSeconds: coreSpec(1.3, "s", 0.6, 2.5),
  settleFraction: coreSpec(0.09, "of pull", 0.03, 0.2),
  snapFraction: coreSpec(0.06, "of travel", 0.02, 0.2),
  overshootUnits: coreSpec(1.5, "units", 0, 4),
  explodePlate: coreSpec(24, "units", 8, 40),
  explodeRail: coreSpec(20, "units", 8, 40),
  explodeTooth: coreSpec(30, "units", 8, 40),
  wobbleUnits: coreSpec(0.6, "units", 0, 2),
  wobbleHz: coreSpec(0.3, "Hz", 0.05, 1),
  ledFirstS: coreSpec(1.4, "s", 0.5, 2.5),
  ledStepS: coreSpec(0.114, "s", 0.03, 0.3),
  maxOffscreen: coreSpec(0.25, "of part", 0, 0.5),
} as const satisfies Record<string, TuningSpec>;

export const CORE = Object.fromEntries(Object.entries(CORE_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof CORE_SPECS, number>;
/* /tuning:CORE */

/* tuning:FX */
const fxSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const FX_SPECS = {
  // Fewer, larger pieces than before; most of them come in from beyond the screen edge.
  debrisFull: fxSpec(42, "count", 0, 120),
  debrisLite: fxSpec(18, "count", 0, 60),
  debrisMinimal: fxSpec(8, "count", 0, 30),
  debrisAreaMin: fxSpec(0.6, "of count", 0.3, 1),
  debrisRefArea: fxSpec(921_600, "px", 200_000, 4_000_000),
  offscreenShare: fxSpec(2 / 3, "of shards", 0.5, 0.9),
  holdMinUnits: fxSpec(66, "units", 40, 90),
  enterSeconds: fxSpec(1, "s", 0.5, 1.5),
  pullStartMax: fxSpec(1.45, "s", 1, 1.8),
  pullEndMin: fxSpec(1.8, "s", 1.5, 2.2),
  heroCount: fxSpec(3, "count", 0, 6),
  heroBounce: fxSpec(0.08, "of rim", 0.02, 0.2),
  rimUnits: fxSpec(50, "units", 40, 60),
  sparkPool: fxSpec(40, "count", 8, 80),
  absorbNudge: fxSpec(0.006, "glow", 0, 0.02),
  frozenFps: fxSpec(30, "fps", 15, 60),
  dustRadius: fxSpec(22, "units", 15, 30),
  dustFull: fxSpec(40, "count", 0, 80),
  dustLite: fxSpec(16, "count", 0, 40),
  arcThreshold: fxSpec(0.7, "heat", 0.5, 0.95),
  arcMax: fxSpec(3, "count", 1, 6),
  arcStepS: fxSpec(0.06, "s", 0.03, 0.15),
  dimStartS: fxSpec(3.07, "s", 2.8, 3.19),
  dimAmount: fxSpec(0.3, "alpha", 0, 0.5),
  flashPeak: fxSpec(0.22, "alpha", 0.1, 0.4),
  flashSeconds: fxSpec(0.32, "s", 0.1, 0.5),
  hitStopS: fxSpec(0.08, "s", 0, 0.15),
  hitShakePx: fxSpec(10, "px", 0, 24),
  hitRollDeg: fxSpec(0.5, "deg", 0, 2),
  hitScale: fxSpec(0.035, "scale", 0, 0.08),
  hitSeconds: fxSpec(0.55, "s", 0.2, 1),
  splitSeconds: fxSpec(0.12, "s", 0.05, 0.3),
  splitPx: fxSpec(3.5, "px", 0, 8),
  ringSeconds: fxSpec(0.8, "s", 0.4, 1.4),
  speedLineSeconds: fxSpec(0.2, "s", 0.1, 0.4),
  exhaleLow: fxSpec(0.15, "glow", 0, 0.5),
  exhaleHoldS: fxSpec(0.15, "s", 0.05, 0.4),
  exhaleRest: fxSpec(0.25, "glow", 0.1, 0.6),
  sparkCount: fxSpec(36, "count", 8, 80),
  sparkSeconds: fxSpec(0.5, "s", 0.2, 1),
  emberCount: fxSpec(30, "count", 0, 60),
  emberSeconds: fxSpec(0.6, "s", 0.3, 1.2),
  emberScale: fxSpec(0.4, "of size", 0.2, 0.8),
  backlightFadeFromS: fxSpec(3.5, "s", 3.3, 4.2),
  backlightFadeS: fxSpec(0.8, "s", 0.3, 1.5),
} as const satisfies Record<string, TuningSpec>;

export const FX = Object.fromEntries(Object.entries(FX_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof FX_SPECS, number>;
/* /tuning:FX */

/* tuning:TTL */
const ttlSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const TTL_SPECS = {
  flyFromS: ttlSpec(3.5, "s", 3.3, 4), // start of the wheel's flight; equals LABELS.bullet
  flySeconds: ttlSpec(1.2, "s", 0.8, 1.6),
  flyOvershoot: ttlSpec(0.015, "of travel", 0, 0.04),
  flyLandFraction: ttlSpec(0.82, "of flight", 0.6, 0.95),
  revealFlightShare: ttlSpec(0.6, "of flight", 0.5, 0.8),
  revealAtS: ttlSpec(4.2, "s", 3.8, 4.8),
  revealSeconds: ttlSpec(0.5, "s", 0.2, 1),
  panelRisePx: ttlSpec(18, "px", 0, 40),
  beamFromS: ttlSpec(4.35, "s", 3.8, 5),
  beamSeconds: ttlSpec(0.7, "s", 0.3, 1.2),
  scanFromS: ttlSpec(4.2, "s", 3.8, 5),
  scanSeconds: ttlSpec(0.55, "s", 0.2, 1),
  veilFromS: ttlSpec(3.3, "s", 3.2, 3.6),
  veilSeconds: ttlSpec(0.7, "s", 0.3, 1.2),
  eyebrowFromS: ttlSpec(4.45, "s", 4, 5),
  eyebrowMsPerChar: ttlSpec(14, "ms", 5, 60),
  titleFromS: ttlSpec(4.15, "s", 3.8, 4.8),
  titleSeconds: ttlSpec(1.25, "s", 0.6, 2),
  titleSpread: ttlSpec(0.55, "of duration", 0.3, 0.8),
  shardMorphS: ttlSpec(0.12, "s", 0.05, 0.3),
  weldGlowNear: ttlSpec(14, "px", 4, 30),
  weldGlowFar: ttlSpec(30, "px", 10, 60),
  descDelayS: ttlSpec(0, "s", 0, 0.5),
  descSeconds: ttlSpec(0.35, "s", 0.15, 0.8),
  descRisePx: ttlSpec(12, "px", 0, 30),
  ctaDelayS: ttlSpec(0.05, "s", 0, 0.6), // was 0.25: the finale needs the calm before the ping
  ctaSeconds: ttlSpec(0.3, "s", 0.2, 0.9), // was 0.45
  bracketsFromS: ttlSpec(4.4, "s", 4, 5),
  bracketsSeconds: ttlSpec(0.6, "s", 0.3, 1),
  skipFadeFromS: ttlSpec(5.4, "s", 4.5, 6),
  skipFadeSeconds: ttlSpec(0.3, "s", 0.1, 0.6),
  liveRegionMs: ttlSpec(2500, "ms", 500, 6000),
} as const satisfies Record<string, TuningSpec>;

export const TTL = Object.fromEntries(Object.entries(TTL_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof TTL_SPECS, number>;
/* /tuning:TTL */

/* tuning:SND */
const sndSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const SND_SPECS = {
  master: sndSpec(0.5, "gain", 0.1, 1),
  lookaheadS: sndSpec(0.02, "s", 0.005, 0.06),
  jumpS: sndSpec(0.4, "s", 0.15, 1), // a timeline step bigger than this is a seek, not a frame
  maxOffsetMs: sndSpec(30, "ms", 5, 60),
  muteFadeMs: sndSpec(80, "ms", 10, 300),
  tailMs: sndSpec(1400, "ms", 200, 3000),
  tailFadeMs: sndSpec(300, "ms", 50, 1000),
  voiceCap: sndSpec(20, "count", 4, 24),
  layerVoices: sndSpec(9, "count", 2, 12), // drone, hum, riser, whoosh, prelude sub and whine stay allocated for the whole intro, plus the debris crackle, rattle and its tremolo
  clackPerSecond: sndSpec(24, "count", 4, 48), // runtime cap on clacks started in any second
  clackShardsPerSecond: sndSpec(16, "count", 4, 40), // table cap for debris shards snapping on
  clackPartsPerSecond: sndSpec(8, "count", 2, 24), // table cap for the wheel's own parts landing
  clackDuckDb: sndSpec(2, "dB", 0, 6),
  clackLowHz: sndSpec(70, "Hz", 40, 120), // body of the biggest fragment
  clackHighHz: sndSpec(260, "Hz", 150, 500), // body of the smallest chunk
  clackNoiseHz: sndSpec(2200, "Hz", 800, 5000),
  clackRingMul: sndSpec(9.3, "x", 4, 16),
  hitDip: sndSpec(0.7, "of master", 0.4, 1),
  hitDipS: sndSpec(0.08, "s", 0.02, 0.2),
  duckDb: sndSpec(6, "dB", 0, 12),
  reverbS: sndSpec(1.2, "s", 0.4, 2.5),
  reverbSend: sndSpec(0.35, "gain", 0, 1),
  thumpHz: sndSpec(55, "Hz", 30, 90),
  thumpS: sndSpec(0.22, "s", 0.1, 0.5),
  droneHz: sndSpec(55, "Hz", 30, 110),
  droneDetuneCents: sndSpec(9, "cents", 0, 30),
  droneCutoffHz: sndSpec(180, "Hz", 80, 400),
  droneEndS: sndSpec(5.4, "s", 4.8, 6),
  droneFadeS: sndSpec(0.8, "s", 0.3, 1.5),
  humHz: sndSpec(60, "Hz", 40, 120),
  riserFromS: sndSpec(2.3, "s", 2, 2.6),
  riserToS: sndSpec(3.07, "s", 2.8, 3.19),
  riserLowHz: sndSpec(120, "Hz", 60, 250),
  riserHighHz: sndSpec(900, "Hz", 500, 2000),
  silenceS: sndSpec(0.13, "s", 0.05, 0.25),
  closeS: sndSpec(0.5, "s", 0.2, 1), // the master low-pass closes over this long before the silence
  closeHz: sndSpec(200, "Hz", 100, 800),
  boomFromHz: sndSpec(90, "Hz", 60, 140),
  boomToHz: sndSpec(30, "Hz", 20, 50),
  boomS: sndSpec(0.7, "s", 0.3, 1.2),
  crackS: sndSpec(0.04, "s", 0.01, 0.1),
  whooshFromS: sndSpec(3.5, "s", 3.3, 4), // equals LABELS.bullet
  whooshToS: sndSpec(4.7, "s", 4.2, 5), // equals LABELS.fly
  panReach: sndSpec(1.6, "x", 0.5, 3), // stereo pan per unit of the wheel's offset from centre
  vThump: sndSpec(0.9, "gain", 0, 1.5),
  vDrone: sndSpec(0.32, "gain", 0, 1),
  vHum: sndSpec(0.18, "gain", 0, 1),
  vClack: sndSpec(0.3, "gain", 0, 1),
  vLed: sndSpec(0.17, "gain", 0, 1),
  vRiser: sndSpec(0.34, "gain", 0, 1),
  vBoom: sndSpec(1, "gain", 0, 1.5),
  vWhoosh: sndSpec(0.4, "gain", 0, 1),
  vWeld: sndSpec(0.12, "gain", 0, 1),
  vChime: sndSpec(0.2, "gain", 0, 1),
  vThud: sndSpec(0.3, "gain", 0, 1),
  vClickPanel: sndSpec(0.16, "gain", 0, 1),
  vBeat: sndSpec(0.5, "gain", 0, 1),
  vSub: sndSpec(0.2, "gain", 0, 1),
  vWhine: sndSpec(0.2, "gain", 0, 0.5), // capped: the spin whine never gets louder than this
  vBlast: sndSpec(1, "gain", 0, 1.5),
  vScatter: sndSpec(0.35, "gain", 0, 1),
  subFromHz: sndSpec(40, "Hz", 25, 80),
  subToHz: sndSpec(104, "Hz", 60, 200),
  whineLowHz: sndSpec(140, "Hz", 60, 300),
  whineHighHz: sndSpec(1000, "Hz", 400, 2000),
  whineCutHz: sndSpec(1400, "Hz", 600, 4000),
  preRiserFromS: sndSpec(1, "s", 0.6, 1.5),
  blastDuckDb: sndSpec(6, "dB", 0, 12),
  blastDuckS: sndSpec(1.2, "s", 0.4, 2.5),
  blastRingS: sndSpec(2.4, "s", 1, 4),
} as const satisfies Record<string, TuningSpec>;

export const SND = Object.fromEntries(Object.entries(SND_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof SND_SPECS, number>;
/* /tuning:SND */


/* tuning:DEBRIS */
const debrisSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const DEBRIS_SPECS = {
  megaCount: debrisSpec(3, "count", 0, 3), // hero pieces drawn three times larger, in front of the wheel
  megaScale: debrisSpec(3, "x", 1.5, 4),
  finalScale: debrisSpec(2.6, "x", 1, 3.5), // the last fragment is a hero piece too
  finalGapS: debrisSpec(0.22, "s", 0.1, 0.6), // quiet gap before the last fragment lands
  finalFlashS: debrisSpec(0.14, "s", 0.05, 0.3),
  stickFlashS: debrisSpec(0.034, "s", 0.01, 0.1), // two frames at 60 fps
  recoilPx: debrisSpec(3, "px", 0, 8),
  recoilS: debrisSpec(0.09, "s", 0.03, 0.3),
  notchEvery: debrisSpec(6, "count", 2, 12), // one glow notch per this many attached fragments
  notchGlow: debrisSpec(0.03, "glow", 0, 0.08),
  notchRiseS: debrisSpec(0.12, "s", 0.03, 0.4),
  ghosts: debrisSpec(3, "count", 0, 5),
  ghostStepS: debrisSpec(0.022, "s", 0.01, 0.06),
  ghostMinPx: debrisSpec(5, "px", 1, 30), // slower than this per ghost step and no trail
  shadowReach: debrisSpec(0.9, "of width", 0.2, 2),
  fieldFadeInS: debrisSpec(0.3, "s", 0.1, 0.8),
  fieldFadeOutS: debrisSpec(0.3, "s", 0.1, 0.8),
  // Mechanical props (nuts, bolts, gears, bearings, springs): lib/intro/props.ts. Counted against the shard count of the tier, so they thin out with the screen area like the shards do.
  propShare: debrisSpec(0.9, "of shards", 0, 1.5), // full tier; minimal has none
  propLiteShare: debrisSpec(0.45, "of shards", 0, 1.5),
  propHostShare: debrisSpec(0.7, "of small props", 0, 1), // small fasteners that start riding on a shard and pop off later
  propScale: debrisSpec(1, "x", 0.4, 2.5),
  propHostScale: debrisSpec(0.55, "x", 0.2, 1.2), // a hosted prop is drawn at this fraction of its host's unit
  propKickUnits: debrisSpec(14, "units/s", 0, 60), // extra push when a prop pops off its host
  propNose: debrisSpec(0.7, "of heading", 0, 1), // long props (bolts, springs) lean toward the way they fly
  // Slice 2 of the props (docs/intro-debris-1000-ideas.md, items 401-469, 504-536): motion, contacts, shading.
  propFlip: debrisSpec(0.45, "of long props", 0, 1), // share of long props that flip end over end once (402)
  propMissiles: debrisSpec(3, "count", 0, 8), // long props that fly straight and fast (429)
  propAlign: debrisSpec(0.85, "of the turn", 0, 1), // how far long props turn to point at the core in the last 20% of the pull (420)
  propOvershoot: debrisSpec(1.6, "units", 0, 6), // radial overshoot of the slot, settling in the last 0.15 s (423)
  propBeat: debrisSpec(1.6, "units", 0, 8), // outward shove on each heartbeat (435)
  propBump: debrisSpec(3.2, "units", 0, 12), // height of the first bounce after a prop touches a shard (414, 416)
  propSquash: debrisSpec(0.06, "of size", 0, 0.3), // flattening along the pull as it lands (457)
  propStretch: debrisSpec(0.5, "of size", 0, 1.5), // stretch along the pull in the last 10% (459)
  propPitch: debrisSpec(0.3, "R per turn", 0.1, 0.8), // how far a nut slides along its bolt per turn (469)
  propAvalanche: debrisSpec(7, "count", 0, 16), // 864: a broken race and loose balls that spill together below the wheel (full tier; 0 or under 3 switches it off)
  propHeat: debrisSpec(0.55, "alpha", 0, 1), // warm tint on props close to the core (531)
  propShadow: debrisSpec(0.7, "x of shard shadow", 0, 1.5), // cast shadow of props (536)
  propGlint: debrisSpec(0.6, "alpha", 0, 1), // highlight that slides along bolts as they turn (533)
} as const satisfies Record<string, TuningSpec>;

export const DEBRIS = Object.fromEntries(Object.entries(DEBRIS_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof DEBRIS_SPECS, number>;
/* /tuning:DEBRIS */

/* tuning:CHARGE */
const chargeSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const CHARGE_SPECS = {
  fromS: chargeSpec(2.3, "s", 1, 2.6), // panels, scan, read-outs and dolly start here; equals LABELS.overcharge
  toS: chargeSpec(3.2, "s", 3, 3.2), // equals LABELS.pulse; nothing of the charge runs past it except the fades
  panelStepS: chargeSpec(0.09, "s", 0.04, 0.12),
  panelRampS: chargeSpec(0.08, "s", 0.02, 0.2),
  panelFlashS: chargeSpec(0.25, "s", 0.1, 0.5),
  panelHoldUntilS: chargeSpec(3.3, "s", 3.2, 3.5),
  panelFadeS: chargeSpec(0.3, "s", 0.1, 0.6),
  scanSeconds: chargeSpec(0.9, "s", 0.4, 0.9),
  scanAlpha: chargeSpec(0.55, "alpha", 0.1, 0.8),
  readoutStepS: chargeSpec(0.07, "s", 0.02, 0.15),
  readoutFadeInS: chargeSpec(0.1, "s", 0.03, 0.3),
  readoutFadeOutS: chargeSpec(0.25, "s", 0.1, 0.6),
  readoutHz: chargeSpec(14, "Hz", 4, 30),
  beatFromS: chargeSpec(1, "s", 0.5, 2.3),
  beatSlowS: chargeSpec(1.1, "s", 0.6, 1.5),
  beatFastS: chargeSpec(0.45, "s", 0.3, 0.8),
  beatAmp: chargeSpec(0.08, "scale", 0.02, 0.15),
  starsFromS: chargeSpec(1, "s", 0, 2.3),
  starsStart: chargeSpec(40, "count", 10, 80),
  starsEnd: chargeSpec(160, "count", 80, 160),
  starFadeS: chargeSpec(0.12, "s", 0.03, 0.4),
  starIntroS: chargeSpec(0.6, "s", 0.1, 1.5),
  starParallax: chargeSpec(0.4, "of dolly", 0, 1),
  dolly: chargeSpec(0.12, "of size", 0.05, 0.2),
  swayAmp: chargeSpec(0.004, "of size", 0, 0.01),
  swayHz: chargeSpec(0.31, "Hz", 0.1, 0.8),
  swayInS: chargeSpec(0.3, "s", 0.05, 1),
} as const satisfies Record<string, TuningSpec>;

export const CHARGE = Object.fromEntries(Object.entries(CHARGE_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof CHARGE_SPECS, number>;
/* /tuning:CHARGE */

/* tuning:OPEN */
// The opening's small details (plans/cinematic-intro/v3/50-details.md items 2 to 5, 9 to 12, 14, 15). Times are prelude authoring seconds; one authoring second is about two real seconds in the full cut.
export const OPEN = {
  beatS: 0.26, // one heartbeat of the point (about 0.5 real seconds: the opening is only 2 authoring seconds long)
  beatFirstS: 0.04,
  beatLenS: 0.2,
  beatGlow: 1.1, // extra glow radius at a beat's peak, as a share of the rest radius
  dustCount: 12,
  dustFromS: 0.02,
  dustToS: 0.5,
  streakFromS: 0.38,
  streakToS: 0.72,
  streakAlpha: 0.6,
  vignetteOpen: 0.12, // the vignette opens by this share as the wheel appears
  ghostPerKdps: 0.06, // ghost opacity per 1000 degrees a (real) second
  ghostMax: 0.2,
  boltFadeFrom: 40, // degrees a frame (60 fps) where the ring's bolts start to fade
  boltFadeTo: 56,
  ledBase: 0.55,
  ledFlickerTps: 2.5, // turns a second where the per-turn flicker starts to calm down, so it never flashes more than 3 times a second
  ledCalmTps: 4,
  sparkCount: 24,
  sparkFromShare: 0.6, // sparks fly while the spin is above this share of its peak
  sparkLifeS: 0.17,
  pushIn: 0.03,
} as const;
/* /tuning:OPEN */

/* tuning:BLAST */
const blastSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });
// Details of the blast (items 19 to 24). Durations are real seconds; blast.ts turns them into authoring seconds.
export const BLAST_SPECS = {
  ringS: blastSpec(1.4, "s", 0.5, 3), // the shockwave ring's life
  ringReach: blastSpec(0.7, "x", 0.3, 1.2), // radius where it has faded, as a share of the screen height
  ringAlpha: blastSpec(0.7, "alpha", 0.1, 1), // a thin line, never a screen-sized fill
  chromaPx: blastSpec(6, "px", 0, 12), // red and blue copies of the wheel, apart this far
  chromaS: blastSpec(0.3, "s", 0.1, 0.8),
  hitStopMs: blastSpec(70, "ms", 0, 150), // everything hangs this long at the flash peak
  shardCount: blastSpec(24, "count", 8, 48), // pieces of the decor ring
  thumpScale: blastSpec(0.015, "x", 0, 0.04), // the screen punch, in one frame
  thumpS: blastSpec(0.3, "s", 0.1, 0.8), // and how long it takes to settle
  emberCount: blastSpec(30, "count", 0, 60),
  emberS: blastSpec(2, "s", 0.5, 4),
} as const satisfies Record<string, TuningSpec>;

export const BLAST = Object.fromEntries(Object.entries(BLAST_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof BLAST_SPECS, number>;
/* /tuning:BLAST */

/* tuning:FINALE */
const finSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const FIN_SPECS = {
  starBandPx: finSpec(150, "px", 40, 240), // width of the band behind each shock ring in which the stars are pushed
  starPush: finSpec(0.07, "scale", 0, 0.12), // how far the pushed copy of the stars is scaled out from the wheel
  starAlpha: finSpec(0.9, "alpha", 0, 1), // opacity of the pushed stars at a ring's strongest
  reflAlpha: finSpec(0.3, "alpha", 0, 0.5), // mirror image under the wheel
  reflFromS: finSpec(3.55, "s", 3.4, 3.9),
  reflInS: finSpec(0.25, "s", 0.1, 0.6),
  reflOutFromS: finSpec(4.7, "s", 4.4, 5.1),
  reflOutS: finSpec(0.3, "s", 0.1, 0.6),
  cometMs: finSpec(400, "ms", 200, 800), // real length of the trail, as time behind the wheel
  cometAlpha: finSpec(0.55, "alpha", 0, 0.6), // never above 20% of the screen
  cometHeight: finSpec(0.8, "of wheel", 0.4, 1),
  bracketMs: finSpec(450, "ms", 200, 900), // real time the four corners take to draw themselves
  bracketStaggerMs: finSpec(40, "ms", 0, 120),
  landRingS: finSpec(0.5, "s", 0.2, 1),
  landRingGrow: finSpec(0.5, "of wheel", 0.1, 1),
  landRingAlpha: finSpec(0.7, "alpha", 0, 0.8),
  sparkCount: finSpec(8, "count", 4, 16),
  sparkS: finSpec(0.28, "s", 0.1, 0.5),
  sparkReachPx: finSpec(150, "px", 40, 300),
  calmMs: finSpec(700, "ms", 300, 1500), // real time of stillness before the button's glow ping
} as const satisfies Record<string, TuningSpec>;

export const FIN = Object.fromEntries(Object.entries(FIN_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof FIN_SPECS, number>;
/* /tuning:FINALE */

/* tuning:DEBRISSND */
const dsndSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const DSND_SPECS = {
  thudFrom: dsndSpec(0.62, "of size range", 0.3, 0.95), // fragments at or above this weight (and every hero piece) get the big thud
  tingBelow: dsndSpec(0.22, "of size range", 0.05, 0.5), // fragments below this weight get the tiny ting
  tingMul: dsndSpec(11, "x", 6, 16), // ring pitch of a ting over the body pitch it replaces
  vThudHit: dsndSpec(1, "x clack", 0, 2),
  vTickHit: dsndSpec(0.85, "x clack", 0, 2),
  vTingHit: dsndSpec(0.6, "x clack", 0, 2),
  thudReverb: dsndSpec(0.55, "send", 0, 1), // reverb send of a big landing; the hero slab gets more
  finalReverb: dsndSpec(0.9, "send", 0, 1),
  whooshMin: dsndSpec(0.55, "of size range", 0.2, 1), // pieces at or above this weight (and heroes) get a flyby
  whooshS: dsndSpec(0.3, "s", 0.1, 0.6),
  whooshMax: dsndSpec(7, "count", 0, 16),
  whooshPerSecond: dsndSpec(6, "count", 1, 12),
  vFlyby: dsndSpec(0.16, "gain", 0, 0.5),
  scrapeS: dsndSpec(0.26, "s", 0.1, 0.6),
  vScrape: dsndSpec(0.14, "gain", 0, 0.5),
  tinkMax: dsndSpec(8, "count", 0, 16),
  tinkPerSecond: dsndSpec(5, "count", 1, 10),
  tinkHitPx: dsndSpec(0.55, "of both radii", 0.3, 1),
  vTink: dsndSpec(0.12, "gain", 0, 0.5),
  vCrackle: dsndSpec(0.2, "gain", 0, 0.6),
  crackleHz: dsndSpec(2800, "Hz", 1200, 6000),
  rattleFromS: dsndSpec(1, "s", 0.6, 1.6),
  vRattle: dsndSpec(0.16, "gain", 0, 0.5),
  rattleLowHz: dsndSpec(500, "Hz", 200, 1000),
  rattleHighHz: dsndSpec(2600, "Hz", 1200, 5000),
  rattleRateLow: dsndSpec(14, "Hz", 6, 24),
  rattleRateHigh: dsndSpec(36, "Hz", 20, 60),
  heroDuckDb: dsndSpec(3, "dB", 0, 8), // the other sounds sit this much lower under a mega piece
  finalDuckDb: dsndSpec(5, "dB", 0, 10),
  heroDuckInS: dsndSpec(0.03, "s", 0.01, 0.1),
  heroDuckOutS: dsndSpec(0.35, "s", 0.1, 0.8),
  hitsPerTenth: dsndSpec(7, "count", 2, 12), // no more landings than this inside any tenth of a second
  extrasPerTenth: dsndSpec(3, "count", 1, 6),
  extraPerSecond: dsndSpec(10, "count", 2, 20), // runtime cap on flybys, scrapes and tinks started in any second
  // Slice 3: voices of the mechanical props (docs/intro-debris-1000-ideas.md, items 701-760). Gains are relative to SND.vClack.
  vNut: dsndSpec(0.9, "x clack", 0, 2), // 701 nut tink
  vBolt: dsndSpec(0.8, "x clack", 0, 2), // 702 bolt clatter
  vWasher: dsndSpec(0.7, "x clack", 0, 2), // 704 washer ring-out
  vRatchet: dsndSpec(0.6, "x clack", 0, 2), // 705 gear ratchet clicks
  vGrind: dsndSpec(0.7, "x clack", 0, 2), // 706 gear grind on a bump
  vBall: dsndSpec(0.6, "x clack", 0, 2), // 707 bearing ball rattle
  vSpring: dsndSpec(0.6, "x clack", 0, 2), // 708 spring boing
  vClang: dsndSpec(0.7, "x clack", 0, 2), // 714 plate clang under a mega piece
  vZap: dsndSpec(0.4, "x clack", 0, 2), // 720 electric zap for arcs
  vPop: dsndSpec(0.8, "x clack", 0, 2), // 721 click as a host bolt pops off
  propPerSecond: dsndSpec(26, "count", 2, 40), // 754 prop voices started in any second (full tier); the landings fall in under a second, so this is close to the whole set
  propPerTenth: dsndSpec(4, "count", 1, 8),
  propMax: dsndSpec(34, "count", 0, 80), // 754 most prop cues in one intro (full tier)
  propHeadroom: dsndSpec(3, "voices", 0, 8), // 745, 748 a prop voice never takes the last voices of the cap, so hits and hero pieces always get one
  propSnapMs: dsndSpec(20, "ms", 0, 40), // 741 a prop landing this close to a heartbeat is moved onto it
  propLiteMinGain: dsndSpec(0.5, "gain", 0, 1), // 754 lite keeps only the prop cues at least this loud
  propPitchSpread: dsndSpec(0.12, "of pitch", 0, 0.3), // 756, 757 round-robin pitch steps
  propSizePitch: dsndSpec(0.5, "exponent", 0, 1), // 760 bigger props sound lower: pitch goes with size to this power
} as const satisfies Record<string, TuningSpec>;

export const DSND = Object.fromEntries(Object.entries(DSND_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof DSND_SPECS, number>;
/* /tuning:DEBRISSND */

/* tuning:IMPACT */
const impactSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

// Where a landing hits the wheel and how the wheel answers (points 51, 52, 55 to 60). Lengths are wheel units (100 = the wheel's width); times are authoring seconds.
export const IMPACT_SPECS = {
  bandInner: impactSpec(24, "units", 14, 36), // inner edge of the patch a landing fills
  bandWidth: impactSpec(9, "units", 4, 16),
  bandStep: impactSpec(5, "units", 0, 10), // neighbouring landings sit on staggered rings so patches overlap less
  gapFromS: impactSpec(1, "s", 0.5, 1.5), // the gaps open as the cloud starts to fall
  gapRiseS: impactSpec(0.3, "s", 0.1, 0.8),
  gapFillS: impactSpec(0.16, "s", 0.05, 0.4), // a gap closes this fast once its piece lands
  gapAlpha: impactSpec(0.5, "alpha", 0, 0.8),
  sparkMax: impactSpec(8, "count", 2, 12),
  sparkBigMax: impactSpec(14, "count", 4, 20),
  sparkLifeS: impactSpec(0.3, "s", 0.1, 0.6),
  sparkSpeed: impactSpec(110, "units/s", 30, 200),
  sparkCap: impactSpec(110, "count", 20, 200), // drawn at once
  scratchCount: impactSpec(2, "count", 0, 4),
  scratchLen: impactSpec(11, "units", 4, 20),
  scratchAlpha: impactSpec(0.5, "alpha", 0.1, 0.8),
  scratchFadeFromS: impactSpec(2.9, "s", 2.4, 3.1),
  scratchFadeS: impactSpec(0.25, "s", 0.1, 0.5),
  seamS: impactSpec(0.5, "s", 0.1, 1),
  seamAlpha: impactSpec(0.85, "alpha", 0.2, 1),
  seamPx: impactSpec(1.3, "px", 0.6, 3),
  rivetCount: impactSpec(4, "count", 0, 6),
  rivetS: impactSpec(0.1, "s", 0.04, 0.25),
  chainPx: impactSpec(1, "px", 0, 3), // how far a landing nudges its neighbours
  chainS: impactSpec(0.14, "s", 0.05, 0.4),
  chainSpan: impactSpec(0.7, "rad", 0.2, 1.2),
  dustDots: impactSpec(8, "count", 3, 14),
  dustS: impactSpec(0.4, "s", 0.15, 0.8),
  dustReach: impactSpec(8, "units", 3, 16),
  dustAlpha: impactSpec(0.42, "alpha", 0.05, 0.5),
  dustCap: impactSpec(140, "count", 40, 240),
  shockS: impactSpec(0.42, "s", 0.15, 0.8),
  shockReach: impactSpec(17, "units", 6, 30),
  shockAlpha: impactSpec(0.65, "alpha", 0.1, 0.9),
  spinDeg: impactSpec(0.22, "deg", 0, 0.6), // the wheel's turn for each attachment
  spinMaxDeg: impactSpec(1.2, "deg", 0, 3),
  spinSettleS: impactSpec(0.45, "s", 0.1, 1),
  spinFadeFromS: impactSpec(2.5, "s", 2.3, 3),
  spinFadeS: impactSpec(0.5, "s", 0.2, 0.9),
} as const satisfies Record<string, TuningSpec>;

export const IMPACT = Object.fromEntries(Object.entries(IMPACT_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof IMPACT_SPECS, number>;
/* /tuning:IMPACT */

/* tuning:LIGHT */
const lightSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

// Light, glow and atmosphere around the debris (lib/intro/debrisLight.ts). Times are authoring seconds.
export const LIGHT_SPECS = {
  faceAlpha: lightSpec(0.34, "alpha", 0, 0.6), // 41/44: lit-face overlay on each piece, at its brightest
  rimAlpha: lightSpec(0.55, "alpha", 0, 1), // 43: violet rim on edges facing away from the core
  glintCount: lightSpec(14, "count", 0, 30), // 42: most glints at once
  glintDot: lightSpec(0.9, "dot", 0.7, 0.99), // an edge this well aligned with the core makes a glint
  glintPx: lightSpec(9, "px", 3, 20), // glint star radius
  crackFromHeat: lightSpec(0.12, "heat", 0, 0.5), // 45
  crackToHeat: lightSpec(0.8, "heat", 0.4, 1),
  crackAlpha: lightSpec(0.85, "alpha", 0, 1),
  blastFlashS: lightSpec(0.02, "s", 0.008, 0.06), // 46: about two frames of real time
  blastFlashAlpha: lightSpec(0.7, "alpha", 0, 1),
  haloCount: lightSpec(8, "count", 0, 16), // 49
  haloAlpha: lightSpec(0.4, "alpha", 0, 0.8),
  shadowCount: lightSpec(7, "count", 0, 14), // 50
  shadowAlpha: lightSpec(0.3, "alpha", 0, 0.6),
  shaftCount: lightSpec(8, "count", 0, 14), // 61
  shaftAlpha: lightSpec(0.05, "alpha", 0, 0.12),
  flareAlpha: lightSpec(0.16, "alpha", 0, 0.3), // 62: local ghosts, never full-screen
  shimmerAlpha: lightSpec(0.08, "alpha", 0, 0.2), // 63
  shimmerS: lightSpec(0.9, "s", 0.3, 1.6),
  shadowLines: lightSpec(10, "count", 0, 20), // 64
  streakCount: lightSpec(70, "count", 0, 160), // 65
  streakPx: lightSpec(26, "px", 0, 60),
  vignetteAlpha: lightSpec(0.18, "alpha", 0, 0.2), // 66: dark and at the edges, capped at 20%
  vignetteS: lightSpec(0.3, "s", 0.1, 0.8),
  dofCount: lightSpec(6, "count", 0, 12), // 67
  dofBlurPx: lightSpec(2.6, "px", 0, 6),
  grainAlpha: lightSpec(0.1, "alpha", 0, 0.25), // 68
  grainCount: lightSpec(8, "count", 0, 16),
  fringePx: lightSpec(2.2, "px", 0, 5), // 69
  fogAlpha: lightSpec(0.2, "alpha", 0, 0.2), // 70: dark edges, capped at 20%
  fogUntilS: lightSpec(1.3, "s", 0.5, 2),
  endS: lightSpec(2.85, "s", 2.4, 3.2), // the layers sleep after this
} as const satisfies Record<string, TuningSpec>;

export const LIGHT = Object.fromEntries(Object.entries(LIGHT_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof LIGHT_SPECS, number>;
/* /tuning:LIGHT */

/* tuning:SWARM */
const swarmSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const SWARM_SPECS = {
  targetFull: swarmSpec(210, "count", 42, 260), // 21: total pieces, main set included
  targetLite: swarmSpec(90, "count", 18, 140),
  targetMinimal: swarmSpec(24, "count", 8, 48),
  pieceUnits: swarmSpec(5.5, "units", 2, 10), // radius of an extra at size 1
  sizeMin: swarmSpec(0.25, "x", 0.1, 0.6), // 96: power-law sizes of the extras
  sizeMax: swarmSpec(1.25, "x", 0.8, 2),
  sizeAlpha: swarmSpec(2.3, "exponent", 1.5, 3.5),
  firstLandS: swarmSpec(1.6, "s", 1.4, 1.9), // every extra is absorbed inside this window, before the final fragment's gap
  lastLandS: swarmSpec(2.08, "s", 1.9, 2.2),
  chunkGroupsFull: swarmSpec(3, "count", 0, 6), // 28: panels that break into 5
  chunkGroupsLite: swarmSpec(1, "count", 0, 3),
  chunkRadius: swarmSpec(9, "units", 5, 14),
  chunkSpeed: swarmSpec(1.3, "units/s", 0.4, 3),
  splitEveryFull: swarmSpec(5, "pieces", 3, 12), // 26: one extra in this many splits in two
  splitEveryLite: swarmSpec(8, "pieces", 3, 16),
  splitSpread: swarmSpec(1.5, "radii", 0.5, 3),
  densityStart: swarmSpec(0.2, "of reach", 0, 0.6), // 27: full density inside this share of the way to the edge
  densityFar: swarmSpec(0.25, "share", 0.05, 1),
  dustFull: swarmSpec(300, "count", 0, 600), // 22
  dustLite: swarmSpec(100, "count", 0, 300),
  dustAlpha: swarmSpec(0.5, "alpha", 0.1, 0.8),
  dustDriftPx: swarmSpec(7, "px/s", 0, 20), // 29
  sparksFull: swarmSpec(6, "per tear", 0, 12), // 23
  sparksLite: swarmSpec(3, "per tear", 0, 8),
  sparkSpeed: swarmSpec(48, "units/s", 20, 90),
  sparkLife: swarmSpec(0.38, "s", 0.15, 0.7),
  sparkPool: swarmSpec(160, "count", 40, 400),
  dropFull: swarmSpec(3, "per tear", 0, 6), // 30
  dropLite: swarmSpec(2, "per tear", 0, 4),
  dropGravity: swarmSpec(30, "units/s2", 0, 80),
  smokeFull: swarmSpec(14, "puffs", 0, 30), // 24
  smokeLite: swarmSpec(6, "puffs", 0, 14),
  smokeStepS: swarmSpec(0.045, "s", 0.02, 0.1),
  smokeAlpha: swarmSpec(0.2, "alpha", 0, 0.2),
  farBlobsFull: swarmSpec(14, "count", 0, 30), // 25
  farBlobsLite: swarmSpec(6, "count", 0, 14),
  nearBlobsFull: swarmSpec(5, "count", 0, 12),
  blurAlpha: swarmSpec(0.08, "alpha", 0, 0.2),
  fadeFromS: swarmSpec(2.9, "s", 2.4, 3.2), // dust and blur dissolve through the charge phase
  fadeToS: swarmSpec(3.3, "s", 3, 3.6),
  budgetSlowMs: swarmSpec(22, "ms", 17, 40), // 93
  budgetFastMs: swarmSpec(17.5, "ms", 10, 22),
  budgetMin: swarmSpec(0.35, "share", 0.1, 1),
  // Slice 3: effects on and around the props (docs/intro-debris-1000-ideas.md, items 601-665).
  propSparksFull: swarmSpec(8, "max per contact", 4, 12), // 601: 4 to this many, by the prop's mass
  propSparksLite: swarmSpec(4, "max per contact", 0, 8),
  propSparkSpeed: swarmSpec(52, "units/s", 15, 90),
  propSparkLife: swarmSpec(0.3, "s", 0.1, 0.6),
  propDragSpread: swarmSpec(0.35, "of drag", 0, 0.6), // 611: each spark's own drag
  propTracerEvery: swarmSpec(3, "sparks", 2, 8), // 607: one spark in this many is a long tracer
  propFlakesMax: swarmSpec(6, "per bump", 0, 6), // 642, 643
  propOilEmitters: swarmSpec(2, "count", 0, 4), // 621, 622: popped host bolts that spray amber oil
  propSteamAlpha: swarmSpec(0.22, "alpha", 0, 0.5), // 625
  propSnapDelayS: swarmSpec(0.06, "s", 0.02, 0.15), // 606: the second burst of a pop-off
  propLandFlashS: swarmSpec(0.1, "s", 0.04, 0.2), // 661
  propLandRippleS: swarmSpec(0.26, "s", 0.1, 0.5), // 662
  propGlintS: swarmSpec(0.05, "s", 0.02, 0.1), // 665: the glint before a landing, 3 frames at 60 fps
  propFlashRate: swarmSpec(3, "per s", 1, 3), // 661: strong landing flashes in any second; 3 is the most WCAG 2.3.1 allows
  propArcReach: swarmSpec(26, "units", 8, 50), // 614, 615: props this close can arc to each other
} as const satisfies Record<string, TuningSpec>;

export const SWARM = Object.fromEntries(Object.entries(SWARM_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof SWARM_SPECS, number>;
/* /tuning:SWARM */

/* tuning:RENDER */
const renderSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

// How the debris pieces look (plans/cinematic-intro/v3/100-debris-points.md, points 1-20, 47, 48, 91, 92, 95).
export const RENDER_SPECS = {
  ppuBase: renderSpec(7, "px/unit", 3, 14), // sprite pixels per wheel unit
  ppuBig: renderSpec(12, "px/unit", 4, 20), // mega and final pieces
  ppuLite: renderSpec(4.5, "px/unit", 2.5, 10),
  spriteMaxPx: renderSpec(340, "px", 96, 512), // no sprite is larger than this on a side
  wallMinPx: renderSpec(1.5, "px", 0, 4), // side wall of a piece (fake thickness)
  wallMaxPx: renderSpec(4, "px", 1, 8),
  wallPerSize: renderSpec(0.5, "of size", 0.1, 1),
  shadowAlpha: renderSpec(0.26, "alpha", 0, 0.5), // soft drop shadow cast on what is behind
  shadowPx: renderSpec(7, "px", 0, 20),
  glowCoolS: renderSpec(0.8, "s", 0.2, 2), // a fresh break cools from orange-white to dark in this time
  glowAlpha: renderSpec(0.85, "alpha", 0, 1),
  crumbsPerPiece: renderSpec(3, "count", 0, 6),
  crumbCapFull: renderSpec(150, "count", 0, 400),
  crumbCapLite: renderSpec(36, "count", 0, 150),
  crumbMinPx: renderSpec(1, "px", 0.5, 3),
  crumbMaxPx: renderSpec(4, "px", 1, 8),
  sizeLawFloor: renderSpec(0.8, "x", 0.3, 1), // piece scale = floor + span * u^pow, u uniform: a few huge, many medium, a swarm of small
  sizeLawSpan: renderSpec(1.6, "x", 0, 2),
  sizeLawPow: renderSpec(2.8, "power", 1, 5),
} as const satisfies Record<string, TuningSpec>;

export const RENDER = Object.fromEntries(Object.entries(RENDER_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof RENDER_SPECS, number>;
/* /tuning:RENDER */

/* tuning:MOTION */
const motionSpec = (value: number, unit: string, min: number, max: number): TuningSpec => ({ value, unit, min, max });

export const MOTION_SPECS = {
  freezeS: motionSpec(0.3, "s", 0, 0.6), // the exploded wheel hangs still from 1.0 s before any piece is pulled
  entryDelayS: motionSpec(0.35, "s", 0, 0.6), // staggered entries: most pieces start up to this late
  lateShare: motionSpec(0.15, "of pieces", 0, 0.4), // the very late ones
  lateDelayS: motionSpec(0.65, "s", 0.3, 0.8),
  curveMax: motionSpec(0.55, "rad", 0, 1), // sideways arc of the entry path
  tiltShare: motionSpec(0.7, "of pieces", 0, 1), // pieces that tumble in 3D
  tiltMax: motionSpec(1.3, "rad", 0.3, 1.5),
  tiltFloor: motionSpec(0.14, "of face", 0.05, 0.5), // an edge-on piece never gets thinner than this
  wobbleShare: motionSpec(0.35, "of pieces", 0, 1),
  driftUnits: motionSpec(1.6, "units", 0, 4), // zero-gravity drift while the wheel hangs
  orbiters: motionSpec(6, "count", 0, 12), // overshoot, orbit once, then plunge
  reversers: motionSpec(4, "count", 0, 8), // back up along their own trail
  bouncers: motionSpec(7, "count", 0, 14), // ricochet off the rim like the heroes
  grazers: motionSpec(1, "count", 0, 3), // one piece grazes the lens
  grazeScale: motionSpec(1.7, "x", 0.5, 3),
  waveLock: motionSpec(0.5, "of the gap", 0, 1), // how far the middle wave is pulled onto the heartbeat
  flyArriveS: motionSpec(1.34, "s", 1.1, 1.6), // the flyby hero reaches its place
  flyCrossS: motionSpec(1, "s", 0.8, 1.2), // and crosses the screen centre here, in slow motion
  flySlow: motionSpec(0.18, "of path / s", 0.08, 0.4),
  bumpMax: motionSpec(7, "count", 0, 14),
  bumpUnits: motionSpec(2.6, "units", 0, 6),
  bumpS: motionSpec(0.28, "s", 0.1, 0.6),
  blurShutterS: motionSpec(0.02, "s", 0, 0.06), // motion blur stretches a piece by speed x this
  blurMax: motionSpec(0.9, "of length", 0, 2),
  swayUnits: motionSpec(6, "units", 0, 14), // handheld camera sway, near layers more than far ones
  whooshAlpha: motionSpec(0.34, "alpha", 0, 0.5),
  whooshBlurPx: motionSpec(14, "px", 0, 40),
  finalDimMax: motionSpec(0.2, "alpha", 0, 0.2), // everything else dims while the last piece comes
  finalDimS: motionSpec(0.3, "s", 0.1, 0.6),
  finalTrail: motionSpec(8, "ghosts", 0, 12),
  // Slice 4 camera (docs/intro-debris-1000-ideas.md 680, 681, 692).
  hangShake: motionSpec(0.0005, "of vmin", 0, 0.002), // 680: handheld micro-shake while everything hangs (0.0005 is about 0.4 px at 720 px)
  hangShakeFromS: motionSpec(0.7, "s", 0.3, 1),
  hangShakeToS: motionSpec(1.3, "s", 1.1, 1.6),
  landShake: motionSpec(0.0012, "of vmin", 0, 0.006), // 681: shake of a heavy landing is this x sqrt(mass), the mass capped at landShakeMassMax
  landShakeMassMax: motionSpec(8, "mass", 1, 20),
  landShakeS: motionSpec(0.16, "s", 0.05, 0.4),
  landShakeMinMass: motionSpec(3, "mass", 0.5, 6), // props and shards lighter than this do not shake the camera
  smearGain: motionSpec(2.2, "x", 1, 4), // 692: blur shutter on the first frames after the freeze ends
  smearS: motionSpec(0.12, "s", 0.04, 0.3),
} as const satisfies Record<string, TuningSpec>;

export const MOTION = Object.fromEntries(Object.entries(MOTION_SPECS).map(([key, entry]) => [key, entry.value])) as Record<keyof typeof MOTION_SPECS, number>;
/* /tuning:MOTION */
