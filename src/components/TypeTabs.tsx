"use client";

import { MERCHANT_TYPES } from "@/data/types";
import type { TypeFilter } from "@/lib/filter";
import { useApp } from "./AppProvider";

const OPTIONS: readonly TypeFilter[] = ["all", ...MERCHANT_TYPES];

/** Merchant-type switcher. Implemented as a group of pressed buttons (they filter one list, so they are not ARIA tabs). */
export function TypeTabs({ value, onChange }: { value: TypeFilter; onChange: (value: TypeFilter) => void }) {
  const { t } = useApp();
  return (
    <div role="group" aria-label={t("filters.type")} className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <div className="flex w-max gap-2">
        {OPTIONS.map((option) => {
          const pressed = value === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(option)}
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${
                pressed ? "bg-ink text-canvas" : "border border-line bg-surface text-ink hover:bg-subtle"
              }`}
            >
              {option === "supermarket" ? t("type.supermarket.short") : t(`type.${option}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
