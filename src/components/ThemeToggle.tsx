"use client";

import { useEffect } from "react";
import { useStoredString } from "@/hooks/useStored";
import { storage, STORAGE_KEYS } from "@/lib/storage";
import { useApp } from "./AppProvider";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

type Theme = "light" | "dark" | "system";
const ORDER: Theme[] = ["system", "light", "dark"];

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b1120" : "#0f766e");
}

/**
 * Cycles System → Light → Dark. The initial class is set before first paint by
 * public/theme-init.js, so there is no flash of the wrong theme.
 */
export function ThemeToggle() {
  const { t } = useApp();
  const stored = useStoredString(STORAGE_KEYS.theme);
  const theme: Theme = stored === "light" || stored === "dark" ? stored : "system";

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length] as Theme;
  const Icon = theme === "light" ? SunIcon : theme === "dark" ? MoonIcon : MonitorIcon;

  return (
    <button
      type="button"
      onClick={() => storage.set(STORAGE_KEYS.theme, next)}
      aria-label={`${t("theme.label")}: ${t(`theme.${theme}`)}`}
      title={`${t("theme.label")}: ${t(`theme.${theme}`)}`}
      className="inline-flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
    >
      <Icon />
    </button>
  );
}
