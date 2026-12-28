# Parked intro code

Unplugged on purpose, left on disk, still type-checked and tested. Nothing imports them at runtime.

- `components/intro/ReactorCore.tsx`: the drawn reactor core from the first intro. Replaced by the real wheel.
- `lib/intro/reactorGeometry.ts`: its geometry; covered by `tests/intro/reactor.test.ts`.

To bring one back, import it from a beat or from `IntroStage` and delete this note.
