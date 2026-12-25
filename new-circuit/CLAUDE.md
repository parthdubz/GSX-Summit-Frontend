# CIRCUIT - project rules

Browser-based endless circuit puzzle. Spec: `CIRCUIT_PRD_v1.1.md` (authoritative). Vanilla TypeScript + Vite, no runtime dependencies.

## Check command (run before every commit)

    npm run check          # typecheck + vitest + browser e2e (needs Chrome; uses the web-game-qa skill runner)
    npm run build && npm run size

## Rules
- Game logic (`src/engine`, `src/systems`, `src/game.ts`) never touches the DOM. UI reads state, never infers connectivity from CSS/SVG.
- `src/engine/validator.ts` must stay independent of `power-flow.ts` and `generator.ts` (it is the check on the generator).
- Every puzzle ships with a known solution; keep generation bounded (retries, fallback puzzle).
- No new dependencies, no network calls during play, no analytics. Budgets in PRD section 9.2 (`npm run size`).
- Debug handle: `?debug` exposes `window.__game`; `?seed=N` fixes the run seed. e2e suites live in `tools/e2e`.
