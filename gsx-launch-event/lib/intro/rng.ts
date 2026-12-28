export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SEEDS = { fieldLines: 0xf1e1d, debris: 0xdeb415, crown: 0xc40e, props: 0x9709a1, propMotion: 0x970b3d, propFx: 0x970fe5 } as const;
