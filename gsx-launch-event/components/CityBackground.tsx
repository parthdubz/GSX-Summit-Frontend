// The page background: one compressed painting (India Gate at night) with a few small SVG layers on top that move
// (stars, gate glow, lamp, window lights, horizon mist, ground shimmer). The painting is wide and short, so it sits on the
// bottom of the screen at full width and the sky above it is extended with a gradient and SVG stars. The overlays are drawn
// on the painting's own 834x309 grid and share its box, so they stay on the spot they belong to at any window size.
// Only opacity and transform are animated, never a filter, and the performance tiers switch the movement off (city-* rules in globals.css).
// Rebuild the image files with: node scripts/build-bg.mjs

const W = 834;
const H = 309;

// A 32 px copy of the painting, inlined so the first frame already has the right colours.
const TINY =
  "data:image/webp;base64,UklGRmgAAABXRUJQVlA4IFwAAADQAwCdASogAAwAPu1iqU2ppaOiMAgBMB2JZgCdACHfGtldTmqpnoAA/vEL6ojzWYfI7frTGCBA2R9mB/Xl20DEnzSDV8x0u/6hfKQ2EAc1wGhOdo3UrVyO9wZAAA==";

// Fixed positions (no random numbers), so the server and the browser draw the same stars. They live on a 1600x900 grid, in the top third.
function sky(count: number) {
  const out: { x: number; y: number; r: number; delay: number; dur: number }[] = [];
  let seed = 11;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  while (out.length < count) {
    out.push({ x: Math.round(next() * 1600), y: Math.round(next() * 330), r: 0.8 + next() * 1.2, delay: +(next() * 6).toFixed(1), dur: [3, 4.5, 6][out.length % 3] });
  }
  return out;
}
const STARS = sky(48);

// Tiny lights in the far towers and the lamps along the horizon, on the painting's grid.
const LIGHTS: [number, number][] = [
  [415, 150], [425, 150], [415, 175], [425, 192], [420, 215], [428, 236], [414, 242], [381, 205], [381, 226], [288, 226],
  [294, 241], [221, 218], [223, 238], [460, 216], [470, 235], [463, 250], [350, 222], [376, 263], [487, 263], [532, 262],
  [696, 263], [766, 262],
];
// Light streaks on the wet ground: x, y, length.
const STREAKS: [number, number, number][] = [
  [560, 288, 50], [600, 293, 70], [640, 298, 40], [580, 303, 55], [660, 285, 60], [690, 292, 36], [540, 296, 30], [615, 306, 45],
];

export function CityBackground() {
  return (
    <div aria-hidden="true" data-city className="city-bg pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0b0847]" style={{ backgroundImage: `url(${TINY})`, backgroundSize: "cover", backgroundPosition: "center bottom" }}>
      {/* The painting only fills the bottom of a tall screen; this carries its top colour up to the page's dark. */}
      <div className="city-sky absolute inset-0" />

      {/* Stars, in the extended sky: they are not tied to the painting, so they can shift a little more with the pointer. */}
      <div className="city-shift city-shift-b absolute inset-0">
        <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 h-full w-full">
          <g fill="#fff">
            {STARS.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} className="city-twinkle fx-loop" style={{ animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }} />
            ))}
          </g>
        </svg>
      </div>

      {/* The painting and everything that has to line up with it move together, a few pixels, with the pointer. */}
      <div className="city-shift city-shift-a absolute inset-0">
        <div className="city-box absolute right-0 bottom-0">
          <picture>
            <source type="image/avif" srcSet="/bg/gate.avif" />
            <img src="/bg/gate.webp" alt="" width={W} height={H} fetchPriority="high" decoding="async" className="city-img absolute inset-0 h-full w-full" />
          </picture>

          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full">
            <defs>
              <radialGradient id="city-gate" cx="50%" cy="50%" r="50%">
                <stop offset="0" stopColor="#ffb27a" stopOpacity="0.5" />
                <stop offset="0.5" stopColor="#ff7ab8" stopOpacity="0.18" />
                <stop offset="1" stopColor="#c026d3" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="city-lamp" cx="50%" cy="50%" r="50%">
                <stop offset="0" stopColor="#ffd9a0" stopOpacity="0.8" />
                <stop offset="1" stopColor="#ff9a5a" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="city-mist" cx="50%" cy="50%" r="50%">
                <stop offset="0" stopColor="#b58cff" stopOpacity="0.3" />
                <stop offset="1" stopColor="#b58cff" stopOpacity="0" />
              </radialGradient>
              <g id="city-mist-run">
                {[0, 210, 420, 630].map((x, i) => (
                  <ellipse key={x} cx={x + 105} cy={i % 2 ? 258 : 266} rx="130" ry="14" fill="url(#city-mist)" />
                ))}
              </g>
            </defs>

            <ellipse cx="628" cy="172" rx="110" ry="95" fill="url(#city-gate)" className="city-gate fx-loop" />
            <circle cx="806" cy="148" r="30" fill="url(#city-lamp)" className="city-lamp fx-loop" />

            <g className="city-lights">
              {LIGHTS.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="1.5" fill={i % 3 === 0 ? "#9fd4ff" : "#ffc27a"} className="city-window fx-loop" style={{ animationDelay: `${(i * 0.9) % 11}s`, animationDuration: `${8 + (i % 4) * 4}s` }} />
              ))}
            </g>

            <g className="city-mist city-mist-a fx-loop fx-skip">
              <use href="#city-mist-run" />
              <use href="#city-mist-run" x="834" />
            </g>

            <g fill="#ffb2d6">
              {STREAKS.map(([x, y, w], i) => (
                <rect key={i} x={x} y={y} width={w} height="1.6" rx="0.8" className="city-streak fx-loop fx-skip" style={{ animationDelay: `${i * 0.8}s`, animationDuration: `${5 + (i % 3) * 2}s` }} />
              ))}
            </g>
          </svg>
        </div>
      </div>

      {/* Dark wash: keeps the text and the wheel readable, and darkens the edges. */}
      <div className="city-wash absolute inset-0" />
    </div>
  );
}
