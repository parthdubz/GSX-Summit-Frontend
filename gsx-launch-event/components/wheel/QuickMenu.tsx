"use client";

import { useEffect, useRef, useState } from "react";
import type { NavItem } from "@/lib/navConfig";
import { track } from "@/lib/analytics";

type QuickMenuProps = {
  item: NavItem;
  x: number;
  y: number;
  onOpen: () => void;
  onClose: () => void;
};

const MENU_BUTTON =
  "rounded-md px-3 py-1.5 text-left text-xs text-violet-100 transition-colors hover:bg-violet-500/25 focus-visible:bg-violet-500/25 focus-visible:outline-none";

export function QuickMenu({ item, x, y, onOpen, onClose }: QuickMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeydown);
    menuRef.current?.querySelector("button")?.focus();
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeydown);
    };
  }, [onClose]);

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#${item.id}`);
    setCopied(true);
    window.setTimeout(onClose, 700);
  };

  const share = async () => {
    track({ name: "share", id: item.id });
    await navigator.share({ title: `${item.label} · GSX Launch Event`, url: `${window.location.origin}${window.location.pathname}#${item.id}` }).catch(() => {});
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`${item.label} actions`}
      className="fixed z-50 flex w-36 flex-col gap-0.5 rounded-xl border border-violet-400/30 bg-black/85 p-1.5 shadow-[0_0_40px_color-mix(in_oklab,var(--color-violet-500)_30%,transparent)] backdrop-blur-md"
      style={{ left: x, top: y }}
    >
      <button type="button" role="menuitem" className={MENU_BUTTON} onClick={() => { onOpen(); onClose(); }}>
        Open {item.label}
      </button>
      <button type="button" role="menuitem" className={MENU_BUTTON} onClick={copyLink}>
        {copied ? "Link copied" : "Copy link"}
      </button>
      {typeof navigator.share === "function" && (
        <button type="button" role="menuitem" className={MENU_BUTTON} onClick={share}>
          Share…
        </button>
      )}
    </div>
  );
}
