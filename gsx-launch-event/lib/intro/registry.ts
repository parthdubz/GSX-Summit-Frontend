import type { ReactorCoreHandle } from "@/components/intro/ReactorCore";
import type { Debris } from "./debris";
import type { FieldLines } from "./fieldLines";
import type { Fx } from "./fx";
import type { Impact } from "./wheelImpact";
import type { Title } from "./title";

// The stage mounts after the timeline starts, so beats look their targets up here when they fire.
export const registry: {
  core: ReactorCoreHandle | null;
  lines: FieldLines | null;
  debris: Debris | null;
  fx: Fx | null;
  impact: Impact | null;
  backlight: HTMLElement | null;
  root: HTMLElement | null;
  box: HTMLElement | null;
  flash: HTMLElement | null;
  layers: HTMLElement[];
  titleHost: HTMLElement | null;
  title: Title | null;
} = {
  core: null,
  lines: null,
  debris: null,
  fx: null,
  impact: null,
  backlight: null,
  root: null,
  box: null,
  flash: null,
  layers: [],
  titleHost: null,
  title: null,
};
