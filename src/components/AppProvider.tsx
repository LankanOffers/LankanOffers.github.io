"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Merchant } from "@/data/types";
import { createTranslator, isLocale, type Locale, type Translate } from "@/i18n";
import { useStoredList, useStoredString } from "@/hooks/useStored";
import { useToday } from "@/hooks/useToday";
import { indexMerchants } from "@/lib/filter";
import { storage, STORAGE_KEYS, toggleInList } from "@/lib/storage";

interface AppContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  today: string;
  /** When this copy of the site was built (ISO timestamp). */
  builtAt: string;
  merchants: readonly Merchant[];
  merchantsById: ReadonlyMap<string, Merchant>;
  favourites: string[];
  toggleFavourite: (offerId: string) => void;
  myCards: string[];
  setMyCards: (bankIds: string[]) => void;
  /** false when the browser blocks localStorage (data then lives only for this page view) */
  storagePersistent: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  merchants,
  buildToday,
  builtAt,
  children,
}: {
  merchants: Merchant[];
  buildToday: string;
  builtAt: string;
  children: ReactNode;
}) {
  const today = useToday(buildToday);
  const storedLocale = useStoredString(STORAGE_KEYS.locale);
  const locale: Locale = isLocale(storedLocale) ? storedLocale : "en";
  const [favourites, setFavourites] = useStoredList(STORAGE_KEYS.favourites);
  const [rawCards, setMyCardsRaw] = useStoredList(STORAGE_KEYS.myCards);
  const [storagePersistent, setStoragePersistent] = useState(true);

  const merchantsById = useMemo(() => indexMerchants(merchants), [merchants]);
  const myCards = useMemo(
    () => rawCards.filter((id) => merchantsById.get(id)?.type === "bank"),
    [rawCards, merchantsById],
  );

  useEffect(() => {
    setStoragePersistent(storage.isPersistent());
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    storage.set(STORAGE_KEYS.locale, next);
  }, []);

  const toggleFavourite = useCallback(
    (offerId: string) => setFavourites(toggleInList(favourites, offerId)),
    [favourites, setFavourites],
  );

  const t = useMemo(() => createTranslator(locale), [locale]);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      today,
      builtAt,
      merchants,
      merchantsById,
      favourites,
      toggleFavourite,
      myCards,
      setMyCards: setMyCardsRaw,
      storagePersistent,
    }),
    [locale, setLocale, t, today, builtAt, merchants, merchantsById, favourites, toggleFavourite, myCards, setMyCardsRaw, storagePersistent],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
