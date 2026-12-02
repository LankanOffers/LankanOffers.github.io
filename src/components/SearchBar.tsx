"use client";

import { useId } from "react";
import { useApp } from "./AppProvider";
import { CloseIcon, SearchIcon } from "./Icons";

export function SearchBar({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useApp();
  const id = useId();
  return (
    <form role="search" onSubmit={(e) => e.preventDefault()} className="relative">
      <label htmlFor={id} className="sr-only">
        {t("search.label")}
      </label>
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
      <input
        id={id}
        type="search"
        inputMode="search"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={100}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("search.placeholder")}
        className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-12 text-base shadow-sm placeholder:text-ink-muted focus:border-accent focus:outline-none focus-visible:outline-3 focus-visible:outline-accent [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("search.clear")}
          className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted hover:bg-subtle"
        >
          <CloseIcon width={18} height={18} />
        </button>
      )}
    </form>
  );
}
