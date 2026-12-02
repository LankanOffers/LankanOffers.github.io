"use client";

import { useId } from "react";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/i18n";
import { useApp } from "./AppProvider";

export function LanguageSwitcher() {
  const { t, locale, setLocale } = useApp();
  const id = useId();
  return (
    <div className="flex items-center">
      <label htmlFor={id} className="sr-only">
        {t("language.label")}
      </label>
      <select
        id={id}
        value={locale}
        onChange={(e) => {
          if (isLocale(e.target.value)) setLocale(e.target.value);
        }}
        className="h-11 max-w-[6.5rem] rounded-xl border border-line bg-surface px-2 text-sm"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </div>
  );
}
