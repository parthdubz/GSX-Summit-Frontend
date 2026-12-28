import type { ComponentType } from "react";
import type { IntroStageProps } from "@/components/intro/IntroStage";
import type { createIntroRuntime } from "./runtime";

export interface LoadedIntro {
  IntroStage: ComponentType<IntroStageProps>;
  createIntroRuntime: typeof createIntroRuntime;
}

let pending: Promise<LoadedIntro> | null = null;

// Stage, timeline, beats, sound and effects live in this one lazy chunk; nothing of it loads unless the intro is going to play.
export function loadIntro(): Promise<LoadedIntro> {
  pending ??= Promise.all([import("@/components/intro/IntroStage"), import("./runtime")]).then(([stage, runtime]) => ({
    IntroStage: stage.IntroStage,
    createIntroRuntime: runtime.createIntroRuntime,
  }));
  pending.catch(() => {
    pending = null;
  });
  return pending;
}
