# GSX Launch Event

Interactive radial navigation: a partly off-screen wheel on the left, a glass content panel on the right. All copy is demo placeholder text.

## Run

```
npm run dev            # http://localhost:3000
npm run build && npm start
npm test               # unit tests (Vitest)
npm run test:e2e       # builds, serves on :3100, drives Edge with Playwright
npm run check:content  # validates every section's content file
```

## How it works

- **Browse vs commit.** `hooks/useRadialNav.ts` keeps two indices. Scrolling, arrow keys, number keys and dragging move the *highlight* only. Enter or a click *commits*: the panel changes, the URL hash updates, and the wheel shrinks to the left edge. It expands again when the pointer comes near.
- **Geometry** comes from one variable, `--wheel-d` in `app/globals.css`. The wheel, the icon ring and the panel's left padding all derive from it.
- **Wheel parts** live in `components/wheel/`; rotation, drag and inertia in `hooks/useWheelRotation.ts`; pure maths in `lib/wheelMath.ts` (unit tested).
- **Accent colours** per section come from `lib/accents.ts`, applied by overriding the `--color-violet-*` tokens.
- **Low-power mode** (`data-perf="low"`) hides the decorative layers marked `.fx`. It turns on for reduced motion, weak hardware hints, or frames measured under about 30 fps.

- **Cinematic intro** (`?intro=on`, `lib/intro/`, `components/intro/`): how it renders, its URL flags, bundle size, quality tiers and the optimisation plan are in [`docs/intro-architecture.md`](docs/intro-architecture.md). Adding a prop type: [`docs/intro-props-howto.md`](docs/intro-props-howto.md).
- **Magnet gears** (`components/wheel/WheelGears.tsx`, `lib/gears.ts`, `lib/wheelBus.ts`) are parked: built and tested, but not rendered. Re-enable by mounting `WheelGears` inside the wheel's back layer in `RadialWheel.tsx`. A full pre-removal snapshot of the project is in `../gsx-launch-event-backups/`.

## Add a section

1. Add a content file in `lib/content/items/` using `defineContent({...})`. Pick a `type` from `lib/content/types.ts`.
2. Add an entry (id, label, icon, accent) to `NAV_ITEMS` in `lib/navConfig.ts`.
3. For a new block type: add a zod schema to `types.ts`, a component in `components/sections/`, and a case in `SectionRenderer.tsx`. TypeScript fails the build if a case is missing.

The wheel, hash links, 1–9 shortcuts and the Ctrl+K palette pick the new section up automatically.

## Shortcuts

`↑ ↓` or scroll turn the wheel · `1–6` jump · `Enter` open · `Ctrl+K` search · `?` help · `Esc` close.

## Analytics

`lib/analytics.ts` defines typed events and no vendor. Call `setAnalyticsHandler` once at startup to forward them.

## Background

The page background is one compressed painting (India Gate at night) plus a few small SVG layers that move (stars, gate glow, lamp, window lights, horizon mist, ground shimmer), in `components/CityBackground.tsx`. The image files in `public/bg/` (about 40 KB in all) are built from `assets-src/gate.jpg` with `node scripts/build-bg.mjs`; `assets-src/city-night.jpg` is the earlier city scene, kept as a source only. Its strength is one CSS variable, `--bg-opacity` (default 0.7), in `app/globals.css`. Only opacity and transform are animated; the lite and minimal performance tiers, reduced motion and touch screens turn the movement off.
