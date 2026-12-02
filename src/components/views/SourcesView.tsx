"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Offer, OfferUrl, SourceStatus } from "@/data/types";
import { formatNumberLK } from "@/lib/format";
import { useApp } from "../AppProvider";
import { EmptyState } from "../EmptyState";
import { ExternalIcon } from "../Icons";
import { isWorking, offersFromRow, rowsFromDiscovered, rowsFromListed } from "@/lib/sources";
import { SourceList } from "../SourceList";

const REPO_URL = (process.env.NEXT_PUBLIC_REPO_URL ?? "").replace(/\/+$/, "");

export function SourcesView({ offerUrls, status, offers }: { offerUrls: OfferUrl[]; status: Record<string, SourceStatus>; offers: Offer[] }) {
  const { t, today } = useApp();
  const listed = useMemo(() => rowsFromListed(offerUrls, status), [offerUrls, status]);
  const discovered = useMemo(
    () => rowsFromDiscovered(status).filter((row) => !offerUrls.some((u) => u.url === row.url)),
    [status, offerUrls],
  );
  const stats = useMemo(() => {
    const all = [...listed, ...discovered];
    const working = all.filter(isWorking).length;
    const found = new Set(all.flatMap((r) => offersFromRow(r, offers, today).map((o) => o.id))).size;
    return { listed: listed.length, working, found };
  }, [listed, discovered, offers, today]);

  return (
    <div className="space-y-8 pt-6 sm:pt-10">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t("sources.title")}</h1>
        <p className="mt-2 max-w-3xl text-ink-muted">{t("sources.intro")}</p>
      </header>

      <dl className="grid grid-cols-3 gap-3 sm:max-w-xl">
        {[
          [t("sources.statListed"), stats.listed],
          [t("sources.statWorking"), stats.working],
          [t("sources.statOffers"), stats.found],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <dt className="text-xs font-medium text-ink-muted">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums text-accent">{formatNumberLK(Number(value))}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="listed-heading" className="space-y-3">
        <h2 id="listed-heading" className="text-xl font-bold">
          {t("sources.listedTitle")}
        </h2>
        {listed.length > 0 ? <SourceList rows={listed} offers={offers} /> : <EmptyState title={t("sources.listedEmpty")} />}
      </section>

      <section aria-labelledby="discovered-heading" className="space-y-3">
        <h2 id="discovered-heading" className="text-xl font-bold">
          {t("sources.discoveredTitle")}
        </h2>
        <p className="text-sm text-ink-muted">{t("sources.discoveredIntro")}</p>
        {discovered.length > 0 ? <SourceList rows={discovered} offers={offers} /> : <EmptyState title={t("sources.discoveredEmpty")} />}
      </section>

      <section aria-labelledby="howto-heading" className="rounded-2xl border border-line bg-surface p-5">
        <h2 id="howto-heading" className="text-lg font-bold">
          {t("sources.howToTitle")}
        </h2>
        <p className="mt-2 text-ink-muted">{t("sources.howTo")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {/^https:\/\/\S+$/.test(REPO_URL) && (
            <a
              href={`${REPO_URL}/issues/new?template=suggest-offer-page.yml`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 font-semibold text-on-accent hover:bg-accent-strong"
            >
              {t("sources.suggest")}
              <ExternalIcon width={16} height={16} />
              <span className="sr-only">{t("offer.opensNewTab")}</span>
            </a>
          )}
          <Link href="/about/" className="inline-flex min-h-11 items-center rounded-xl px-4 font-semibold text-accent hover:bg-accent-soft">
            {t("nav.about")}
          </Link>
        </div>
      </section>
    </div>
  );
}
