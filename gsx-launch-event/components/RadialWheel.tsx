"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { NavItem } from "@/lib/navConfig";
import { accentStyle } from "@/lib/accents";
import { useWheelRotation } from "@/hooks/useWheelRotation";
import { TickRing } from "./wheel/TickRing";
import { WheelMech } from "@/components/wheel/WheelMech";
import { WheelDecor } from "./wheel/WheelDecor";
import { WheelItem } from "./wheel/WheelItem";
import { QuickMenu } from "./wheel/QuickMenu";

const NEAR_MARGIN_PX = 80;
const MAGNET_RANGE_PX = 60;
const MAGNET_PULL_PX = 6;

type RadialWheelProps = {
  items: NavItem[];
  highlightIndex: number;
  committedIndex: number;
  compact: boolean;
  onBrowse: (index: number) => void;
  onSelect: (index: number) => void;
  onNearChange: (near: boolean) => void;
  prefersReducedMotion: boolean;
  // Low-power device: the machinery follows the wheel but does not idle or spark.
  quiet: boolean;
  onZap: () => void;
};

export function RadialWheel({
  items,
  highlightIndex,
  committedIndex,
  compact,
  onBrowse,
  onSelect,
  onNearChange,
  prefersReducedMotion,
  quiet,
  onZap,
}: RadialWheelProps) {
  const anglePerItem = 360 / items.length;
  const frameRef = useRef<HTMLDivElement | null>(null);
  const backFrameRef = useRef<HTMLDivElement | null>(null);
  const shockRef = useRef<HTMLElement | null>(null);
  const mechHover = useRef(false);
  const mechBurst = useRef<((clientX: number, clientY: number) => void) | null>(null);
  const [rollId, setRollId] = useState(0);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);

  const { wheelRef, itemRefs, dragHandlers } = useWheelRotation({
    count: items.length,
    highlightIndex,
    reduced: prefersReducedMotion,
    frameRef,
    backFrameRef,
    onBrowse,
  });

  const previousCompact = useRef(compact);
  useEffect(() => {
    if (previousCompact.current === compact) return;
    previousCompact.current = compact;
    if (prefersReducedMotion) return;
    // The wheel rolls along as it slides: counter-clockwise going left, clockwise coming back.
    for (const frame of [frameRef.current, backFrameRef.current]) {
      frame?.animate(
        [{ rotate: "0deg" }, { rotate: compact ? "-360deg" : "360deg" }],
        { duration: 700, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
      );
    }
    if (compact) {
      shockRef.current?.animate(
        [
          { transform: "scale(0.94)", opacity: 0.9 },
          { transform: "scale(1.28)", opacity: 0 },
        ],
        { duration: 600, easing: "ease-out" },
      );
      setRollId((value) => value + 1);
    }
  }, [compact, prefersReducedMotion]);

  const handlePointer = useCallback(
    (event: PointerEvent) => {
      const frame = frameRef.current;
      if (!frame) return;
      const rect = frame.getBoundingClientRect();
      const radius = rect.width / 2;
      const dx = event.clientX - (rect.left + radius);
      const dy = event.clientY - (rect.top + rect.height / 2);
      onNearChange(Math.hypot(dx, dy) <= radius + NEAR_MARGIN_PX);
      mechHover.current = Math.hypot(dx, dy) <= radius;

      if (compact || prefersReducedMotion) return;
      const px = Math.max(-1, Math.min(1, dx / (radius * 2))).toFixed(2);
      const py = Math.max(-1, Math.min(1, dy / (radius * 2))).toFixed(2);
      // The page background reads the same two numbers for its small parallax shift.
      document.documentElement.style.setProperty("--bg-px", px);
      document.documentElement.style.setProperty("--bg-py", py);
      for (const layer of [frame, backFrameRef.current]) {
        layer?.style.setProperty("--px", px);
        layer?.style.setProperty("--py", py);
      }

      // Magnetic pull: sockets lean toward a nearby pointer.
      frame.querySelectorAll<HTMLElement>("[data-socket]").forEach((socket) => {
        const box = socket.getBoundingClientRect();
        const mx = event.clientX - (box.left + box.width / 2);
        const my = event.clientY - (box.top + box.height / 2);
        const gap = Math.hypot(mx, my);
        if (gap > MAGNET_RANGE_PX || gap === 0) {
          socket.style.translate = "";
          return;
        }
        const pull = ((MAGNET_RANGE_PX - gap) / MAGNET_RANGE_PX) * MAGNET_PULL_PX;
        socket.style.translate = `${((mx / gap) * pull).toFixed(1)}px ${((my / gap) * pull).toFixed(1)}px`;
      });
    },
    [onNearChange, compact, prefersReducedMotion],
  );

  useEffect(() => {
    window.addEventListener("pointermove", handlePointer);
    window.addEventListener("pointerdown", handlePointer);
    return () => {
      window.removeEventListener("pointermove", handlePointer);
      window.removeEventListener("pointerdown", handlePointer);
    };
  }, [handlePointer]);

  const closeMenu = useCallback(() => setMenu(null), []);
  const menuItem = menu ? items[menu.index] : null;

  const frameStyle = {
    ...accentStyle("violet"),
    width: "var(--wheel-d)",
    height: "var(--wheel-d)",
    // Compact keeps the active icon peeking at the screen edge: icon x ≈ 51px at half scale.
    // --intro-dx/dy/k are set only while the intro plays; at rest they fall back to 0 and 1.
    translate: `calc(${compact ? "51px - 0.75 * var(--wheel-d)" : "-0.62 * var(--wheel-d)"} + var(--intro-dx, 0px)) calc(-50% + var(--intro-dy, 0px))`,
    scale: `calc(${compact ? 0.5 : 1} * var(--intro-k, 1))`,
    transition: "translate 0.7s cubic-bezier(0.16, 1, 0.3, 1), scale 0.7s cubic-bezier(0.16, 1, 0.3, 1)",
  };

  // Two stacked layers with identical geometry so the gears can sit between them:
  // back = glass, rings and the drag area; front = tick ring, icons and labels.
  return (
    <>
      <div
        data-wheel-frame="back"
        ref={backFrameRef}
        data-paused={compact}
        className="accent-shift pointer-events-none fixed top-1/2 left-0 z-[3] origin-center"
        style={frameStyle}
      >
        <div className="relative h-full w-full">
          <WheelMech compact={compact} quiet={quiet} hoverRef={mechHover} burstRef={mechBurst} pulse={committedIndex} />
          <div data-wheel-decor className="absolute inset-0">
            <WheelDecor compact={compact} shockRef={shockRef} />
          </div>
          <div
            aria-hidden="true"
            {...dragHandlers}
            onPointerDown={(event) => {
              dragHandlers.onPointerDown(event);
              mechBurst.current?.(event.clientX, event.clientY);
              onZap();
            }}
            className={`absolute inset-0 touch-none rounded-full ${
              compact ? "pointer-events-none" : "pointer-events-auto cursor-grab active:cursor-grabbing"
            }`}
          />
        </div>
      </div>
      <div
        data-wheel-frame="front"
        ref={frameRef}
        data-wheel-hit
        data-paused={compact}
        className="accent-shift pointer-events-none fixed top-1/2 left-0 z-20 origin-center"
        style={frameStyle}
      >
        <div className="relative h-full w-full">
          <div data-wheel-ui ref={wheelRef} role="group" aria-label="Section wheel" className="absolute inset-0">
            <TickRing count={items.length} compact={compact} />
            {items.map((item, index) => (
              <WheelItem
                key={item.id}
                item={item}
                index={index}
                count={items.length}
                baseAngle={index * anglePerItem}
                highlightIndex={highlightIndex}
                committed={index === committedIndex}
                compact={compact}
                rollId={rollId}
                registerRef={(node) => {
                  itemRefs.current[index] = node;
                }}
                onSelect={onSelect}
                onOpenMenu={(menuIndex, x, y) => setMenu({ index: menuIndex, x, y })}
              />
            ))}
          </div>
        </div>
      </div>
      {menu && menuItem && (
        <QuickMenu item={menuItem} x={menu.x} y={menu.y} onOpen={() => onSelect(menu.index)} onClose={closeMenu} />
      )}
    </>
  );
}
