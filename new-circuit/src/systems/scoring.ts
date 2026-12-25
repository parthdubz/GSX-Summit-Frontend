export const BASE_POINTS = 500;
export const TIME_BONUS_PER_SECOND = 5;
export const MAX_EFFICIENCY_BONUS = 300;
export const HINT_PENALTY = 75;

export interface ScoreInput {
  secondsLeft: number;
  rotations: number;
  par: number;
  hintsUsed: number;
}

export interface ScoreBreakdown {
  base: number;
  timeBonus: number;
  efficiencyBonus: number;
  hintPenalty: number;
  total: number;
  /** 0..1, par / rotations (1 = as few clicks as the known solution). */
  efficiency: number;
}

/** Score = Base + Time bonus + Efficiency bonus (minus a small penalty per hint). */
export function scoreRound(i: ScoreInput): ScoreBreakdown {
  const efficiency = i.rotations <= 0 ? 1 : Math.max(0, Math.min(1, i.par / i.rotations));
  const base = BASE_POINTS;
  const timeBonus = Math.max(0, Math.floor(i.secondsLeft)) * TIME_BONUS_PER_SECOND;
  const efficiencyBonus = Math.round(MAX_EFFICIENCY_BONUS * efficiency);
  const hintPenalty = i.hintsUsed * HINT_PENALTY;
  return { base, timeBonus, efficiencyBonus, hintPenalty, efficiency, total: Math.max(0, base + timeBonus + efficiencyBonus - hintPenalty) };
}
