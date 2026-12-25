import { Board, makeTile, Tile, TileType, N, E, S, W } from '../src/engine/circuit';

export const P = { N, E, S, W };

/** Build a board from rows of tokens: type letters with optional rotation digits, e.g. "s1 c0 .". */
export function board(rows: string[][], opts: { destinations?: number[] } = {}): Board {
  const height = rows.length;
  const width = rows[0].length;
  const tiles: Tile[] = [];
  let source = -1;
  const destinations: number[] = [];
  rows.forEach((row, y) => row.forEach((tok, x) => {
    const i = y * width + x;
    tiles.push(parse(tok));
    if (tok.startsWith('S')) source = i;
    if (tok.startsWith('D')) destinations.push(i);
  }));
  return { seed: 1, width, height, tiles, source, destinations: opts.destinations ?? destinations };
}

const TYPES: Record<string, TileType> = { s: 'straight', c: 'corner', t: 'tee', x: 'cross', e: 'dead-end', '.': 'empty' };
const PORT: Record<string, number> = { N, E, S, W };

/**
 * Tokens: "S>E" source port E; "D>W" destination port W; "c1" corner rotation 1;
 * suffix "L" locks; "!E" marks base port E as broken (e.g. "t0!E").
 */
export function parse(tok: string): Tile {
  if (tok.startsWith('S>')) return makeTile('source', 0, { base: PORT[tok[2]] });
  if (tok.startsWith('D>')) return makeTile('destination', 0, { base: PORT[tok[2]] });
  const type = TYPES[tok[0]];
  const rot = tok.length > 1 && /\d/.test(tok[1]) ? Number(tok[1]) : 0;
  const locked = tok.includes('L');
  const bang = tok.indexOf('!');
  const broken = bang >= 0 ? PORT[tok[bang + 1]] : 0;
  return makeTile(type, rot, { locked, broken });
}
