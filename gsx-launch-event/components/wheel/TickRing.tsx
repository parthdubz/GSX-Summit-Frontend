type TickRingProps = {
  count: number;
  compact: boolean;
};

// Rotates with the wheel: a long tick and a spoke at every item angle, short ticks between.
export function TickRing({ count, compact }: TickRingProps) {
  const anglePerItem = 360 / count;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500"
      style={{ opacity: compact ? 0.25 : 1, filter: "blur(calc(var(--spin, 0) * 1.4px))" }}
    >
      {Array.from({ length: count * 10 }, (_, i) => {
        const isLong = i % 10 === 0;
        return (
          <line
            key={i}
            x1="50"
            x2="50"
            y1={isLong ? 0.4 : 1.4}
            y2="2.6"
            style={{ stroke: isLong ? "var(--color-violet-200)" : "var(--color-violet-400)" }}
            strokeOpacity={isLong ? 0.7 : 0.3}
            strokeWidth={isLong ? 0.3 : 0.15}
            transform={`rotate(${i * (anglePerItem / 10) + 90} 50 50)`}
          />
        );
      })}
      <g className="max-sm:hidden">
        {Array.from({ length: count }, (_, i) => (
          <line
            key={i}
            x1="50"
            x2="50"
            y1="17"
            y2="29"
            style={{ stroke: "var(--color-violet-300)" }}
            strokeOpacity={0.22}
            strokeWidth={0.2}
            strokeDasharray="1 1.2"
            transform={`rotate(${i * anglePerItem + 90} 50 50)`}
          />
        ))}
      </g>
    </svg>
  );
}
