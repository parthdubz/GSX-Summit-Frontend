import type { CSSProperties } from "react";

// Tailwind's default palette values. The UI is written against the violet tokens;
// overriding those tokens on <main> re-themes every utility beneath it.
const PALETTES = {
  violet: { 50: "#f5f3ff", 100: "#ede9fe", 200: "#ddd6fe", 300: "#c4b5fd", 400: "#a78bfa", 500: "#8b5cf6", 700: "#6d28d9", 900: "#4c1d95" },
  cyan: { 50: "#ecfeff", 100: "#cffafe", 200: "#a5f3fc", 300: "#67e8f9", 400: "#22d3ee", 500: "#06b6d4", 700: "#0e7490", 900: "#164e63" },
  amber: { 50: "#fffbeb", 100: "#fef3c7", 200: "#fde68a", 300: "#fcd34d", 400: "#fbbf24", 500: "#f59e0b", 700: "#b45309", 900: "#78350f" },
  emerald: { 50: "#ecfdf5", 100: "#d1fae5", 200: "#a7f3d0", 300: "#6ee7b7", 400: "#34d399", 500: "#10b981", 700: "#047857", 900: "#064e3b" },
  fuchsia: { 50: "#fdf4ff", 100: "#fae8ff", 200: "#f5d0fe", 300: "#f0abfc", 400: "#e879f9", 500: "#d946ef", 700: "#a21caf", 900: "#701a75" },
  rose: { 50: "#fff1f2", 100: "#ffe4e6", 200: "#fecdd3", 300: "#fda4af", 400: "#fb7185", 500: "#f43f5e", 700: "#be123c", 900: "#881337" },
} as const;

export type Accent = keyof typeof PALETTES;

export function accentStyle(accent: Accent): CSSProperties {
  return Object.fromEntries(
    Object.entries(PALETTES[accent]).map(([shade, color]) => [`--color-violet-${shade}`, color]),
  ) as CSSProperties;
}
