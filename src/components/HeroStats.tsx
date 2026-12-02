"use client";

import { useMemo } from "react";
import type { Offer } from "@/data/types";
import { computeStats } from "@/lib/offers";
import { formatNumberLK } from "@/lib/format";
import { useApp } from "./AppProvider";

export function HeroStats({ offers }: { offers: Offer[] }) {
  const { t, today, merchants } = useApp();
  const stats = useMemo(() => computeStats(offers, merchants, today), [offers, merchants, today]);
  const items = [
    { label: t("stats.activeOffers"), value: stats.activeOffers },
    { label: t("stats.merchants"), value: stats.merchants },
    { label: t("stats.banks"), value: stats.banks },
    { label: t("stats.endingThisWeek"), value: stats.endingThisWeek },
  ];
  return (
    <section className="pb-2 pt-6 sm:pt-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("app.name")}</h1>
      <p className="mt-2 max-w-2xl text-ink-muted sm:text-lg">{t("app.tagline")}</p>
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <dt className="text-xs font-medium text-ink-muted">{item.label}</dt>
            <dd className="text-2xl font-bold tabular-nums text-accent">{formatNumberLK(item.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
