import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import gsap from "gsap";
import { normalizeDelta, snapIndex } from "@/lib/wheelMath";
import { wheelBus } from "@/lib/wheelBus";

const SETTLE_SECONDS = 1.2;
const INERTIA_MS = 220;

type Options = {
  count: number;
  highlightIndex: number;
  reduced: boolean;
  frameRef: RefObject<HTMLDivElement | null>;
  // The back layer (glass and rings) is a separate element and reads the same speed variables.
  backFrameRef: RefObject<HTMLDivElement | null>;
  onBrowse: (index: number) => void;
};

export function useWheelRotation({ count, highlightIndex, reduced, frameRef, backFrameRef, onBrowse }: Options) {
  const anglePerItem = 360 / count;
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rotation = useRef({ value: 0 });
  const lastValue = useRef(0);
  const tween = useRef<gsap.core.Tween | null>(null);
  const drag = useRef<{ lastAngle: number; lastTime: number; velocity: number } | null>(null);
  const highlightRef = useRef(highlightIndex);

  useEffect(() => {
    highlightRef.current = highlightIndex;
  }, [highlightIndex]);

  const apply = useCallback(
    (value: number) => {
      if (wheelRef.current) wheelRef.current.style.transform = `rotate(${value}deg)`;
      itemRefs.current.forEach((node) => {
        if (node) node.style.transform = `rotate(${-value}deg)`;
      });
      // --spin drives motion blur and glow; --refl slides the glass reflection with the rotation.
      const spin = Math.min(Math.abs(value - lastValue.current) / 6, 1).toFixed(2);
      const refl = (value * 0.35).toFixed(1);
      for (const frame of [frameRef.current, backFrameRef.current]) {
        frame?.style.setProperty("--spin", spin);
        frame?.style.setProperty("--refl", refl);
      }
      lastValue.current = value;
      wheelBus.emit(value);
    },
    [frameRef, backFrameRef],
  );

  const booted = useRef(false);
  const rotateTo = useCallback(
    (index: number) => {
      tween.current?.kill();
      const target = rotation.current.value + normalizeDelta(-index * anglePerItem - rotation.current.value);
      // The first placement (from the URL) is a jump, not a spin.
      const instant = !booted.current;
      booted.current = true;
      if (reduced || instant) {
        rotation.current.value = target;
        apply(target);
        return;
      }
      tween.current = gsap.to(rotation.current, {
        value: target,
        duration: SETTLE_SECONDS,
        ease: "elastic.out(1, 0.6)",
        onUpdate: () => apply(rotation.current.value),
        onComplete: () => {
          frameRef.current?.style.setProperty("--spin", "0");
          backFrameRef.current?.style.setProperty("--spin", "0");
        },
      });
    },
    [anglePerItem, reduced, apply, frameRef, backFrameRef],
  );

  useEffect(() => {
    rotateTo(highlightIndex);
    return () => {
      tween.current?.kill();
    };
  }, [highlightIndex, rotateTo]);

  const angleAt = (event: ReactPointerEvent) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return (Math.atan2(event.clientY - (rect.top + rect.height / 2), event.clientX - (rect.left + rect.width / 2)) * 180) / Math.PI;
  };

  const release = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    drag.current = null;
    const index = snapIndex(rotation.current.value, state.velocity, INERTIA_MS, anglePerItem, count);
    if (index === highlightRef.current) rotateTo(index);
    else onBrowse(index);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const dragHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      tween.current?.kill();
      drag.current = { lastAngle: angleAt(event), lastTime: performance.now(), velocity: 0 };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      if (!state) return;
      const angle = angleAt(event);
      const delta = normalizeDelta(angle - state.lastAngle);
      const now = performance.now();
      state.velocity = 0.7 * state.velocity + 0.3 * (delta / Math.max(now - state.lastTime, 1));
      state.lastAngle = angle;
      state.lastTime = now;
      rotation.current.value += delta;
      apply(rotation.current.value);
    },
    onPointerUp: release,
    onPointerCancel: release,
  };

  return { wheelRef, itemRefs, dragHandlers };
}
