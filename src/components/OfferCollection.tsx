"use client";

import Link from "next/link";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { Offer } from "@/data/types";
import { offerStatus } from "@/lib/dates";
import { sortOffers } from "@/lib/sort";
import { plural } from "@/i18n";
import { useApp } from "./AppProvider";

import { OfferCard } from "./OfferCard";
import { OfferDetail } from "./OfferDetail";
import { SampleDataBanner } from "./SampleDataBanner";

export interface CollectionSection {
  key: string;
  title?: string;
  href?: string;
  offers: Offer[];
}

/**
 * Offer grid(s) for merchant, bank and favourites pages. Expired offers are hidden
 * unless the visitor turns on "Show expired".
 */
export function OfferCollection({ sections, empty }: { sections: CollectionSection[]; empty: ReactNode }) {
  const { t, today } = useApp();
  const [showExpired, setShowExpired] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const toggleId = useId();

  const all = useMemo(() => sections.flatMap((s) => s.offers), [sections]);
  const expiredCount = useMemo(
    () => new Set(all.filter((o) => offerStatus(o, today) === "expired").map((o) => o.id)).size,
    [all, today],
  );

  const visibleSections = useMemo(
    () =>
      sections
        .map((s) => ({
          ...s,
          offers: sortOffers(
            showExpired ? s.offers : s.offers.filter((o) => offerStatus(o, today) !== "expired"),
            "ending",
            today,
          ),
        }))
        .filter((s) => s.offers.length > 0),
    [sections, showExpired, today],
  );

  const visibleCount = new Set(visibleSections.flatMap((s) => s.offers.map((o) => o.id))).size;
  const selected = openId ? (all.find((o) => o.id === openId) ?? null) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold text-ink-muted" aria-live="polite">
          {plural(t, "results.count", visibleCount)}
        </p>
        {expiredCount > 0 && (
          <label htmlFor={toggleId} className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              id={toggleId}
              type="checkbox"
              checked={showExpired}
              onChange={() => setShowExpired((v) => !v)}
              className="size-5 accent-[var(--accent)]"
            />
            {t("filters.showExpired")} ({expiredCount})
          </label>
        )}
      </div>

      <SampleDataBanner visible={visibleSections.some((s) => s.offers.some((o) => o.isSample))} />

      {visibleSections.length === 0
        ? empty
        : visibleSections.map((section) => (
            <section key={section.key} aria-label={section.title} className="space-y-3">
              {!section.title && <h2 className="sr-only">{t("merchants.offersHeading")}</h2>}
              {section.title && (
                <h2 className="text-lg font-bold">
                  {section.href ? (
                    <Link href={section.href} className="hover:underline">
                      {section.title}
                    </Link>
                  ) : (
                    section.title
                  )}
                </h2>
              )}
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-4">
                {section.offers.map((offer) => (
                  <li key={`${section.key}-${offer.id}`}>
                    <OfferCard offer={offer} onOpen={setOpenId} />
                  </li>
                ))}
              </ul>
            </section>
          ))}

      <OfferDetail offer={selected} onClose={() => setOpenId(null)} />
    </div>
  );
}

