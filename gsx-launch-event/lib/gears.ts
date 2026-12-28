export const PLANET_TEETH = 12;
export const TEETH_PER_ITEM = 6;

// A satellite rides the wheel (the carrier) and rolls on the inside of the ring gear.
// Condition for rolling without slipping: (spin - carrier) * planetTeeth = -(ring - carrier) * ringTeeth.
export function satelliteSpin(carrier: number, ring: number, ringTeeth: number, planetTeeth = PLANET_TEETH): number {
  return carrier + ((carrier - ring) * ringTeeth) / planetTeeth;
}

// How many tooth boundaries an angle passed between two frames. Used to fire a spark as pegs pass each other.
export function crossings(from: number, to: number, pitch: number): number {
  return Math.abs(Math.floor(to / pitch) - Math.floor(from / pitch));
}
