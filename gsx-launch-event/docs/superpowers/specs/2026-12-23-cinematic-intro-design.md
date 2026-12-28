# Cinematic intro (landing) — design spec

Status: design complete and approved (big ideas chosen), nothing built. Date: 2026-12-23.
Backups of the project before this work: `../gsx-launch-event-backups/`.

## 1. Goal

A skippable 5.5–6.5 second intro that plays on the real wheel page and ends *as* the live page (no cut, no reload).
It should feel filmed, not animated: tension, a single hero moment, release.

## 2. Locked decisions

| Topic | Decision |
|---|---|
| End state | Hands off into the existing wheel page. The intro's last frame is the live page. |
| Story | "Machine wakes up", driven by a magnetic arc-reactor core that pulls the wheel together, spins it to a blur, breaks the sound barrier, then flies left to its home position. |
| Style | Robotic: servo-like motion, latches and clicks, piston bars, status LEDs, targeting brackets. |
| Core | Magnetic shell at the wheel centre (Mark I arc-reactor look): ring of triangular electromagnet coils, glowing core, field lines, attracts debris from the surroundings. |
| Boom | An EMP-style magnetic release: sound drops out, hit-stop, flash, shockwave + condensation ring, field flips to repel and debris is thrown outward. |
| Extras | The full Cinema Pack (section 6) plus the six big ideas (section 3a). |
| Core in the live page | Option A: live layout unchanged; the core's light leaks in from the left edge and pulses with the coil rhythm. |

## 3. Timeline (about 6.4 s)

1. **0.0–1.0 s Frozen explosion and ignition.** Black. The machine hangs in mid-air already blown apart: every plate, rail, pipe section and bolt suspended in a clean exploded-view arrangement, lit only by the dead core. The core wakes with two weak pulses (a spark and a hum each); on each pulse the floating parts tug a few degrees toward the centre, then drift back. Targeting brackets lock on the core.
2. **1.0–2.3 s Implosion.** The third pulse is the real one. The explosion runs in reverse: everything rushes inward along curved field lines, speeding up as it closes, and clamps on with a click and a spark. Assembly runs inside to outside. Status LEDs go red then green per system. Heat climbs from cold teal. Loose shards and dust are pulled in from the whole surroundings; some shards are held back for the title (see 3a-5).
3. **2.3–3.2 s Overcharge.** Exponential spin-up to a blur; layers counter-rotate at their own rates; coils race around. The ferrofluid crown rises: liquid-metal spikes grow from the bezel and re-spike on every coil click. Field lines tighten, camera pushes in about 12 percent with growing micro-shake, stars begin to streak, turbine pitch rises.
4. **3.2–3.5 s The pulse.** About 150 ms of total audio silence. One single-frame flash (at most 40 percent brightness) that lights a vast dark structure for that frame only: hangar gantries, cranes and the silhouette of a colossal machine. Hit-stop 80 ms.
5. **3.5–4.7 s Bullet time (about 1.2 s).** Everything freezes mid-air: shockwave ring, condensation ring, sparks, thrown debris, ferrofluid spikes collapsing. The camera orbits a few degrees around the frozen wheel using the parallax layers, showing real depth; the giant structure stays faintly visible behind. The boom sound hits at the start of this beat (sub drop, noise crack, reverb tail) with the red/blue edge split and one screen shake. Then time snaps back.
6. **4.7–5.9 s Fly left and land.** Wheel launches left, still spinning, with a horizontal motion-blur smear, debris and speed lines trailing and the starfield warping. The pressure wave runs across the page and the panel ripples in as it passes. The shards held back earlier fly to the panel and are welded into the title with a laser, sparks at the cutting point. Elastic settle and roll as the wheel lands in its normal place.
7. **5.4–6.4 s Reveal.** Icons light one by one, beam fires, panel scans in, title finishes charging from core colour to white to final colour, locks on Home. The wheel is draggable before the last animation ends. The intro's last frame is the live page.

## 3a. Big ideas chosen (2026-12-23)

| # | Idea | Where it lives |
|---|---|---|
| 1 | Exploded view, then implosion | Acts 1 and 2 |
| 5 | Ferrofluid crown on the core | Act 3 |
| 9 | Bullet time with a short camera orbit | Act 5 |
| 10 | Lightning-flash reveal of a vast structure | Act 4 |
| 12 | Title built from debris | Act 6 |
| 13 | Attraction as the navigation language | Live page, section 4b |

**Cheap extras, built after the core works, each switchable off:** iris ignition (core opens like an aperture), Tesla arcs (small, only at arrivals and the boom), the boom pushes the UI, pointer as a magnet, sound-reactive glow.

**Parked (kept as possible later upgrades, not in the first build):** robot arms that build it, blueprint ghost, iron-filing field, gravity lens. Reason: they conflict with chosen ideas or are the heaviest on performance.

## 4. Systems (what has to exist)

- **Master timeline:** one GSAP timeline drives everything; state machine `intro` then `live`. Same DOM as the live page.
- **Reactor core component:** bezel, coil ring (triangular segments), core glow, heartbeat, per-coil click and light.
- **Field lines:** thin animated arcs toward the core; density tied to charge. Cheap SVG or canvas.
- **Debris system:** pieces with own tumble, trail, squash-before-launch, bounce on snap. Spawned off-screen, curved paths accelerating to targets in the wheel (plates, rails, pipe, housing parts). Reuses the existing spark engine for sparks and flashes.
- **Assembly mapping:** each wheel part (plates, rails, housing, pipe, LEDs) gets an "intro offset" pose and animates to its final pose.
- **Heat grade:** one variable from cold teal to white-hot to section accent; drives glow, pipes, seam light.
- **Camera layer:** dolly scale on a wrapper, parallax depth layers (stars, far dust, debris, wheel, near dust), rack focus (foreground blur to sharp), handheld micro-drift that locks at the boom, horizontal whip-smear at the fly-left.
- **Lighting:** anamorphic streak at ignition and at the boom, volumetric rays through dust that grow with charge, core light reflected on arriving plates, bloom pulse on every coil click.
- **Materials:** brushed and scratched metal texture and edge wear on plates; heat tint near the core.
- **Title:** laser-scan cut reveal, per-letter charge from core colour to white to final colour, short typewriter tagline with ticks.
- **Environment:** warp starfield, depth-of-field dust, nebula breathing with the core pulse.
- **Post:** film grain, vignette, slight chromatic fringe (strongest at the boom), letterbox bars that open at the boom.
- **Exploded pose:** every part has an exploded position (radial offset, small tumble) used at the start; implosion animates exploded to final along curved paths.
- **Ferrofluid crown:** metaball-style spikes around the bezel (canvas or SVG), driven by the coil clicks and the charge level.
- **Bullet time:** a global time scale on the master timeline and particle systems (set to near zero for 1.2 s), with the camera orbit running on its own unscaled clock.
- **Flash structure:** one pre-drawn silhouette layer (gantries, cranes, colossal outline), visible only for the flash frame and faintly during bullet time.
- **Title shards:** the title is made of vector shards; held-back debris flies to their positions and welds in, with sparks at the weld.
- **Live-page magnetism (after the intro):** a few dust particles drift toward the wheel edge and orbit; committing a section sends a small pull pulse; icons keep leaning toward the pointer.
- **Core leak:** soft glow from the left edge pulsing with the coil rhythm.

## 4b. Attraction as navigation (live page)

Committing a section sends content fragments flying out of the wheel and assembling into the panel (title shards and card outlines), using the same debris and weld effects as the intro. It must stay fast (under about 700 ms), never block input, and reduce to the current panel animation in reduced-motion and low-power modes.

## 5. Sound (all synthesised with Web Audio, no files)

Cue sheet: heartbeat bed (act 1), relay click per coil, metal clamp per plate (pan follows the piece), rising turbine (pitch follows spin speed), 150 ms silence, boom (sub drop about 90 down to 30 Hz, noise crack, reverb tail), debris whoosh pan on fly-left, title laser hiss and tick.
Ducking around the boom. Phones: one short vibration at the boom.
Sound is muted by default; the speaker button pulses during the intro (decision 1 in section 8).

## 6. Cinema Pack (included)

Dolly and parallax, rack focus, anamorphic streaks, volumetric light, brushed and scratched metal, characterful magnetic debris, layered synth sound design, laser-cut title, warp starfield, no-cut handoff, film grain plus vignette plus chromatic fringe.

## 7. Rules and guardrails

- **Skip:** any key or click jumps to the end state; a small "Skip" fades in after 0.6 s.
- **When it plays:** once per session. A URL with a section hash skips it. Returning visitors get a 2.5 s cut-down.
- **Photosensitivity:** one single-frame flash at most 40 percent brightness; nothing strobes faster than 3 Hz (LED flicker included).
- **Reduced motion and low-power devices:** short fade-in only. The frame sampler already exists.
- **Phones:** wheel stays centred and smaller, fly-left becomes a quick slide, no volumetrics, fewer debris pieces.
- **Performance:** one rAF loop, shared canvas, caps on particles and debris, no new packages, capped devicePixelRatio, pause when the tab is hidden.
- **Accessibility:** title and nav exist in the DOM from the start; section change announced; skip reachable by keyboard.
- **Content:** all text is placeholder demo copy. No invented official GSX content. No boot text (decision 2 in section 8).
- **Backups and deletion:** snapshot before any large change; nothing deleted without being told.

## 8. Decisions (all defaults accepted on 2026-12-23)

1. **Sound unlock:** silent start with a pulsing speaker button. If the visitor turns sound on mid-intro, the rest plays with sound.
2. **HUD text:** none. No words or numbers around the wheel during the intro except the title.
3. **Core in the live page:** option A. The live layout stays as it is; the core's glow leaks in from the left edge and pulses with the coil rhythm.

No open decisions remain. Next step when we resume: build step 1 below, after a backup.

## 9. Suggested build order (for later)

1. Intro state machine, skip and once-per-session logic, master timeline skeleton with a global time scale.
2. Reactor core component (bezel, coils, field lines) and the heat variable.
3. Exploded pose and implosion assembly, with the debris system and sparks (reuse `lib/sparks.ts`).
4. Overcharge: spin-up, ferrofluid crown, camera push and shake.
5. The pulse: silence, flash with the silhouette structure, shock and condensation rings, hit-stop.
6. Bullet time (frozen frame plus camera orbit) and snap-back.
7. Fly-left, title built from debris, reveal, and the live-page handoff.
8. Attraction as navigation (section 4b).
9. Sound cue sheet.
10. Post effects and materials polish, then the cheap extras.
11. Fallbacks, performance pass, end-to-end tests (skip works, deep link skips, reduced-motion path, ends on a live page).

Each step is separately shippable and gets a backup first.
