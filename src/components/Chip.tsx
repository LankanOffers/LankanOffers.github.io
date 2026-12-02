"use client";

import type { ReactNode } from "react";

/** Toggle chip (aria-pressed). At least 44px tall for touch. */
export function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
        pressed ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-ink hover:bg-subtle"
      }`}
    >
      {pressed && (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <path d="m5 12 5 5L20 7" />
        </svg>
      )}
      {children}
    </button>
  );
}
