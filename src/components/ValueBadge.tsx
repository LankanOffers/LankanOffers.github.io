"use client";

import type { Offer } from "@/data/types";
import { valueBadgeText } from "@/lib/format";
import { useApp } from "./AppProvider";

export function ValueBadge({ offer, muted = false, size = "md" }: { offer: Offer; muted?: boolean; size?: "md" | "lg" }) {
  const { t } = useApp();
  const tone = muted ? "bg-subtle text-ink-muted" : "bg-accent text-on-accent";
  const text = size === "lg" ? "text-xl px-4 py-2" : "text-base px-3 py-1.5";
  return <span className={`${tone} ${text} inline-block rounded-xl font-bold leading-tight tracking-tight`}>{valueBadgeText(offer, t)}</span>;
}
