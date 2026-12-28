"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { track } from "@/lib/analytics";
import { replayIntro } from "@/lib/intro/replay";
import { getPreference, setPreference, subscribePreference, type PerfPreference } from "@/lib/perfMode";
import type { NavItem } from "@/lib/navConfig";

type Mode = "closed" | "palette" | "help";

type CommandPaletteProps = {
  items: NavItem[];
  accent: CSSProperties;
  onSelect: (index: number) => void;
};

const PERF_CHOICES: { value: PerfPreference; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "full", label: "Full" },
  { value: "lite", label: "Lite" },
];

const SHORTCUTS: [string, string][] = [
  ["↑ ↓ / scroll", "Turn the wheel"],
  ["1 – 6", "Jump to a section on the wheel"],
  ["Enter / click", "Open the highlighted section"],
  ["Ctrl K", "Search sections"],
  ["?", "Show this help"],
  ["Esc", "Close"],
];

export function CommandPalette({ items, accent, onSelect }: CommandPaletteProps) {
  const [mode, setMode] = useState<Mode>("closed");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const preference = useSyncExternalStore(subscribePreference, getPreference, () => "auto" as const);

  // "Replay intro" is one more command in the same list; it shows for an empty search or one that matches it.
  const showReplay = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return !needle || "replay intro".includes(needle);
  }, [query]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !needle || item.label.toLowerCase().includes(needle) || item.content.title.toLowerCase().includes(needle));
  }, [items, query]);

  const close = () => {
    setMode("closed");
    setQuery("");
    setCursor(0);
  };

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        track({ name: "palette_open" });
        setMode("palette");
        return;
      }
      const typing = event.target instanceof HTMLElement && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA" || event.target.isContentEditable);
      if (event.key === "?" && !typing && mode === "closed") {
        setMode("help");
      }
    };
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [mode]);

  useEffect(() => {
    if (mode === "closed") return;
    // The help card has no inputs, so while it is open the wheel's own key handling is shut out entirely.
    const handleCapture = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        return;
      }
      if (mode === "help" && event.key !== "Tab") event.stopPropagation();
    };
    window.addEventListener("keydown", handleCapture, true);
    (mode === "palette" ? inputRef.current : closeRef.current)?.focus();
    return () => window.removeEventListener("keydown", handleCapture, true);
  }, [mode]);

  if (mode === "closed") return null;

  const choose = (index: number) => {
    close();
    onSelect(index);
  };

  return createPortal(
    <div
      className="accent-shift fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[18vh] backdrop-blur-sm"
      style={accent}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === "palette" ? "Search sections" : "Keyboard shortcuts"}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-violet-400/30 bg-black/85 shadow-[0_0_80px_color-mix(in_oklab,var(--color-violet-500)_30%,transparent)] backdrop-blur-xl"
      >
        {mode === "palette" ? (
          <>
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setCursor(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setCursor((value) => Math.min(value + 1, results.length + (showReplay ? 1 : 0) - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setCursor((value) => Math.max(value - 1, 0));
                } else if (event.key === "Enter" && results[cursor]) {
                  event.preventDefault();
                  choose(results[cursor].index);
                } else if (event.key === "Enter" && showReplay && cursor === results.length) {
                  event.preventDefault();
                  replayIntro();
                }
              }}
              placeholder="Jump to a section…"
              aria-label="Search sections"
              className="w-full border-b border-violet-400/20 bg-transparent px-5 py-4 text-sm text-violet-50 outline-none placeholder:text-violet-300/40"
            />
            <ul role="listbox" className="max-h-64 overflow-y-auto p-2">
              {results.length === 0 && !showReplay && <li className="px-3 py-3 text-xs text-violet-300/60">No matching section.</li>}
              {results.map(({ item, index }, position) => {
                const Icon = item.icon;
                return (
                  <li key={item.id} role="option" aria-selected={position === cursor}>
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseEnter={() => setCursor(position)}
                      onClick={() => choose(index)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                        position === cursor ? "bg-violet-500/25 text-violet-50" : "text-violet-200/80"
                      }`}
                    >
                      <Icon size={16} />
                      {item.label}
                      <kbd className="ml-auto font-mono text-[10px] text-violet-300/50">{index + 1}</kbd>
                    </button>
                  </li>
                );
              })}
              {showReplay && (
                <li role="option" aria-selected={cursor === results.length}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setCursor(results.length)}
                    onClick={replayIntro}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                      cursor === results.length ? "bg-violet-500/25 text-violet-50" : "text-violet-200/80"
                    }`}
                  >
                    Replay intro
                  </button>
                </li>
              )}
            </ul>
            <div role="group" aria-label="Visual effects" className="flex items-center gap-2 border-t border-violet-400/20 px-4 py-2.5 text-xs text-violet-200/80">
              <span className="mr-auto">Effects</span>
              {PERF_CHOICES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={preference === value}
                  onClick={() => setPreference(value)}
                  className={`rounded-md px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-violet-200 ${
                    preference === value ? "bg-violet-500/30 text-violet-50" : "hover:bg-violet-500/15"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-violet-50">Keyboard shortcuts</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
              {SHORTCUTS.map(([keys, action]) => (
                <div key={keys} className="contents">
                  <dt className="font-mono text-violet-200">{keys}</dt>
                  <dd className="text-violet-200/70">{action}</dd>
                </div>
              ))}
            </dl>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              className="mt-4 rounded-lg border border-violet-400/30 px-3 py-1.5 text-xs text-violet-100 hover:bg-violet-500/20"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
