import { ramp } from "../camera";
import { PRE, spinSpeed } from "../prelude";
import { PRELUDE_S, SND } from "../tuning";
import type { Cue } from "./schedule";

// The opening's sound as data and pure functions of prelude seconds u (0 to PRELUDE_S); main second 0 is at u = PRELUDE_S.
export const PRELUDE_CUES: readonly Cue[] = [
  { t: PRE.blastAt, name: "blast", gain: 1, arg: 0 },
  { t: PRE.blastAt + 0.02, name: "scatter", gain: 1, arg: 0 },
];

const PEAK_SPEED = spinSpeed(PRE.blastAt);
const dbToGain = (db: number) => 10 ** (-db / 20);

export interface PreludeBed {
  sub: number;
  subHz: number;
  whine: number;
  whineHz: number;
  riser: number;
  riserHz: number;
  riserCut: number;
  duck: number;
}

// Layers of the opening: a quiet rising sub for the point of light, a whine whose pitch follows the wheel's spin (capped, low-passed), a riser into the blast, and a 6 dB duck on the others under the blast.
export function preludeBedAt(u: number): PreludeBed {
  const speed = Math.min(1, Math.max(0, spinSpeed(u) / PEAK_SPEED));
  const sx = ramp(u, 0, 0.5);
  const r = ramp(u, SND.preRiserFromS, PRE.blastAt);
  const inRiser = u >= SND.preRiserFromS && u < PRE.blastAt ? 1 : 0;
  const under = u >= PRE.blastAt && u < PRE.blastAt + SND.blastDuckS ? dbToGain(SND.blastDuckDb) : 1;
  return {
    sub: (1 - ramp(u, 1.0, 1.5)) * Math.min(1, ramp(u, 0, PRE.dotIn) * 1.2) * (0.4 + 0.6 * sx),
    subHz: SND.subFromHz * (SND.subToHz / SND.subFromHz) ** sx,
    whine: speed ** 0.8,
    whineHz: SND.whineLowHz * (SND.whineHighHz / SND.whineLowHz) ** (speed ** 1.2),
    riser: inRiser * Math.min(1, r * 5) * (0.2 + 0.8 * r * r),
    riserHz: 150 * 8 ** r,
    riserCut: 500 * 12 ** r,
    duck: under,
  };
}

export const PRELUDE_END_S = PRELUDE_S;
