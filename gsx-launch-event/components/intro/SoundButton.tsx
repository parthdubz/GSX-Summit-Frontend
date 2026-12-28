"use client";

import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { soundStatus, subscribeStatus } from "@/lib/intro/audio/controller";
import { getSoundOn, setSoundOn, subscribeSound } from "@/lib/intro/audio/store";

// The intro starts silent. This is the one control for the intro's sound; the page's own toggle shares the same stored choice.
export function SoundButton() {
  const on = useSyncExternalStore(subscribeSound, getSoundOn, () => false);
  const status = useSyncExternalStore(subscribeStatus, soundStatus, () => "off");
  return (
    <button
      type="button"
      data-intro-sound
      data-sound={status}
      onClick={() => setSoundOn(!on)}
      // Any other key skips the intro; Enter and Space here only toggle the sound.
      onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && event.stopPropagation()}
      aria-pressed={on}
      aria-label={on ? "Turn intro sound off" : "Turn intro sound on"}
      title={on ? "Sound: on" : "Sound: off"}
      className="intro-sound fixed top-[max(1rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] z-[70] rounded-full border border-white/60 bg-black/80 p-2.5 text-white backdrop-blur-md hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200"
    >
      {on ? <Volume2 size={16} /> : <VolumeX size={16} />}
    </button>
  );
}
