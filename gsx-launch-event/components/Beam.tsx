const MOTES = [
  { top: 38, left: 12, delay: 0, seconds: 7 },
  { top: 52, left: 30, delay: 1.5, seconds: 9 },
  { top: 46, left: 48, delay: 3, seconds: 8 },
  { top: 60, left: 66, delay: 0.8, seconds: 10 },
  { top: 42, left: 80, delay: 2.4, seconds: 7.5 },
];

type BeamProps = {
  compact: boolean;
  // Changes on every commit so the start-up flicker and lens streak replay.
  commitKey: number;
};

// Light thrown from the locked icon to the panel. --panel-left / --panel-h are measured by ContentPanel.
export function Beam({ compact, commitKey }: BeamProps) {
  return (
    <div
      aria-hidden="true"
      data-intro-hide
      className="pointer-events-none fixed top-1/2 z-[5] -translate-y-1/2 transition-[left,opacity,scale] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
      style={{
        left: compact ? "76px" : "calc(var(--wheel-d) * 0.38)",
        right: "calc(100vw - var(--panel-left, 100vw))",
        height: "var(--panel-h, 320px)",
        opacity: compact ? 0.9 : 1,
        scale: "1 1",
        transformOrigin: "left center",
      }}
    >
      <div
        key={commitKey}
        className="absolute inset-0 animate-[beam-on_0.9s_ease-out]"
        style={{
          clipPath: "polygon(0 46%, 100% 0, 100% 100%, 0 54%)",
          backgroundImage:
            "linear-gradient(to right, color-mix(in oklab, var(--color-violet-300) 38%, transparent), color-mix(in oklab, var(--color-violet-400) 7%, transparent) 85%, transparent)",
          mixBlendMode: "screen",
        }}
      />
      <i
        aria-hidden="true"
        className="absolute top-0 right-0 h-full w-px"
        style={{
          backgroundImage: "linear-gradient(to bottom, transparent, var(--color-violet-300), transparent)",
          boxShadow: "0 0 10px var(--color-violet-300)",
          opacity: compact ? 0.9 : 0.5,
        }}
      />
      <i
        key={`streak-${commitKey}`}
        className="fx absolute top-1/2 left-0 h-px w-[60%] -translate-y-1/2 animate-[streak_0.9s_ease-out_forwards]"
        style={{
          backgroundImage: "linear-gradient(to right, white, var(--color-violet-200) 30%, transparent)",
          boxShadow: "0 0 14px var(--color-violet-200)",
        }}
      />
      {MOTES.map((mote) => (
        <i
          key={mote.left}
          className="fx absolute h-[3px] w-[3px] rounded-full bg-violet-100"
          style={{
            top: `${mote.top}%`,
            left: `${mote.left}%`,
            animation: `mote ${mote.seconds}s ease-in-out ${mote.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
