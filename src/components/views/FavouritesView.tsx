"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Offer } from "@/data/types";
import { useApp } from "../AppProvider";
import { EmptyState } from "../EmptyState";
import { OfferCollection } from "../OfferCollection";

export function FavouritesView({ offers }: { offers: Offer[] }) {
  const { t, favourites } = useApp();
  const saved = useMemo(() => {
    const byId = new Map(offers.map((o) => [o.id, o]));
    return favourites.map((id) => byId.get(id)).filter((o): o is Offer => o !== undefined);
  }, [offers, favourites]);
  const missing = favourites.length - saved.length;

  return (
    <div className="space-y-6 pt-6 sm:pt-10">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t("favourites.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("favourites.intro")}</p>
      </header>
      {missing > 0 && <p className="text-sm text-ink-muted">{t("favourites.removed")}</p>}
      <OfferCollection
        sections={[{ key: "favourites", offers: saved }]}
        empty={
          <EmptyState
            title={t("favourites.title")}
            body={t("favourites.empty")}
            action={
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-strong"
              >
                {t("favourites.browse")}
              </Link>
            }
          />
        }
      />
    </div>
  );
}
