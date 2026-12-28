export type AnalyticsEvent =
  | { name: "section_browse"; id: string }
  | { name: "section_commit"; id: string }
  | { name: "palette_open" }
  | { name: "share"; id: string }
  | { name: "intro_start" | "intro_skip" | "intro_complete" | "intro_fallback"; mode: string; ms?: number };

type Handler = (event: AnalyticsEvent) => void;

let handler: Handler | null = null;

// No vendor is wired in: call setAnalyticsHandler once at startup to forward events to one.
export function setAnalyticsHandler(next: Handler | null) {
  handler = next;
}

export function track(event: AnalyticsEvent) {
  handler?.(event);
}
