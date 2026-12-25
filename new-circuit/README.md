# CIRCUIT

An endless, browser-based electrical circuit puzzle. Rotate tiles on an industrial control panel to route power from the source to **every** terminal before the countdown ends. Pure static site: vanilla TypeScript + Vite, no runtime dependencies, no backend, no network requests while playing.

## Play

    npm install
    npm run dev          # http://localhost:5173
    # or a production build:
    npm run build && npm run preview   # http://localhost:4173

Controls: click / tap rotates a tile 90&deg; clockwise; right-click or Shift+Enter rotates counter-clockwise; arrows move focus, Enter/Space rotates, `H` asks for a hint. URL flags: `?seed=123` fixes the run seed (reproducible puzzles), `?debug` exposes `window.__game`.

## Rules in the game

| Mechanic | Behaviour |
| --- | --- |
| Broken ports | Red cracked ports never conduct; damage rotates with the tile. |
| Locked tiles | Padlocked tiles cannot turn; the generator builds the solution around them. |
| Multiple terminals | Every terminal must be powered (`2 / 3 powered`). |
| Countdown | Every round: 90 s Easy, 75 s early Medium, 60-75 s stable Medium, 75-90 s complex. Timestamp-based, correct in background tabs. Warnings at 15 s and 5 s. |
| Hints | Up to 3 per round, each highlights a tile that still has to turn (-75 points). |
| Score | `500 + 5 x seconds left + up to 300 efficiency` (efficiency = par / rotations). |

There are no level screens: puzzles arrive back-to-back. Internally the first puzzles are Easy, the next few introduce one mechanic each (damaged couplings, several terminals, bolted modules), then they combine, and from about the 11th puzzle on the game holds a stable Medium band (target 5-7 of 10) with small adaptive nudges from recent wins, speed and rotation efficiency. Solving a puzzle shows a short "sector restored" surge and the next one loads by itself. When the countdown hits zero the run ends (power loss screen: score, best score, puzzles restored); Retry starts a fresh run. Best score, longest run, completed/failed puzzles, best streak persist in `localStorage`.

The permanent HUD shows only SCORE and BEST SCORE. The countdown is a wall-mounted emergency clock above the board, with a hazard stripe under the board that shrinks with the time. Difficulty adaptation and terminal tracking still run underneath (screen readers get them as text). Sound effects are synthesized (WebAudio) and always on; there is no sound menu. There is no pause menu or game-over dialog: when the countdown ends a full-screen "all systems shut down" screen appears, and any tap or key goes to the title screen.

## Architecture

    src/engine/    circuit.ts (tiles, ports, rotation)  power-flow.ts (BFS reachability)
                   generator.ts (known-solution generator)  validator.ts (independent union-find verifier)
                   solver.ts (independent bounded search)  fallback.ts (hand-made safe puzzle)  rng.ts (seeded)
    src/systems/   timer.ts  scoring.ts  difficulty.ts  save.ts  audio.ts (synthesized Web Audio, no files)
    src/game.ts    state machine (menu/playing/paused/won/lost), DOM-free
    src/ui/        board.ts  tile.ts (industrial modules: SVG conductors on a rotating disc; CSS transforms)
    public/sw.js   offline cache (app shell cached on first load)

**Puzzle generation**: pick board size, source and destinations, build a random-weight Steiner network, add loops and dead-end spurs, assign tile types and target orientations, damage unused ports of route tiles (tiles are upgraded so the crack sits on an extra port), lock tiles at their solution orientation, then scramble only rotatable tiles. Each puzzle stores its seed, a known solution and a *trunk* requirement map used for par and hints. Every candidate is checked by `validator.ts`, which shares no code with the generator or the game's power flow; failures retry (max 24) and finally fall back to a hand-written puzzle. `solver.ts` is a third, separate search (forced propagation + bounded branching) used in tests to cross-check the generator.

## Tests

    npm test             # 49 unit tests incl. 1,000 seeded puzzles, level 1-100 progression, timer, save data
    npm run test:e2e     # 5 browser suites (78 checks) via the web-game-qa runner: headless Chrome, desktop + phones, offline
    npm run check        # typecheck + both

## Bundle size (production, gzip)

Run `npm run size`. Current: JS 10.8 KB, CSS 3.1 KB, HTML 2.1 KB, service worker 0.5 KB, **16.6 KB total** (budget 300 KB). No fonts, images or audio files.

## Deployment

It is a static site (`dist/`), so any HTTPS static host works. `.github/workflows/deploy.yml` builds, tests and publishes to GitHub Pages on every push to `main` (enable Pages -> Source: GitHub Actions). For other hosts upload `dist/` as is; assets use relative paths, so sub-folders work.

## Known limitations

- Rotation "par" is the click count of the generator's known trunk solution (an upper bound on the true minimum), so efficiency can read 100% when you beat it.
- Hints steer toward the generator's solution, not toward a different valid layout you may have started.
- The independent solver is bounded; it is used for verification in tests, not at runtime.
- End-to-end tests run through the `web-game-qa` CDP runner with a locally installed Chrome rather than Playwright (avoids a browser download); the PRD's tool choice is the only deviation.
- Offline play is verified in Chrome (emulated offline) only; Safari and Firefox are untested.
- Audio is synthesized and was not auditioned by a listener in automated tests.
