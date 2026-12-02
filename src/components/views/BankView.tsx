"use client";

import { useMemo } from "react";
import type { Merchant, Offer } from "@/data/types";
import { groupByMerchant } from "@/lib/offers";
import { useApp } from "../AppProvider";
import { EmptyState } from "../EmptyState";
import { ExternalIcon } from "../Icons";
import { MonogramAvatar } from "../MonogramAvatar";
import type { SourceRow } from "@/lib/sources";
import { SourceList } from "../SourceList";
import { OfferCollection, type CollectionSection } from "../OfferCollection";

export function BankView({ bank, offers, sources = [] }: { bank: Merchant; offers: Offer[]; sources?: SourceRow[] }) {
  const { t, merchantsById } = useApp();
  const sections = useMemo<CollectionSection[]>(
    () =>
      groupByMerchant(offers, merchantsById).map((group) => ({
        key: group.merchant?.id ?? "various",
        title: group.merchant?.name ?? t("banks.variousMerchants"),
        href: group.merchant ? `/merchants/${group.merchant.id}/` : undefined,
        offers: group.offers,
      })),
    [offers, merchantsById, t],
  );

  return (
    <div className="space-y-6 pt-6 sm:pt-10">
      <header className="flex flex-wrap items-center gap-4">
        <MonogramAvatar id={bank.id} name={bank.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-extrabold tracking-tight">{bank.name}</h1>
          <p className="text-ink-muted">{t("banks.groupedBy")}</p>
        </div>
        <a
          href={bank.website}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-accent hover:bg-accent-soft"
        >
          {t("merchants.website")}
          <ExternalIcon width={16} height={16} />
          <span className="sr-only">{t("offer.opensNewTab")}</span>
        </a>
      </header>
      <OfferCollection sections={sections} empty={<EmptyState title={t("banks.noOffers")} />} />
      {sources.length > 0 && (
        <section aria-labelledby="pages-heading" className="space-y-3 border-t border-line pt-6">
          <h2 id="pages-heading" className="text-xl font-bold">
            {t("sources.pagesWeCheck")}
          </h2>
          <SourceList rows={sources} offers={offers} showMerchant={false} />
        </section>
      )}
    </div>
  );
}
