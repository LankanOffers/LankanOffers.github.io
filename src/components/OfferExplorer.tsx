"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Offer } from "@/data/types";
import { countActiveFilters, DEFAULT_FILTERS, filterOffers, type FilterState, type SortKey } from "@/lib/filter";
import { sortOffers, SORT_KEYS } from "@/lib/sort";
import { uniqueCategories } from "@/lib/offers";
import { decodeFilters, readOfferParam, toSearchString } from "@/lib/url-state";
import { track } from "@/lib/analytics";
import { plural } from "@/i18n";
import { useApp } from "./AppProvider";
import { Dialog } from "./Dialog";
import { EmptyState } from "./EmptyState";
import { FilterChips } from "./FilterChips";
import { FilterPanel } from "./FilterPanel";
import { HeroStats } from "./HeroStats";
import { CloseIcon, FilterIcon } from "./Icons";
import { MyCardsDialog } from "./MyCardsDialog";
import { OfferCard } from "./OfferCard";
import { OfferDetail } from "./OfferDetail";
import { SampleDataBanner } from "./SampleDataBanner";
import { SearchBar } from "./SearchBar";
import { TypeTabs } from "./TypeTabs";

const PAGE_SIZE = 24;
const SEARCH_DEBOUNCE_MS = 200;

export function OfferExplorer({ offers }: { offers: Offer[] }) {
  const { t, today, merchantsById, myCards } = useApp();
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [openOfferId, setOpenOfferId] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const hydratedFromUrl = useRef(false);
  const drawerTitleId = useId();
  const sortId = useId();
  const resultsHeadingId = useId();

  const categories = useMemo(() => uniqueCategories(offers), [offers]);
  const offersById = useMemo(() => new Map(offers.map((o) => [o.id, o])), [offers]);

  // Restore state from the URL (shared links, reloads, back/forward).
  useEffect(() => {
    const apply = () => {
      const next = decodeFilters(window.location.search);
      setFilters(next);
      setSearchInput(next.q);
      setOpenOfferId(readOfferParam(window.location.search));
    };
    apply();
    hydratedFromUrl.current = true;
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
  }, []);

  // Mirror state into the URL so any filtered view can be shared.
  useEffect(() => {
    if (!hydratedFromUrl.current) return;
    const search = toSearchString(filters, openOfferId);
    if (search !== window.location.search) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}`);
    }
  }, [filters, openOfferId]);

  // Debounce typing into the search box.
  useEffect(() => {
    if (searchInput === filters.q) return;
    const timer = window.setTimeout(() => setFilters((f) => ({ ...f, q: searchInput })), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.q]);

  const results = useMemo(() => {
    const filtered = filterOffers(offers, filters, { merchantsById, today, myCards });
    return sortOffers(filtered, filters.sort, today);
  }, [offers, filters, merchantsById, today, myCards]);

  // Reset paging when the result set changes.
  useEffect(() => setVisible(PAGE_SIZE), [filters]);

  // Announce result counts politely after filtering settles.
  useEffect(() => {
    if (!hydratedFromUrl.current) return;
    const timer = window.setTimeout(() => setAnnouncement(plural(t, "results.count", results.length)), 400);
    return () => window.clearTimeout(timer);
  }, [results.length, t]);

  const update = useCallback((patch: Partial<FilterState>) => setFilters((f) => ({ ...f, ...patch })), []);

  const clearAll = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
    setSearchInput("");
  }, [filters.sort]);

  const handleChipChange = useCallback(
    (patch: Partial<FilterState>) => {
      if (patch.q !== undefined) setSearchInput(patch.q);
      update(patch);
    },
    [update],
  );

  const openOffer = useCallback((id: string) => {
    setOpenOfferId(id);
    track({ name: "offer_open", offerId: id });
  }, []);

  const selectedOffer = openOfferId ? (offersById.get(openOfferId) ?? null) : null;
  const activeCount = countActiveFilters(filters);
  const sampleVisible = results.some((o) => o.isSample);
  const countText = plural(t, "results.count", results.length);

  const panel = (
    <FilterPanel state={filters} onChange={update} categories={categories} onManageCards={() => setCardsOpen(true)} />
  );

  return (
    <>
      <HeroStats offers={offers} />

      <div className="sticky top-14 z-20 -mx-4 bg-canvas/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-canvas/80 lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <SearchBar value={searchInput} onChange={setSearchInput} />
      </div>

      <div className="mt-1 lg:grid lg:grid-cols-[15rem_1fr] lg:gap-6 xl:grid-cols-[17rem_1fr] xl:gap-8">
        <aside aria-label={t("filters.title")} className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-4">
            <h2 className="mb-3 text-lg font-bold">{t("filters.title")}</h2>
            {panel}
          </div>
        </aside>

        <section aria-labelledby={resultsHeadingId} className="min-w-0 space-y-4">
          <TypeTabs value={filters.type} onChange={(type) => update({ type })} />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold hover:bg-subtle lg:hidden"
            >
              <FilterIcon width={18} height={18} />
              {t("filters.open")}
              {activeCount > 0 && (
                <span className="rounded-full bg-accent px-2 text-xs text-on-accent">{activeCount}</span>
              )}
            </button>
            <h2 id={resultsHeadingId} className="text-sm font-semibold text-ink-muted">
              {countText}
            </h2>
            <div className="ml-auto flex items-center gap-2">
              <label htmlFor={sortId} className="text-sm text-ink-muted">
                {t("sort.label")}
              </label>
              <select
                id={sortId}
                value={filters.sort}
                onChange={(e) => update({ sort: e.target.value as SortKey })}
                className="h-11 rounded-xl border border-line bg-surface px-3 text-sm font-medium"
              >
                {SORT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t(`sort.${key}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <FilterChips state={filters} onChange={handleChipChange} onClearAll={clearAll} />

          <SampleDataBanner visible={sampleVisible} />

          <div aria-live="polite" aria-atomic="true" className="sr-only">
            {announcement}
          </div>

          {results.length === 0 ? (
            <EmptyState
              title={t("results.empty.title")}
              body={t("results.empty.body")}
              action={
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-strong"
                >
                  {t("results.empty.action")}
                </button>
              }
            />
          ) : (
            <>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-4">
                {results.slice(0, visible).map((offer) => (
                  <li key={offer.id}>
                    <OfferCard offer={offer} onOpen={openOffer} />
                  </li>
                ))}
              </ul>
              {visible < results.length && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisible((v) => v + PAGE_SIZE)}
                    className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-6 font-semibold hover:bg-subtle"
                  >
                    {t("results.showMore")} ({results.length - visible})
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <Dialog open={drawerOpen} onClose={() => setDrawerOpen(false)} labelledBy={drawerTitleId} variant="drawer">
        <div className="flex min-h-full flex-col">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-4 py-2">
            <h2 id={drawerTitleId} className="text-lg font-bold">
              {t("filters.title")}
            </h2>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label={t("filters.close")}
              className="inline-flex size-11 items-center justify-center rounded-full hover:bg-subtle"
            >
              <CloseIcon />
            </button>
          </div>
          <div className="flex-1 p-4">{panel}</div>
          <div className="sticky bottom-0 flex gap-2 border-t border-line bg-surface p-4">
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex min-h-11 items-center rounded-xl px-4 font-semibold text-accent hover:bg-accent-soft"
            >
              {t("filters.clearAll")}
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-accent px-4 font-semibold text-on-accent hover:bg-accent-strong"
            >
              {t("filters.showResults", { count: results.length })}
            </button>
          </div>
        </div>
      </Dialog>

      <MyCardsDialog open={cardsOpen} onClose={() => setCardsOpen(false)} />
      <OfferDetail offer={selectedOffer} onClose={() => setOpenOfferId(null)} />
    </>
  );
}
