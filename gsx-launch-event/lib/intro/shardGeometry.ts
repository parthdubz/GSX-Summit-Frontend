import { mulberry32 } from "./rng";

type P = [number, number];

// The shapes a piece can be cut as. 0 plate or slab (rectangular, snapped edges), 1 splinter (a long taper), 2 triangle,
// 3 L-bracket, 4 C-channel, 5 hollow frame, 6 arc segment cut from the rim ring.
// 7 pentagon chunk, 8 hooked bar, 9 gear-tooth plate, 10 crescent cut from a disc, 11 bar with a bolt-hole notch bitten out of one edge.
export const FORM = { plate: 0, splinter: 1, triangle: 2, bracket: 3, channel: 4, frame: 5, arc: 6, pentagon: 7, hook: 8, tooth: 9, crescent: 10, notched: 11 } as const;

export interface ShardGeo {
  // Fill path: the broken outline, a detached splinter chip and the bolt holes / notches (even-odd).
  fill: string;
  // Stroke path: the same outline and holes plus the cracks.
  stroke: string;
  // Number of straight crack segments (main runs and forks).
  cracks: number;
  // Outline edges as x0, y0, x1, y1, outward normal x, y (six numbers each), for the lit edge facing the core.
  edges: Float32Array;
  // Radius that contains every point (cable stubs included), in wheel units.
  extent: number;
  // Per-piece shading: fill darkness, outline brightness, lit-edge brightness, and a small tint.
  shade: { fill: number; stroke: number; lit: number; tint: [number, number, number] };
  // Shape family (see FORM), bounding box in wheel units and the direction of the long axis in radians.
  form: number;
  w: number;
  h: number;
  axis: number;
  // Edges that are still the original machined edge (x0, y0, x1, y1) and the freshly broken ones, four numbers each. Rivets go on the first, the rough inside band on the second.
  orig: Float32Array;
  broken: Float32Array;
  // Cable stubs: start, control and end point (six numbers each), hanging off a broken edge.
  wires: Float32Array;
  // A fold line across the piece as [angle, offset from the middle], or null.
  fold: [number, number] | null;
  // Rim ring this piece was cut from as [centre x, centre y, radius], arc pieces only.
  ring: [number, number, number] | null;
}

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();
const poly = (pts: P[]) => `M${pts.map((p) => `${f2(p[0])} ${f2(p[1])}`).join("L")}Z`;
const line = (pts: P[]) => `M${pts.map((p) => `${f2(p[0])} ${f2(p[1])}`).join("L")}`;

interface Seg {
  p: P;
  // Whether the segment that starts at this point is still the original machined edge.
  orig: boolean;
}

// Torn teeth: three levels of midpoint displacement along an edge, biased into the piece, so a broken edge looks like a saw.
export function tearEdge(from: P, to: P, amp: number, rnd: () => number, levels = 3): P[] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = dy / len;
  const ny = -dx / len;
  // Offsets along the edge normal at parameter u, filled by repeated halving.
  let level: { u: number; d: number }[] = [
    { u: 0, d: 0 },
    { u: 1, d: 0 },
  ];
  let a = amp;
  for (let l = 0; l < levels; l++) {
    const next: { u: number; d: number }[] = [];
    for (let k = 0; k < level.length - 1; k++) {
      const lo = level[k];
      const hi = level[k + 1];
      next.push(lo, { u: (lo.u + hi.u) / 2, d: (lo.d + hi.d) / 2 + (rnd() * 1.3 - 0.3) * a * (l % 2 ? -1 : 1) });
    }
    next.push(level[level.length - 1]);
    level = next;
    a *= 0.55;
  }
  return level.slice(1, -1).map(({ u, d }) => [from[0] + dx * u - nx * d, from[1] + dy * u - ny * d] as P);
}

// One unique broken piece per shard index, from the seeded generator. kind 0 is a slab, 1 a plate, 2 a thin strip and 3 a small chunk; inside each kind the piece is cut as one of several forms (plates, tapered splinters, triangles, L-brackets, C-channels, hollow frames, arc segments of the rim ring), with torn teeth on the broken edges, chipped bites, branching cracks, bolt holes, cable stubs and a fold line on some.
export function makeGeometry(index: number, kind: number, seed: number): ShardGeo {
  const hash = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  const rnd = mulberry32(hash);
  const frnd = mulberry32((hash ^ 0x5bd1e995) >>> 0);
  const r = (a: number, b: number) => a + (b - a) * rnd();

  const roll = frnd();
  let form: number = FORM.plate;
  if (kind === 0 && roll < 0.3) form = FORM.arc;
  else if (kind === 1) form = roll < 0.16 ? FORM.bracket : roll < 0.28 ? FORM.channel : roll < 0.38 ? FORM.frame : FORM.plate;
  else if (kind === 2 && roll < 0.45) form = FORM.splinter;
  else if (kind === 3 && roll < 0.55) form = FORM.triangle;

  // Newer shapes come from their own stream, so the older rolls above are untouched; they replace a plain plate only.
  const nroll = mulberry32((hash ^ 0xa5a5a5a5) >>> 0)();
  if (form === FORM.plate) {
    if (kind === 0) form = nroll < 0.12 ? FORM.crescent : nroll < 0.22 ? FORM.notched : nroll < 0.32 ? FORM.tooth : form;
    else if (kind === 1) form = nroll < 0.1 ? FORM.pentagon : nroll < 0.2 ? FORM.hook : nroll < 0.32 ? FORM.tooth : nroll < 0.42 ? FORM.notched : form;
    else if (kind === 2) form = nroll < 0.2 ? FORM.hook : form;
    else form = nroll < 0.3 ? FORM.pentagon : form;
  }

  const outline: Seg[] = [];
  let rim = false;
  let ring: [number, number, number] | null = null;
  let frameHole = "";
  let concave = false;

  if (form === FORM.plate) {
    let w: number;
    let h: number;
    if (kind === 0) {
      w = r(15, 25);
      h = r(8, 14);
    } else if (kind === 1) {
      w = r(7, 12);
      h = r(5, 9);
    } else if (kind === 2) {
      w = r(22, 34);
      h = r(1.6, 3.4);
    } else {
      w = r(3, 5.6);
      h = r(2.4, 4.6);
    }
    // Odd chunks and plates sometimes stand on end, so aspect ratios differ from piece to piece.
    if (kind !== 0 && rnd() < 0.3) [w, h] = [h, w];
    const thin = Math.min(w, h);
    const skew = (v: number) => (rnd() - 0.5) * 0.08 * v;
    const corners: P[] = [
      [-w / 2 + skew(w), -h / 2 + skew(h)],
      [w / 2 + skew(w), -h / 2 + skew(h)],
      [w / 2 + skew(w), h / 2 + skew(h)],
      [-w / 2 + skew(w), h / 2 + skew(h)],
    ];
    rim = kind === 0 && index % 2 === 0;
    const bend = rim ? r(0.9, 1.9) : 0;

    // Edge polylines, clockwise from the top-left corner. Each is [start, ...interior, end-less]; the end is the next edge's start.
    const snapped = [rnd() < 0.3, rnd() < 0.55, rnd() < 0.3, rnd() < 0.55];
    if (!snapped.some(Boolean)) snapped[rnd() < 0.5 ? 1 : 3] = true;
    const bites = rnd() < 0.7 ? 1 : 2;
    const biteEdge = Array.from({ length: bites }, () => Math.floor(rnd() * 4));
    const cutCorner = [false, false, false, false];
    let cuts = 0;
    for (let k = 0; k < 4; k++) {
      if (cuts < 2 && rnd() < 0.3) {
        cutCorner[k] = true;
        cuts++;
      }
    }
    if (cuts === 0 && kind !== 3) cutCorner[Math.floor(rnd() * 4)] = true;

    const cornerPts: P[][] = corners.map((c, k) => {
      if (!cutCorner[k]) return [c];
      const prev = corners[(k + 3) % 4];
      const next = corners[(k + 1) % 4];
      const a = r(0.1, 0.3) * thin;
      const b = r(0.1, 0.3) * thin;
      const pa: P = [c[0] + ((prev[0] - c[0]) / Math.hypot(prev[0] - c[0], prev[1] - c[1])) * a, c[1] + ((prev[1] - c[1]) / Math.hypot(prev[0] - c[0], prev[1] - c[1])) * a];
      const pb: P = [c[0] + ((next[0] - c[0]) / Math.hypot(next[0] - c[0], next[1] - c[1])) * b, c[1] + ((next[1] - c[1]) / Math.hypot(next[0] - c[0], next[1] - c[1])) * b];
      const mid: P = rnd() < 0.5 ? [(pa[0] + pb[0]) / 2 + (c[0] - (pa[0] + pb[0]) / 2) * -0.25, (pa[1] + pb[1]) / 2 + (c[1] - (pa[1] + pb[1]) / 2) * -0.25] : [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
      return rnd() < 0.25 ? [pa, mid, pb] : [pa, pb];
    });
    for (let e = 0; e < 4; e++) {
      const cs = cornerPts[e];
      const intact = !snapped[e] && !biteEdge.includes(e);
      // A cut corner is a fresh break; the straight run after it is the original edge only if nothing broke it.
      cs.forEach((p, k) => outline.push({ p, orig: k === cs.length - 1 ? intact : false }));
      const from = cs[cs.length - 1];
      const to = cornerPts[(e + 1) % 4][0];
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const len = Math.hypot(dx, dy);
      if (len < 0.8) continue;
      const nx = dy / len;
      const ny = -dx / len;
      const jag: P[] = [];
      if (rim && (e === 0 || e === 2)) {
        const steps = 5;
        for (let s = 1; s < steps; s++) {
          const u = s / steps;
          jag.push([from[0] + dx * u, from[1] + dy * u - bend * (1 - (2 * u - 1) ** 2)]);
        }
      }
      if (snapped[e]) {
        if (rnd() < 0.6 && len > 3) {
          jag.push(...tearEdge(from, to, Math.min(len * 0.12, (0.12 + rnd() * 0.16) * thin + 0.3) * (kind === 2 && (e === 0 || e === 2) ? 0.5 : 1), rnd));
        } else {
          const n = 2 + Math.floor(rnd() * 2);
          for (let s = 1; s <= n; s++) {
            const u = (s + (rnd() - 0.5) * 0.5) / (n + 1);
            const depth = r(-0.03, 0.15) * thin * (kind === 2 && (e === 0 || e === 2) ? 0.5 : 1);
            jag.push([from[0] + dx * u - nx * depth, from[1] + dy * u - ny * depth]);
          }
        }
      }
      for (const b of biteEdge) {
        if (b !== e || len < 2.5) continue;
        const u = r(0.2, 0.75);
        const wid = Math.min(len * 0.25, r(0.12, 0.28) * thin + 0.4);
        const depth = r(0.12, 0.26) * thin + 0.15;
        const lean = (rnd() - 0.5) * wid;
        const ux = dx / len;
        const uy = dy / len;
        const c0: P = [from[0] + dx * u, from[1] + dy * u];
        jag.push([c0[0], c0[1]], [c0[0] - nx * depth + ux * lean, c0[1] - ny * depth + uy * lean], [c0[0] + ux * wid, c0[1] + uy * wid]);
      }
      // Keep the polyline ordered along the edge.
      jag.sort((p, q) => (p[0] - from[0]) * dx + (p[1] - from[1]) * dy - ((q[0] - from[0]) * dx + (q[1] - from[1]) * dy));
      // The bowed rim edge is still machined metal; torn and bitten ones are not.
      for (const p of jag) outline.push({ p, orig: intact });
    }
  } else {
    // Forms that start from a base polygon: each base edge is either still original or torn open.
    const base: P[] = [];
    let origEdge: boolean[] = [];
    let thick = 2;
    if (form === FORM.splinter) {
      const w = r(22, 34);
      const h = r(1.6, 3.4);
      base.push([-w / 2, -h / 2], [w * 0.12, -h * 0.34], [w / 2, r(-0.2, 0.2) * h], [w * 0.12, h * 0.34], [-w / 2, h / 2]);
      origEdge = [false, false, false, false, rnd() < 0.5];
      thick = h;
    } else if (form === FORM.triangle) {
      const s = r(3.6, 6);
      const a0 = r(0, Math.PI * 2);
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k * Math.PI * 2) / 3 + (rnd() - 0.5) * 0.7;
        const rad = s * r(0.75, 1.15);
        base.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      origEdge = [rnd() < 0.5, false, false];
      thick = s * 0.7;
    } else if (form === FORM.bracket) {
      const aw = r(7, 12);
      const ah = r(6, 10);
      const t = r(1.4, 2.4);
      base.push([0, 0], [aw, 0], [aw, t], [t, t], [t, ah], [0, ah]);
      origEdge = [true, false, true, true, false, true];
      thick = t;
      concave = true;
    } else if (form === FORM.channel) {
      const w = r(8, 13);
      const h = r(6, 9);
      const t = r(1.3, 2.2);
      base.push([0, 0], [w, 0], [w, h], [0, h], [0, h - t], [w - t, h - t], [w - t, t], [0, t]);
      origEdge = [true, rnd() < 0.5, true, true, true, true, true, true];
      thick = t;
      concave = true;
    } else if (form === FORM.frame) {
      const w = r(8.5, 12.5);
      const h = r(6, 9.5);
      const t = r(1.4, 2.4);
      base.push([-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]);
      origEdge = [rnd() < 0.5, false, rnd() < 0.5, false];
      thick = t;
      const inner: P[] = [
        [-w / 2 + t, -h / 2 + t],
        [-w / 2 + t, h / 2 - t],
        [w / 2 - t * r(0.9, 1.4), h / 2 - t],
        [w / 2 - t * r(0.9, 1.4), -h / 2 + t],
      ];
      frameHole = poly(inner);
    } else if (form === FORM.pentagon) {
      const s = kind === 3 ? r(3.2, 5.2) : r(6, 9);
      const a0 = r(0, Math.PI * 2);
      for (let k = 0; k < 5; k++) {
        const a = a0 + (k * Math.PI * 2) / 5 + (rnd() - 0.5) * 0.6;
        const rad = s * r(0.7, 1.15);
        base.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      origEdge = [rnd() < 0.4, false, false, rnd() < 0.3, false];
      thick = s * 0.8;
    } else if (form === FORM.hook) {
      const L = r(14, 22);
      const t = r(1.8, 3);
      const hh = r(3, 5);
      base.push([0, 0], [L - t, 0], [L - t, -hh], [L, -hh * r(0.8, 1)], [L, t], [0, t]);
      origEdge = [true, true, false, true, true, false];
      thick = t;
      concave = true;
    } else if (form === FORM.tooth) {
      const a = r(2, 4);
      const d = r(0.8, 1.4);
      const tw = r(1.8, 3);
      const th = r(2.5, 4);
      const W = a + 2 * d + tw + r(2, 4);
      const hgt = r(5, 8);
      base.push([0, 0], [a, 0], [a + d, -th], [a + d + tw, -th], [a + 2 * d + tw, 0], [W, 0], [W, hgt], [0, hgt]);
      origEdge = [true, true, true, true, true, false, false, false];
      thick = Math.min(hgt, th + 1);
      concave = true;
    } else if (form === FORM.crescent) {
      const R = r(6, 9);
      const span = r(1.5, 2.1);
      const tmax = r(0.3, 0.45);
      const steps = 8;
      for (let s = 0; s <= steps; s++) {
        const a = -span + (2 * span * s) / steps;
        base.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      for (let s = steps - 1; s >= 1; s--) {
        const a = -span + (2 * span * s) / steps;
        const rr = R * (1 - tmax * Math.cos((a / span) * (Math.PI / 2)));
        base.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      origEdge = base.map((_, k) => k < steps);
      thick = R * tmax;
      concave = true;
    } else if (form === FORM.notched) {
      const w = r(11, 18);
      const h = r(5, 8);
      const nx0 = w * r(0.3, 0.5);
      const nw = r(1.6, 2.6);
      const nh = r(1.8, 3);
      base.push([0, 0], [nx0, 0], [nx0, nh], [nx0 + nw, nh], [nx0 + nw, 0], [w, 0], [w, h], [0, h]);
      origEdge = [true, true, true, true, true, false, rnd() < 0.5, false];
      thick = h * 0.6;
      concave = true;
    } else {
      // Arc segment cut from the rim ring: an annular sector whose two radial ends are torn.
      const R = r(11, 15);
      const band = r(1.3, 2.6);
      const span = r(14, 24) / R;
      const steps = 7;
      for (let s = 0; s <= steps; s++) {
        const a = -span / 2 + (span * s) / steps;
        base.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      for (let s = steps; s >= 0; s--) {
        const a = -span / 2 + (span * s) / steps;
        base.push([Math.cos(a) * (R - band), Math.sin(a) * (R - band)]);
      }
      origEdge = base.map((_, k) => (k < steps ? true : k === steps ? false : k < steps * 2 + 1 ? true : false));
      thick = band;
      concave = true;
      ring = [0, 0, R - band / 2];
      rim = true;
    }
    // Centre the piece so it spins about its middle (the ring centre moves with it).
    let mx = 0;
    let my = 0;
    for (const p of base) {
      mx += p[0];
      my += p[1];
    }
    mx /= base.length;
    my /= base.length;
    for (const p of base) {
      p[0] -= mx;
      p[1] -= my;
    }
    if (ring) ring = [ring[0] - mx, ring[1] - my, ring[2]];
    for (let e = 0; e < base.length; e++) {
      const a = base[e];
      const b = base[(e + 1) % base.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (origEdge[e] || len < 2.2) {
        outline.push({ p: a, orig: origEdge[e] });
        continue;
      }
      outline.push({ p: a, orig: false });
      for (const p of tearEdge(a, b, Math.min(len * 0.14, (0.14 + rnd() * 0.2) * thick + 0.25), rnd)) outline.push({ p, orig: false });
    }
  }

  const pts = outline.map((s) => s.p);
  let bx0 = Infinity;
  let bx1 = -Infinity;
  let by0 = Infinity;
  let by1 = -Infinity;
  for (const p of pts) {
    bx0 = Math.min(bx0, p[0]);
    bx1 = Math.max(bx1, p[0]);
    by0 = Math.min(by0, p[1]);
    by1 = Math.max(by1, p[1]);
  }
  const w = bx1 - bx0;
  const h = by1 - by0;
  const thin = Math.min(w, h);

  // Outline edges with outward normals (clockwise on screen).
  const edgeList: number[] = [];
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
  }
  cx /= pts.length;
  cy /= pts.length;
  const perim: { a: P; b: P; len: number; nx: number; ny: number; orig: boolean }[] = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.15) continue;
    let nx = (b[1] - a[1]) / len;
    let ny = -(b[0] - a[0]) / len;
    // Make sure the normal points away from the middle even if the outline wound the other way. Concave forms use the local winding instead (their middle can lie outside the metal).
    if (!concave && nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    perim.push({ a, b, len, nx, ny, orig: outline[k].orig });
    edgeList.push(a[0], a[1], b[0], b[1], nx, ny);
  }
  if (concave) {
    // Winding sign from the signed area, so every normal points out of the metal.
    let area = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    // Local normal (dy, -dx) points out for a clockwise-on-screen outline, which has positive area in a y-down frame.
    if (area < 0) {
      for (let k = 0; k < perim.length; k++) {
        perim[k].nx = -perim[k].nx;
        perim[k].ny = -perim[k].ny;
        edgeList[k * 6 + 4] = perim[k].nx;
        edgeList[k * 6 + 5] = perim[k].ny;
      }
    }
  }
  const total = perim.reduce((s, e) => s + e.len, 0);
  const onEdge = (edge: number, u: number): P => {
    const e = perim[edge % perim.length];
    return [e.a[0] + (e.b[0] - e.a[0]) * u, e.a[1] + (e.b[1] - e.a[1]) * u];
  };
  const edgeAt = (share: number) => {
    let acc = 0;
    for (let k = 0; k < perim.length; k++) {
      acc += perim[k].len / total;
      if (share <= acc) return k;
    }
    return perim.length - 1;
  };

  let fill = poly(pts);
  if (frameHole) fill += frameHole;
  let stroke = fill;
  let extent = 0;
  for (const p of pts) extent = Math.max(extent, Math.hypot(p[0], p[1]));

  // Detached splinter chip beside a long edge.
  if (rnd() < 0.45) {
    const e = perim[edgeAt(rnd())];
    const m: P = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    const gap = r(0.5, 1.1);
    const s = r(0.25, 0.5) * thin + 0.5;
    const ox = m[0] + e.nx * (gap + s * 0.6);
    const oy = m[1] + e.ny * (gap + s * 0.6);
    const tx = -e.ny;
    const ty = e.nx;
    const chip: P[] = [
      [ox + tx * s * r(0.8, 1.4), oy + ty * s * r(0.8, 1.4) - e.ny * 0],
      [ox + e.nx * s * r(0.5, 1.2), oy + e.ny * s * r(0.5, 1.2)],
      [ox - tx * s * r(0.5, 1.2), oy - ty * s * r(0.5, 1.2)],
      [ox - e.nx * s * 0.3, oy - e.ny * s * 0.3],
    ];
    const d = poly(chip);
    fill += d;
    stroke += d;
    for (const p of chip) extent = Math.max(extent, Math.hypot(p[0], p[1]));
  }

  // Bolt holes and notches, cut out with the even-odd rule. Only on plain plates, where a hole cannot land outside the metal.
  const holeRoll = rnd();
  const holes = form !== FORM.plate || kind === 3 ? 0 : holeRoll < 0.3 ? 0 : holeRoll < 0.72 ? 1 : 2;
  const centres: P[] = [];
  for (let k = 0; k < holes; k++) {
    const rad = Math.min(r(0.45, 0.95), thin * 0.16);
    if (rad < 0.3) continue;
    const spanX = Math.max(0, w / 2 - rad * 2.6 - thin * 0.1);
    const spanY = Math.max(0, h / 2 - rad * 2.6 - thin * 0.1);
    const hx = (k === 0 ? 1 : -1) * r(0.1, 1) * spanX * (k === 0 ? (rnd() < 0.5 ? -1 : 1) : 1);
    const hy = (rnd() - 0.5) * 2 * spanY;
    if (centres.some((c) => Math.hypot(c[0] - hx, c[1] - hy) < rad * 4)) continue;
    centres.push([hx, hy]);
    let d: string;
    if (rnd() < 0.6) d = `M${f2(hx + rad)} ${f2(hy)}A${f2(rad)} ${f2(rad)} 0 1 0 ${f2(hx - rad)} ${f2(hy)}A${f2(rad)} ${f2(rad)} 0 1 0 ${f2(hx + rad)} ${f2(hy)}Z`;
    else {
      const ang = r(0, Math.PI);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const hw = rad * r(0.9, 1.4);
      const hh = rad * r(0.5, 1.1);
      const q: P[] = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ].map(([x, y]) => [hx + x * ca - y * sa, hy + x * sa + y * ca] as P);
      d = poly(q);
    }
    fill += d;
    stroke += d;
  }

  // Cracks: two to four, each a hairline run of two or more straight segments; some fork, some run edge to edge. Thin or concave forms get short cracks that stay inside the metal.
  const crackCount = 2 + Math.floor(rnd() * 3);
  let segments = 0;
  const scale = Math.sqrt(Math.max(w * h, 1));
  let crackD = "";
  const shortOnly = concave || form === FORM.frame || form === FORM.triangle || form === FORM.pentagon;
  for (let k = 0; k < crackCount; k++) {
    if (shortOnly) {
      const e = perim[edgeAt(rnd())];
      const s = onEdge(perim.indexOf(e), r(0.2, 0.8));
      const L = r(0.5, 0.95) * Math.min(thin, 3);
      const tx = -e.ny;
      const ty = e.nx;
      const mid: P = [s[0] - e.nx * L * 0.5 + tx * (rnd() - 0.5) * 0.6, s[1] - e.ny * L * 0.5 + ty * (rnd() - 0.5) * 0.6];
      const tip: P = [s[0] - e.nx * L + tx * (rnd() - 0.5) * 0.8, s[1] - e.ny * L + ty * (rnd() - 0.5) * 0.8];
      crackD += line([s, mid, tip]);
      segments += 2;
      continue;
    }
    const through = rnd() < 0.5;
    const eA = kind === 2 ? (rnd() < 0.5 ? 0 : 2) : edgeAt(rnd());
    const start = onEdge(eA, r(0.15, 0.85));
    let end: P;
    if (through) {
      let eB = kind === 2 ? (eA === 0 ? 2 : 0) : edgeAt(rnd());
      if (eB === eA) eB = (eB + 2) % perim.length;
      end = onEdge(eB, r(0.15, 0.85));
    } else {
      const reach = r(0.35, 0.75);
      end = [start[0] + (-start[0] * reach) + (rnd() - 0.5) * thin * 0.4, start[1] + (-start[1] * reach) + (rnd() - 0.5) * thin * 0.4];
    }
    const run: P[] = [start];
    const bends = 1 + Math.floor(rnd() * 3);
    const ddx = end[0] - start[0];
    const ddy = end[1] - start[1];
    const dlen = Math.hypot(ddx, ddy) || 1;
    for (let b = 1; b <= bends; b++) {
      const u = (b + (rnd() - 0.5) * 0.4) / (bends + 1);
      const off = (rnd() - 0.5) * 0.3 * Math.min(dlen, scale);
      const px = start[0] + ddx * u + (-ddy / dlen) * off;
      const py = start[1] + ddy * u + (ddx / dlen) * off;
      run.push([px * 0.94, py * 0.94]);
    }
    run.push(end);
    crackD += line(run);
    segments += run.length - 1;
    if (rnd() < 0.55 && run.length > 2) {
      const from = run[1 + Math.floor(rnd() * (run.length - 2))];
      const dir = Math.atan2(ddy, ddx) + (rnd() < 0.5 ? -1 : 1) * r(0.5, 1.1);
      const L = r(0.15, 0.35) * scale;
      const mid: P = [from[0] + Math.cos(dir) * L * 0.55 + (rnd() - 0.5) * 0.3, from[1] + Math.sin(dir) * L * 0.55 + (rnd() - 0.5) * 0.3];
      const tip: P = [mid[0] + Math.cos(dir + (rnd() - 0.5) * 0.9) * L * 0.5, mid[1] + Math.sin(dir + (rnd() - 0.5) * 0.9) * L * 0.5];
      crackD += line([from, mid, tip]);
      segments += 2;
    }
  }
  stroke += crackD;

  // Cable stubs hanging off a broken edge, on about a quarter of the pieces.
  const wires: number[] = [];
  if (rnd() < 0.26 && perim.length) {
    const count = 1 + Math.floor(rnd() * 3);
    const brokenIdx = perim.map((e, k) => (e.orig ? -1 : k)).filter((k) => k >= 0);
    for (let k = 0; k < count; k++) {
      const pool = brokenIdx.length ? brokenIdx : perim.map((_, i) => i);
      const e = perim[pool[Math.floor(rnd() * pool.length)]];
      const u = r(0.2, 0.8);
      const p0: P = [e.a[0] + (e.b[0] - e.a[0]) * u, e.a[1] + (e.b[1] - e.a[1]) * u];
      const L = r(1.6, 3.2);
      const tx = -e.ny;
      const ty = e.nx;
      const p1: P = [p0[0] + e.nx * L * 0.5 + tx * r(-1, 1) * L * 0.4, p0[1] + e.ny * L * 0.5 + ty * r(-1, 1) * L * 0.4];
      const p2: P = [p0[0] + e.nx * L + tx * r(-1, 1) * L * 0.5, p0[1] + e.ny * L + ty * r(-1, 1) * L * 0.5];
      wires.push(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]);
      extent = Math.max(extent, Math.hypot(p2[0], p2[1]));
    }
  }

  // A fold line on some plates and slabs: the piece was bent along it.
  const fold: [number, number] | null = (form === FORM.plate || form === FORM.channel) && kind <= 1 && rnd() < 0.24 ? [r(0, Math.PI), r(-0.2, 0.2) * thin] : null;

  const orig: number[] = [];
  const broken: number[] = [];
  for (const e of perim) (e.orig ? orig : broken).push(e.a[0], e.a[1], e.b[0], e.b[1]);

  return {
    fill,
    stroke,
    cracks: segments,
    edges: new Float32Array(edgeList),
    extent,
    shade: { fill: r(0.55, 1.4), stroke: r(0.72, 1.2), lit: r(0.8, 1.15), tint: [r(-16, 16), r(-8, 8), r(-16, 16)] },
    form,
    w,
    h,
    axis: form === FORM.arc ? Math.PI / 2 : w >= h ? 0 : Math.PI / 2,
    orig: new Float32Array(orig),
    broken: new Float32Array(broken),
    wires: new Float32Array(wires),
    fold,
    ring,
  };
}
