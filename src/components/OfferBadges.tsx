"use client";

import type { Offer } from "@/data/types";
import { isStale, offerStatus } from "@/lib/dates";
import { isCardOffer } from "@/lib/filter";
import { useApp } from "./AppProvider";
import { Badge } from "./Badge";
import { AlertIcon, CardIcon } from "./Icons";

export function OfferBadges({ offer }: { offer: Offer }) {
  const { t, today, merchantsById } = useApp();
  const status = offerStatus(offer, today);
  return (
    <div className="flex flex-wrap gap-1.5">
      {status === "expired" && <Badge tone="danger">{t("badge.expired")}</Badge>}
      {status === "upcoming" && <Badge>{t("badge.upcoming")}</Badge>}
      {offer.isSample && <Badge tone="warning">{t("badge.sample")}</Badge>}
      {offer.id.startsWith("auto-") && <Badge>{t("badge.auto")}</Badge>}
      {isStale(offer, today) && (
        <Badge tone="warning" icon={<AlertIcon width={12} height={12} />}>
          {t("badge.outdated")}
        </Badge>
      )}
      {offer.featured && status !== "expired" && <Badge tone="accent">{t("badge.featured")}</Badge>}
      {isCardOffer(offer, merchantsById) && (
        <Badge icon={<CardIcon width={12} height={12} />}>{t("badge.cardOffer")}</Badge>
      )}
    </div>
  );
}
