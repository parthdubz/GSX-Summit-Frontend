# Cinematic intro: architecture, rendering, performance and tuning

This is the one place that explains how the intro is built, how the debris and mechanical props are drawn, what it costs, and what to change next. The earlier notes still stand for their own topics: [intro-props-howto.md](intro-props-howto.md) (adding a prop type) and [intro-debris-1000-ideas.md](intro-debris-1000-ideas.md) (the idea list and what each build slice delivered).

Numbers below were measured in the Browser pane of the desktop app on a Windows machine, which is slow and noisy. Treat them as relative, not as your users' frame rates.

## 1. What plays, and when

The intro is opt-in by URL: `?intro=on` plays it, `?intro=debug` pauses it for scrubbing, anything else leaves the page untouched. `lib/intro/introState.ts` decides the mode, in this order:

| Condition | Mode |
|---|---|
| intro switched off, or a deep link (`#section`) | `skip` |
| already played this session (sessionStorage `gsx:intro:v1`) | `skip` |
| reduced motion or save-data | `fade` (plain fade, no debris) |
| otherwise | `full` |

Two content levels by URL: `?intro=on` plays the **lite** intro (starts on the lite tier, see section 5; the governor may still step it down), and `?intro=on&full` plays the **max** intro: it ignores the session and visited flags and pins the quality tier at full. Reduced motion and save-data still win over both (`introStartTier` in `quality.ts`).

Only `full` mounts the debris canvases (`components/intro/IntroStage.tsx`). There is no returning-visitor short cut any more: the old `visited` flag (`gsx:intro:visited:v1`) was removed, so a repeat `?intro=on` plays the same debris intro (on the lite tier) as a first visit. The `short` mode still exists in the timeline code but nothing selects it. If the debris is missing, the usual causes are the once-per-session flag (use `&full` or clear sessionStorage), reduced motion or save-data (plain fade), or a tier drop.

## 2. How the debris is rendered

Everything is plain 2D canvas. No server step exists; nothing is fetched or stored.

1. **Sprites, painted once.** Each shard (`shardSprite.ts`, `shardGeometry.ts`) and each prop (`props.ts` painters in `propPaint.ts`) is painted once into a small off-screen canvas.
2. **Motion is a pure function of seed and time.** `shardAt(...)` in `debris.ts` and `propState(...)` in `props.ts` return a pose from a fixed seed and the timeline time. No `Math.random`, `Date.now` or `performance.now` is allowed in `lib/intro` (a test enforces it). Scrubbing to the same time always draws the same frame.
3. **One `drawImage` per piece per frame.** Each piece is stamped onto a full-screen canvas. There are about seven such canvases (back, swarm-back, front, swarm-front, impact, and two more) plus one small one. Shards at the front draw on the front canvases, those behind the wheel on the back ones.
4. **Layers on top of the sprites:** contact sparks, arcs, oil and steam puffs, flakes, landing flash and ripple (`propFx.ts`, `swarmFx.ts`, `fx.ts`), shading and heat tint (`debrisLight.ts`, `propLight.ts`), the GSX nameplate on the final slab (`nameplate.ts`).
5. **Props use their own random streams** (`SEEDS.props`, `propMotion`, `propFx` in `rng.ts`), so adding or changing props never moves an existing shard. Golden-hash tests lock `makeShards` output.

Timeline: the entry ends at 1.0 s, the cloud hangs until `freezeEnd()`, three landing waves follow, the quiet gap `finalGapS` is 0.22 s, and the final slab lands at 2.3 s (authoring seconds; real length is longer, see `rateFor` in `timeline.ts`).

### Counts depend on the window size

The shard count is scaled by window area against 1280×720, never below 60% (`areaFactor` in `debris.ts`; the swarm uses the same factor). A window smaller than 1280×720, which most normal browser windows are once the toolbar is counted, therefore shows fewer pieces than F11 does. **Max mode (`?intro=on&full`) ignores this and always uses the full count** (`quality.max()`); lite and the default do not.

### Counts and memory (measured at 646×674, dpr 1.25)

| Item | Value |
|---|---|
| Shards / props at full tier | 25 / 23 |
| Sprites | 53 shard, 23 prop |
| Canvases | 7 full-screen + 1 small = 18.8 MB; at 1080p capped near 2.6M px each, about 73 MB |
| JS heap | about 55 MB |
| DOM | about 800 nodes, 74 with CSS `filter`, 12 with backdrop blur |

## 3. Chunks and loading

`lib/intro/loader.ts` dynamically imports `IntroStage` and `runtime` only when an intro is going to play, and the audio engine is its own lazy chunk (`audio/controller.ts` imports `./engine` on first gesture). Only a small eager part ships with the page: boot script, quality tiers, sound store and button, the loader, and `tuning.ts`.

Measured with a production build:

| | Before | After |
|---|---|---|
| Page chunk (`app/page-*.js`) | 244 KB raw / 84 KB gzip | 87 KB raw / 27 KB gzip |
| First Load JS for `/` | 246 kB | 187 kB |
| Eager intro modules only | about 145 KB min | about 31 KB min / 13 KB gzip |
| Lazy intro chunks | (hidden inside the page chunk) | 63.6 KB gzip across 4 chunks |

**The bug that was fixed:** `components/intro/SoundButton.tsx` (eager) imported `audio/controller.ts`, which imported `offsetMs` from `audio/schedule.ts`, which imports the debris and prop sound code, which imports `debris.ts` and `props.ts`. One tiny function dragged the whole intro into the main chunk. `offsetMs` now lives in `audio/offset.ts` and `schedule.ts` re-exports it.

**Rule:** nothing eager may import `debris`, `props`, `swarm` or `audio/schedule`. `scripts/check-intro-budget.ts` now fails the build if the page chunk contains intro code, and counts every lazy intro chunk (it used to count only the stage chunk and reported 6.9 KB).

**Open:** the lazy intro is 63.6 KB gzip against a 25 KB budget (`TUNING.budgetJsGzipKB`, pinned by `tests/intro/foundation.test.ts`). Either cut the code or set a real budget; the number was never honestly measured before.

Check it after any import change:

```powershell
$env:NEXT_DIST_DIR=".next-check"; npx next build; npx tsx scripts/check-intro-budget.ts .next-check
```

Delete `.next-check` afterwards. A build adds `.next-check/types/**/*.ts` to `tsconfig.json`; remove that line too.

## 4. Where the frame time goes

Measured with the intro paused in debug and the timeline seeked every frame:

- JavaScript: about 0.3 ms per frame.
- Debris and props: no measurable difference between full, lite and minimal tiers, or with props off. The frame cost was the same (83 ms in the slow pane).
- Hiding the 7 canvases saved about 21 ms. The wheel's CSS filters saved about 34 ms. Backdrop blur about 6 ms.
- The large wheel SVG (318 nodes) is the single biggest cost: hiding it took a frame from about 83 ms to about 28 ms. In it, the plate, rail and tooth **rim-light filter** (`brightness()` plus three `drop-shadow()`, on up to 22 pieces restyled every frame, in `app/globals.css`) was about half of the frame. It is now a single `drop-shadow`. **The new look and the new timing are not yet verified.**
- Things that did not help: pausing CSS animations, `contain: strict`, `will-change`, and turning off the `.fx-glow` filters alone.

So dropping the quality tier removes debris and saves nothing. See section 5.

## 5. Quality tiers and the governor

Tiers are `full`, `lite`, `minimal` (`quality.ts`, `TIER_MATRIX`):

| | full | lite | minimal |
|---|---|---|---|
| grain, bloom, trails, tesla arcs | on | off | off |
| camera shake | on | on | off |
| debris scale | 1 | 0.5 | 0.2 |
| props | all 25 types, 0.9 per shard | 4 types, 0.45 per shard | none |

The start tier comes from device hints (`pickTier`): reduced motion gives minimal; save-data, under 4 cores or 4 GB or less gives lite. While playing, `quality.frame(deltaMs)` counts consecutive frames slower than `slowFrameMs` (24 ms); after `slowFrameCount` (10) it steps down one tier. It only steps down, never up.

Changes made:

- After a drop, frames are not judged for `dropSettleMs` (1500 ms), so the intro can no longer fall from full to minimal in under half a second.
- `?intro=debug` and `?full` skip the governor and the page-level sampler (`hooks/usePerformanceMode.ts`).

**Known problem:** on a slow machine a normal play still drops to lite at about 2.3 s (25 shards to 11, 23 props to 5) and to minimal at about 6.5 s, although the debris was not the cost. The recommended change is to keep debris density on lite and drop only paint effects, then step down on measured benefit. Not done.

## 6. Debug and URL flags

| URL | Effect |
|---|---|
| `?intro=on` | play the lite intro (starts on the lite tier) |
| `?intro=on&full` | play the max intro, regardless of flags, tier pinned at full |
| `?intro=debug` | paused, scrub with `__intro.seek(seconds)`, `__intro.time()` |
| `?intro=debug&catalogue` | dev-only prop catalogue (`debugCatalogue.ts`) |
| `?intro=debug&props=-gears,-springs` | switch prop families off (`fasteners, gears, bearings, springs, rings, chain`) |

`window.__introRender` (debug and `&full` pages only) exposes `tier()`, `setTier(t)`, `count()`, `props()`, `sprites()`, `propSprites()`. In production builds the `__introSound` hook does not exist, so the sound e2e specs only run against `next dev`.

To replay by hand, clear the session flag first (or add `&full`):

```js
sessionStorage.clear()
```

## 7. Shared helpers

`lib/intro/math.ts` now holds `clamp01`, `clamp` and `edgePx` (distance from the wheel centre to the screen edge along an angle). Before, `clamp01` was copied into 17 files, `clamp` into 3, and `edgePx` existed twice (`debris.ts` and `props.ts`, as `edgeDist`). `debris.ts` still re-exports `edgePx` for its tests. The two screw painters share a `screwHead` helper in `propPaint.ts`.

A clone scan (`jscpd`, 8 lines minimum) now finds no remaining exact clones in `lib/intro`, `components/intro` and `hooks`. An unused-export scan (`knip`) lists about 89 exports that nothing imports, mostly constants and helpers kept public for tests or tuning; they were left alone.

Other cleanups: the temporary build folders from measuring and the 11 source parts in `docs/intro-debris-1000/parts` were deleted. `components/wheel/WheelGears.tsx` and `lib/gears.ts` look unused but are parked on purpose (see `README.md`); do not delete them.

## 8. Pipeline plan (what to do next, in order)

1. **Paint cost (biggest):** merge the 7 full-screen canvases into 2 or 3 (back and front, impact only when needed). Verify the rim-light change on screen. Pre-render or cache the wheel's filtered parts instead of restyling them every frame.
2. **One sprite atlas:** pack the shard and prop sprites into one atlas so each canvas draws from a single source (fewer texture binds, less memory), and render at the real device pixel ratio cap.
3. **Move drawing off the main thread, only if still needed:** `OffscreenCanvas` in a worker for the debris canvases (motion is already pure, so it ports cleanly), or WebGL instancing for the debris. This changes the architecture; do it only after steps 1 and 2 are measured.
4. **Governor:** step down on measured benefit, keep debris density on lite, never judge frames while a tier settles (done).
5. **Bundle:** split `tuning.ts` (17 KB min, eager), load the prop code after the first shard frame, then set a real budget.
6. **Backend:** none is needed. Nothing here is fetched. If assets are ever baked ahead of time (an atlas, pre-computed poses), that is a build step, not a server.

## 9. Testing

```powershell
npx tsc --noEmit
npx vitest run
npx playwright test e2e/intro-props-slice4.spec.ts --workers=1
```

State at the last run: type-check clean, 33 files and 566 unit tests pass. The full Playwright suite was not re-run after the latest spec and CSS edits. One e2e test, "same time gives the same frame after scrubbing away and back" in `intro-impact`, still fails, also with props off; the cause is not found.

## 10. Where things live

| Area | Files |
|---|---|
| Mode, boot, replay | `introState.ts`, `boot.ts`, `lifecycle.ts`, `replay.ts`, `hooks/useIntro.ts` |
| Timeline and beats | `timeline.ts`, `runtime.ts`, `beats/*` |
| Debris | `debris.ts`, `debrisMotion.ts`, `debrisLight.ts`, `shardSprite.ts`, `shardGeometry.ts`, `swarm.ts`, `swarmFx.ts` |
| Props | `props.ts`, `propPaint.ts`, `propMotion.ts`, `propLight.ts`, `propFx.ts`, `nameplate.ts` |
| Quality | `quality.ts`, `tuning.ts`, `hooks/usePerformanceMode.ts` |
| Sound | `audio/*` (`controller.ts` eager, `engine.ts` lazy, `schedule.ts`, `debrisSound.ts`, `propSound.ts`, `offset.ts`) |
| Shared math | `math.ts` |
| Checks | `scripts/check-intro-budget.ts`, `tests/intro/*`, `e2e/intro-*.spec.ts` |

All paths are under `lib/intro/` unless noted.
