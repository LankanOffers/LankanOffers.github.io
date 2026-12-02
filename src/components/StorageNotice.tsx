"use client";

import { useApp } from "./AppProvider";

/** Tells the visitor when favourites and cards can't be saved (storage blocked). */
export function StorageNotice() {
  const { t, storagePersistent } = useApp();
  if (storagePersistent) return null;
  return (
    <p role="note" className="mx-auto mt-3 max-w-[90rem] px-4 text-sm text-ink-muted sm:px-6">
      {t("storage.unavailable")}
    </p>
  );
}
