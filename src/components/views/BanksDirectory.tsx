"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Offer } from "@/data/types";
import { offerStatus } from "@/lib/dates";
import { offersForBank } from "@/lib/offers";
import { plural } from "@/i18n";
import { useApp } from "../AppProvider";
import { MonogramAvatar } from "../MonogramAvatar";

export function BanksDirectory({ offers }: { offers: Offer[] }) {
  const { t, today, merchants, merchantsById, myCards } = useApp();
  const banks = useMemo(
    () =>
      merchants
        .filter((m) => m.type === "bank")
        .map((bank) => ({
          bank,
          count: offersForBank(offers, bank.id, merchantsById).filter((o) => offerStatus(o, today) !== "expired").length,
        })),
    [merchants, merchantsById, offers, today],
  );

  return (
    <div className="space-y-6 pt-6 sm:pt-10">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t("banks.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("banks.intro")}</p>
      </header>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-4">
        {banks.map(({ bank, count }) => (
          <li key={bank.id}>
            <Link
              href={`/banks/${bank.id}/`}
              className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 hover:border-accent hover:shadow-sm"
            >
              <MonogramAvatar id={bank.id} name={bank.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{bank.name}</span>
                <span className="block text-sm text-ink-muted">{plural(t, "banks.cardOfferCount", count)}</span>
              </span>
              {myCards.includes(bank.id) && (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">
                  {t("filters.myCardsManage")}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
