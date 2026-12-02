/**
 * localStorage wrapper that never throws. Safari private mode, disabled cookies
 * and some in-app browsers block or limit storage; the app then keeps working
 * with an in-memory copy for the current page view.
 */

export const STORAGE_KEYS = {
  favourites: "lo:favourites",
  myCards: "lo:my-cards",
  theme: "lo:theme",
  locale: "lo:locale",
  visits: "lo:visits",
  sampleBannerDismissed: "lo:sample-banner-dismissed",
  installDismissed: "lo:install-dismissed",
} as const;

type Listener = (key: string) => void;

export interface SafeStorage {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove(key: string): boolean;
  /** true when the real backend accepts writes */
  isPersistent(): boolean;
  subscribe(listener: Listener): () => void;
  /** Tell subscribers a key changed elsewhere (e.g. in another tab). */
  notify(key: string): void;
}

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createSafeStorage(getBackend: () => StorageBackend | null): SafeStorage {
  const memory = new Map<string, string>();
  const listeners = new Set<Listener>();
  let persistent: boolean | null = null;

  const backend = (): StorageBackend | null => {
    try {
      return getBackend();
    } catch {
      return null;
    }
  };

  const emit = (key: string) => {
    for (const listener of listeners) listener(key);
  };

  return {
    get(key) {
      if (memory.has(key)) return memory.get(key) ?? null;
      try {
        return backend()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      let ok = false;
      try {
        const b = backend();
        if (b) {
          b.setItem(key, value);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (ok) memory.delete(key);
      else memory.set(key, value);
      emit(key);
      return ok;
    },
    remove(key) {
      memory.delete(key);
      let ok = false;
      try {
        const b = backend();
        if (b) {
          b.removeItem(key);
          ok = true;
        }
      } catch {
        ok = false;
      }
      emit(key);
      return ok;
    },
    isPersistent() {
      if (persistent !== null) return persistent;
      try {
        const b = backend();
        if (!b) return (persistent = false);
        const probe = "lo:probe";
        b.setItem(probe, "1");
        b.removeItem(probe);
        persistent = true;
      } catch {
        persistent = false;
      }
      return persistent;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    notify(key) {
      emit(key);
    },
  };
}

export const storage: SafeStorage = createSafeStorage(() =>
  typeof window === "undefined" ? null : window.localStorage,
);

/** Notify subscribers when another tab changes storage. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key) storage.notify(event.key);
  });
}

/** Parses a JSON array of strings; anything else becomes []. */
export function parseStringList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function serializeStringList(values: readonly string[]): string {
  return JSON.stringify([...new Set(values)]);
}

export function toggleInList(values: readonly string[], value: string): string[] {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}
