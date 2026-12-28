# How to add a prop to the intro debris

Props are the mechanical parts (nuts, bolts, gears, bearings, springs) that fly in with the shards. Everything lives in `lib/intro/`. Rules that never bend: no `Math.random`, `Date.now` or `performance.now` in `lib/intro`; new numbers come from the prop streams (`SEEDS.props`, `SEEDS.propMotion`, `SEEDS.propFx`, read with `hashU(seed, index, salt)`); a prop is gone by `propT1Max()` so the quiet gap before the final slab is never touched.

## The 6 steps

1. **Painter** (`propPaint.ts`). Write `export const myPart: PropPainter = (ctx, o) => { ... }`. The origin is the centre, units are wheel units, `o.R` is the radius, `o.metal` and `o.variant` pick the look, `o.detail` is `"full"` or `"lite"`. Stay inside `o.ext`. A painter that throws only costs that one prop.
2. **Table row** (`props.ts`, `PROP_TYPES`). Add `row("myPart", myPart, size, spin, tier, metals, long, hostable, mass, rest, fastener, roll)`. Pick `tier: "lite"` only if it should appear on weak devices (lite keeps four rows). Then add the id to `BELONGS_TO_WHEEL` (801: a part that does not belong to a wheel is never picked) and, if it is not a fastener, to `FAMILY_OF` so `?props=-family` can switch it off. Appending a row at the end keeps the earlier rows' numbers; inserting in the middle re-pins `tests/intro/props.test.ts`.
3. **Sound** (`audio/propSound.ts`). Map the id to a voice in `VOICE_OF` (`pnut`, `pbolt`, `pwasher`, `pratchet`, `pgrind`, `pball`, `pspring`, `pclang`). Heavier parts use lower voices.
4. **Tier**. Confirm the row appears in the right `PROP_TIERS` pool (`tests/intro/setpieces.test.ts` checks that every pool member belongs to a wheel). Minimal has none by design.
5. **Test**. Open `/?intro=debug&catalogue` and check the silhouette at 1x, 3x and 8x (no "EMPTY?" and no "PAINTER THREW"); run `npx vitest run`. If the pin of the prop table or the first prop cues changes because of your row, re-pin it (`npx vitest run tests/intro/propSound.test.ts -u`) and say why in the PR. The shard golden in `props.test.ts` must NOT change.
6. **Tuning**. Anything you want adjustable goes in `DEBRIS_SPECS` (or `SWARM_SPECS` / `DSND_SPECS`) in `tuning.ts` as `propXxx: debrisSpec(value, "unit", min, max)`; keys starting with `prop` show up in `PROP_SPECS` and in the catalogue.

## Debug tools
- `/?intro=debug` and `__intro.seek(t)`: scrub to any second (authoring seconds, 0 to 6.4; props live between 1.0 and 2.06).
- `/?intro=debug&catalogue`: every prop at 1x/3x/8x on dark and light, with a silhouette check and the tuning group.
- `/?intro=debug&props=-gears,-springs`: switch families off (fasteners, gears, bearings, springs, rings, chain). Ignored without `intro=debug`.
- `window.__introMotion.propType(k)`, `propPose(k)`, `propCount()` read the live set.

## Review checklist
Reads at a glance? Belongs to the wheel? Has a sound? Cheap (one sprite, one `drawImage`)? Deterministic? Gone before the gap?
