"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX, Waves } from "lucide-react";
import { CosmicBackground } from "@/components/CosmicBackground";
import { RadialWheel } from "@/components/RadialWheel";
import { Beam } from "@/components/Beam";
import dynamic from "next/dynamic";
import { ContentPanel } from "@/components/ContentPanel";
import { useIntro } from "@/hooks/useIntro";
import { useRadialNav } from "@/hooks/useRadialNav";
import { usePerformanceMode, type PerfTier } from "@/hooks/usePerformanceMode";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { quality } from "@/lib/intro/quality";
import { accentStyle } from "@/lib/accents";
import { getShockwave, setShockwave, subscribePreference } from "@/lib/perfMode";
import { NAV_ITEMS } from "@/lib/navConfig";
import { playTick } from "@/lib/soundLazy";
import { SoundButton } from "@/components/intro/SoundButton";
import { getSoundOn, setSoundOn, subscribeSound } from "@/lib/intro/audio/store";

// Opened on demand (Ctrl+K), so it loads after the first paint instead of with it.
const CommandPalette = dynamic(() => import("@/components/CommandPalette").then((module) => module.CommandPalette), { ssr: false });

const NAV_IDS = NAV_ITEMS.map((item) => item.id);

// The projection beam is parked, not deleted: flip to true to bring it back.
const SHOW_BEAM = false;

// The wheel's shrink-to-the-edge on commit is parked, not deleted: flip to true to bring it back.
const SHRINK_WHEEL = false;

export default function Home() {
  const intro = useIntro();
  const { activeIndex, highlightIndex, compact: navCompact, ready, commit, browse, setNear, containerRef } = useRadialNav(NAV_IDS, intro.phase !== "live");
  const compact = SHRINK_WHEEL && navCompact;
  const prefersReducedMotion = usePrefersReducedMotion();
  const perfTier = usePerformanceMode();
  // Reduced motion always gets the quietest tier, whatever the device or the saved override says.
  const tier: PerfTier = prefersReducedMotion ? "minimal" : perfTier;
  useEffect(() => quality.setFloor(tier), [tier]);
  const soundOn = useSyncExternalStore(subscribeSound, getSoundOn, () => false);
  const shockwaveOn = useSyncExternalStore(subscribePreference, getShockwave, () => true);
  const activeItem = NAV_ITEMS[activeIndex];
  const pending = highlightIndex !== activeIndex ? NAV_ITEMS[highlightIndex] : null;

  const previousHighlight = useRef(highlightIndex);
  useEffect(() => {
    // A scroll step opens its section in the same render, so the chord covers it; only browsing ticks.
    if (previousHighlight.current !== highlightIndex && highlightIndex !== activeIndex && soundOn) playTick("step", highlightIndex);
    previousHighlight.current = highlightIndex;
  }, [highlightIndex, activeIndex, soundOn]);

  const previousActive = useRef(activeIndex);
  useEffect(() => {
    if (previousActive.current !== activeIndex && soundOn) playTick("commit", activeIndex);
    previousActive.current = activeIndex;
  }, [activeIndex, soundOn]);

  const previousCompact = useRef(compact);
  useEffect(() => {
    if (previousCompact.current && !compact && soundOn) playTick("whoosh");
    previousCompact.current = compact;
  }, [compact, soundOn]);

  useEffect(() => {
    document.title = `${activeItem.label} · GSX Launch Event`;
  }, [activeItem.label]);

  // Marks that every effect above (key and wheel listeners included) has run; e2e tests wait for it.
  useEffect(() => {
    if (ready) containerRef.current?.setAttribute("data-ready", "");
  }, [containerRef, ready]);

  const [wheelHover, setWheelHover] = useState(false);
  const accent = accentStyle("violet");

  return (
    <main
      ref={containerRef}
      data-intro-phase={intro.phase}
      data-intro-mode={intro.look}
      data-intro-boot={intro.phase === "boot" ? "" : undefined}
      data-perf={tier === "full" ? undefined : tier === "lite" ? "low" : "min"}
      className="accent-shift relative min-h-screen overflow-hidden"
      style={accent}
    >
      <CosmicBackground />
      {intro.phase === "intro" && intro.Stage && <intro.Stage mode={intro.mode} lite={tier !== "full"} progress={intro.progress} onSkip={intro.skip} />}
      {intro.phase === "intro" && <SoundButton />}
      {ready && SHOW_BEAM && <Beam compact={compact} commitKey={activeIndex} />}
      {ready && <RadialWheel
        items={NAV_ITEMS}
        highlightIndex={highlightIndex}
        committedIndex={activeIndex}
        compact={compact}
        onBrowse={browse}
        onSelect={commit}
        onNearChange={(near) => {
          setNear(near);
          setWheelHover(near);
        }}
        prefersReducedMotion={prefersReducedMotion}
        quiet={tier !== "full"}
        onZap={() => {
          if (soundOn) playTick("zap");
        }}
      />}
      {ready && (
        <ContentPanel
          item={activeItem}
          index={activeIndex}
          count={NAV_ITEMS.length}
          prefersReducedMotion={prefersReducedMotion}
        />
      )}
      <div
        aria-hidden="true"
        data-dim
        data-intro-hide
        className="pointer-events-none fixed inset-0 z-[2] bg-black/60 transition-opacity duration-300"
        style={{ opacity: wheelHover ? 1 : 0 }}
      />
      <button
        type="button"
        onClick={() => document.getElementById("content")?.focus()}
        className="fixed top-3 left-1/2 z-40 -translate-x-1/2 -translate-y-20 rounded-full bg-violet-200 px-4 py-2 text-xs font-semibold text-black transition-transform focus-visible:translate-y-0"
      >
        Skip to content
      </button>
      <CommandPalette items={NAV_ITEMS} accent={accent} onSelect={commit} />
      <button
        type="button"
        data-intro-hide
        onClick={() => setShockwave(!shockwaveOn)}
        aria-pressed={shockwaveOn}
        aria-label={shockwaveOn ? "Turn shockwave off" : "Turn shockwave on"}
        title={shockwaveOn ? "Shockwave: on" : "Shockwave: off"}
        className={`fixed right-[max(3.75rem,calc(env(safe-area-inset-right)+3.75rem))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 rounded-full border border-violet-400/30 bg-black/50 p-2 backdrop-blur-md transition-colors hover:text-violet-50 focus-visible:outline-2 focus-visible:outline-violet-200 ${
          shockwaveOn ? "text-violet-200" : "text-violet-200/40 line-through"
        }`}
      >
        <Waves size={16} />
      </button>
      <button
        type="button"
        data-intro-hide
        onClick={() => setSoundOn(!soundOn)}
        aria-pressed={soundOn}
        aria-label={soundOn ? "Mute wheel sounds" : "Enable wheel sounds"}
        className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 rounded-full border border-violet-400/30 bg-black/50 p-2 text-violet-200 backdrop-blur-md transition-colors hover:text-violet-50 focus-visible:outline-2 focus-visible:outline-violet-200"
      >
        {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <p
        role="status"
        data-intro-hide
        className={`pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-violet-400/30 bg-black/60 px-4 py-2 text-xs text-violet-100 backdrop-blur-md transition-opacity duration-300 ${
          pending ? "opacity-100" : "opacity-0"
        }`}
      >
        {pending && <>Press <kbd className="font-semibold">Enter</kbd> or click to open {pending.label}</>}
      </p>
    </main>
  );
}
