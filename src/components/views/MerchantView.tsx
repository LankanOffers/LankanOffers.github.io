"use client";

import type { Merchant, Offer } from "@/data/types";
import { useApp } from "../AppProvider";
import { EmptyState } from "../EmptyState";
import { ExternalIcon } from "../Icons";
import { MonogramAvatar } from "../MonogramAvatar";
import type { SourceRow } from "@/lib/sources";
import { SourceList } from "../SourceList";
import { OfferCollection } from "../OfferCollection";

export function MerchantView({ merchant, offers, sources = [] }: { merchant: Merchant; offers: Offer[]; sources?: SourceRow[] }) {
  const { t } = useApp();
  const isBank = merchant.type === "bank";
  return (
    <div className="space-y-6 pt-6 sm:pt-10">
      <header className="flex flex-wrap items-center gap-4">
        <MonogramAvatar id={merchant.id} name={merchant.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-extrabold tracking-tight">{merchant.name}</h1>
          <p className="text-ink-muted">
            {t(`type.${merchant.type}`)}
            {!isBank && merchant.categories.length > 0 && <span className="capitalize"> · {merchant.categories.join(", ")}</span>}
          </p>
        </div>
        <a
          href={merchant.website}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-accent hover:bg-accent-soft"
        >
          {t("merchants.website")}
          <ExternalIcon width={16} height={16} />
          <span className="sr-only">{t("offer.opensNewTab")}</span>
        </a>
      </header>
      <OfferCollection
        sections={[{ key: merchant.id, offers }]}
        empty={<EmptyState title={t(isBank ? "banks.noOffers" : "merchants.noOffers")} />}
      />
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
