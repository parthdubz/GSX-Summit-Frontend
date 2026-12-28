import { useRef, useState } from "react";
import type { NavItem } from "@/lib/navConfig";
import { summarize } from "@/lib/content/summary";

const LONG_PRESS_MS = 550;
// Opacity by circular distance from the highlighted item: neighbours stay brighter than far items.
const DISTANCE_OPACITY = [1, 0.8, 0.58, 0.4];

type WheelItemProps = {
  item: NavItem;
  index: number;
  count: number;
  baseAngle: number;
  highlightIndex: number;
  committed: boolean;
  compact: boolean;
  rollId: number;
  registerRef: (node: HTMLDivElement | null) => void;
  onSelect: (index: number) => void;
  onOpenMenu: (index: number, x: number, y: number) => void;
};

export function WheelItem({
  item,
  index,
  count,
  baseAngle,
  highlightIndex,
  committed,
  compact,
  rollId,
  registerRef,
  onSelect,
  onOpenMenu,
}: WheelItemProps) {
  const [ripple, setRipple] = useState(0);
  const pressTimer = useRef(0);
  const longPressed = useRef(false);
  const Icon = item.icon;

  const isActive = index === highlightIndex;
  const gap = Math.abs(index - highlightIndex);
  const distance = Math.min(gap, count - gap);
  const opacity = compact
    ? committed
      ? 1
      : 0.1
    : committed && !isActive
      ? 0.9
      : (DISTANCE_OPACITY[Math.min(distance, DISTANCE_OPACITY.length - 1)] ?? 0.4);

  const cancelPress = () => window.clearTimeout(pressTimer.current);

  const iconSize = "clamp(26px, calc(var(--wheel-d) * 0.064), 34px)";
  const lane = `rotate(${baseAngle}deg) translate(calc(var(--wheel-d) * 0.373))`;

  return (
    <>
    <div
      aria-hidden="true"
      data-socket-decor
      data-on={isActive ? "" : undefined}
      data-lit={committed ? "" : undefined}
      className="pointer-events-none absolute top-1/2 left-1/2 h-0 w-0"
      style={{ transform: lane, opacity, ["--icon-s" as string]: iconSize } as React.CSSProperties}
    >
      <i className="reactor-tab reactor-tab-out" />
      <i className="reactor-tab reactor-tab-in" />
      <i className="reactor-spill fx-skip" />
      <i className="reactor-bezel">
        <b className="reactor-segs fx-loop" />
        <b className="reactor-core fx-loop-core" />
      </i>
    </div>
    <div
      className="absolute top-1/2 left-1/2 h-0 w-0"
      style={{
        transform: `${lane} rotate(${-baseAngle}deg)`,
        ["--icon-s" as string]: iconSize,
      } as React.CSSProperties}
    >
      <div
        ref={registerRef}
        className="pointer-events-auto origin-top-left"
        style={{ filter: "blur(calc(var(--spin, 0) * 1.2px))" }}
      >
        <button
          type="button"
          aria-label={item.label}
          aria-current={committed}
          tabIndex={isActive ? 0 : -1}
          onClick={() => {
            if (longPressed.current) {
              longPressed.current = false;
              return;
            }
            onSelect(index);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            onOpenMenu(index, event.clientX, event.clientY);
          }}
          onPointerDown={(event) => {
            const { clientX, clientY } = event;
            longPressed.current = false;
            pressTimer.current = window.setTimeout(() => {
              longPressed.current = true;
              onOpenMenu(index, clientX, clientY);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          style={{ opacity, animationDelay: `${300 + index * 90}ms` }}
          className={`group flex -translate-x-1/2 -translate-y-1/2 animate-[item-in_0.55s_cubic-bezier(0.34,1.56,0.64,1)_backwards] cursor-pointer items-center justify-center rounded-full p-1.5 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200 active:scale-95 ${
            isActive ? "" : "scale-95"
          }`}
        >
          <span
            data-socket
            className={`reactor-lens relative flex h-[var(--icon-s)] w-[var(--icon-s)] items-center justify-center rounded-full transition-[color] duration-300 ${
              isActive ? "text-violet-50" : "text-violet-200/90"
            }`}
          >
            
            <kbd
              aria-hidden="true"
              className={`absolute -top-2.5 -left-2.5 hidden font-mono text-[9px] text-violet-200 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block ${isActive ? "opacity-80" : "opacity-0"}`}
            >
              {index + 1}
            </kbd>
            {committed && (
              <i
                aria-hidden="true"
                className="absolute -top-2 -right-2 h-1.5 w-1.5 rounded-full bg-violet-200"
                style={{ boxShadow: "0 0 6px var(--color-violet-200)" }}
              />
            )}
            {isActive && (
              <>
                <i
                  aria-hidden="true"
                  className="absolute inset-0 animate-[halo-pulse_2.6s_ease-out_infinite] fx-loop-core rounded-full border border-violet-300/70"
                />
                <b
                  aria-hidden="true"
                  className="brackets pointer-events-none absolute -inset-2.5 animate-[bracket-in_0.45s_cubic-bezier(0.34,1.56,0.64,1)_backwards]"
                />
                <i aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
                  <b className="absolute -inset-y-2 -left-1/2 w-1/2 -skew-x-12 animate-[flare_0.8s_ease-out_0.15s_backwards] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                </i>
              </>
            )}
            {ripple > 0 && (
              <i
                key={`ripple-${ripple}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 animate-[ripple_0.6s_ease-out_forwards] rounded-full border-2 border-violet-200/80"
              />
            )}
            {committed && compact && rollId > 0 && (
              <i
                key={`comet-${rollId}`}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 h-0.5 w-24 origin-left animate-[comet_0.8s_ease-out_forwards] bg-gradient-to-r from-violet-200 to-transparent"
              />
            )}
            <span className={`${isActive ? "draw-on drop-shadow-[0_0_6px_var(--color-violet-300)] " : ""}flex transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110`}>
              <Icon size={16} strokeWidth={1.6} />
            </span>
          </span>
          {!compact && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-full z-30 ml-4 hidden w-48 -translate-y-1/2 rounded-lg border border-violet-400/30 bg-black/80 p-3 text-left text-[11px] leading-snug text-violet-100 opacity-0 backdrop-blur-md transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:hover)]:block"
            >
              <span className="reactor-plate mb-2 inline-flex items-center gap-1 rounded-sm px-1.5 text-[11px] font-medium tracking-wide text-violet-50 [text-shadow:0_0_8px_var(--color-violet-400),0_0_3px_#000]">
                {isActive && (
                  <span aria-hidden="true" className="text-[9px]">
                    ▸
                  </span>
                )}
                {item.label}
              </span>
              <b className="mb-1 block text-xs font-semibold text-violet-50">{item.content.title}</b>
              <span className="line-clamp-2 text-violet-200/80">{summarize(item.content)}</span>
            </span>
          )}
        </button>
      </div>
    </div>
    </>
  );
}
