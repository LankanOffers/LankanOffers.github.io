"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Offer } from "@/data/types";
import { MERCHANT_TYPES } from "@/data/types";
import { offerStatus } from "@/lib/dates";
import { offersForMerchant } from "@/lib/offers";
import { plural } from "@/i18n";
import { useApp } from "../AppProvider";
import { MonogramAvatar } from "../MonogramAvatar";

export function MerchantsDirectory({ offers }: { offers: Offer[] }) {
  const { t, today, merchants, merchantsById } = useApp();
  const groups = useMemo(
    () =>
      MERCHANT_TYPES.filter((type) => type !== "bank").map((type) => ({
        type,
        merchants: merchants
          .filter((m) => m.type === type)
          .map((m) => ({
            merchant: m,
            active: offersForMerchant(offers, m.id, merchantsById).filter((o) => offerStatus(o, today) === "active").length,
          })),
      })),
    [merchants, merchantsById, offers, today],
  );

  return (
    <div className="space-y-8 pt-6 sm:pt-10">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t("merchants.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("merchants.intro")}</p>
      </header>
      {groups.map((group) => (
        <section key={group.type} aria-labelledby={`type-${group.type}`}>
          <h2 id={`type-${group.type}`} className="mb-3 text-xl font-bold">
            {t(`type.${group.type}`)}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-4">
            {group.merchants.map(({ merchant, active }) => (
              <li key={merchant.id}>
                <Link
                  href={`/merchants/${merchant.id}/`}
                  className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 hover:border-accent hover:shadow-sm"
                >
                  <MonogramAvatar id={merchant.id} name={merchant.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{merchant.name}</span>
                    <span className="block text-sm text-ink-muted">{plural(t, "merchants.activeCount", active)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
