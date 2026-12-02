import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "accent" | "warning" | "danger";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-subtle text-ink-muted border-line",
  accent: "bg-accent-soft text-accent-strong border-transparent dark:text-accent-strong",
  warning: "bg-warning-soft text-warning border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
};

/** Text badge. Meaning is always carried by the text, never colour alone. */
export function Badge({ tone = "neutral", icon, children }: { tone?: BadgeTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`${TONES[tone]} inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium`}>
      {icon}
      {children}
    </span>
  );
}
