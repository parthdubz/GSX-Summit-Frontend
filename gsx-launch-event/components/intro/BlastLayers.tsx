import { BLAST } from "@/lib/intro/tuning";

const EMBER_COLORS = ["255 255 255", "196 181 253", "255 214 150"] as const;

// The blast's own layers, each one element driven from lib/intro/beats/blastFx.ts (transforms and opacity only): the shockwave ring (19), the decor ring's pieces (22) and the embers (24). Hidden until the blast.
export function BlastLayers() {
  return (
    <>
      <div
        data-intro-shock
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-[68]"
        style={{
          width: 1000,
          height: 1000,
          marginLeft: -500,
          marginTop: -500,
          borderRadius: "50%",
          border: "2px solid rgb(236 228 255)",
          boxShadow: "0 0 18px 3px rgb(168 130 255 / 0.65), inset 0 0 18px 3px rgb(168 130 255 / 0.4)",
          opacity: 0,
          visibility: "hidden",
          willChange: "transform, opacity",
        }}
      />
      <svg data-intro-shards aria-hidden className="pointer-events-none fixed inset-0 z-[64] h-full w-full" style={{ visibility: "hidden" }}>
        {Array.from({ length: BLAST.shardCount }, (_, i) => (
          <line key={i} x1={-0.5} x2={0.5} y1={0} y2={0} stroke="rgb(214 196 255)" strokeWidth={0.5} strokeLinecap="round" />
        ))}
      </svg>
      <div data-intro-embers aria-hidden className="pointer-events-none fixed inset-0 z-[68] overflow-hidden" style={{ visibility: "hidden" }}>
        {Array.from({ length: BLAST.emberCount }, (_, i) => {
          const rgb = EMBER_COLORS[i % EMBER_COLORS.length];
          return <span key={i} className="absolute left-0 top-0 rounded-full" style={{ width: 4, height: 4, marginLeft: -2, marginTop: -2, background: `rgb(${rgb})`, boxShadow: `0 0 6px 2px rgb(${rgb} / 0.7)`, opacity: 0, willChange: "transform, opacity" }} />;
        })}
      </div>
    </>
  );
}
