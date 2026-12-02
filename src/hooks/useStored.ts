"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseStringList, serializeStringList, storage } from "@/lib/storage";

/** Raw string from safe storage. Returns null on the server and on the first hydration pass. */
export function useStoredString(key: string): string | null {
  const subscribe = useCallback(
    (onChange: () => void) =>
      storage.subscribe((changed) => {
        if (changed === key) onChange();
      }),
    [key],
  );
  return useSyncExternalStore(
    subscribe,
    () => storage.get(key),
    () => null,
  );
}

/** A string[] kept in storage as JSON (favourites, my cards). */
export function useStoredList(key: string): [string[], (next: string[]) => void] {
  const raw = useStoredString(key);
  const value = useMemo(() => parseStringList(raw), [raw]);
  const set = useCallback((next: string[]) => storage.set(key, serializeStringList(next)), [key]);
  return [value, set];
}
