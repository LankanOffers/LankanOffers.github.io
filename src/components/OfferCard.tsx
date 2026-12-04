"use client";

import { memo } from "react";
import type { Offer } from "@/data/types";
import { offerStatus } from "@/lib/dates";
import { offerBankIds } from "@/lib/filter";
import { expiryInfo, formatDays } from "@/lib/format";
import { track } from "@/lib/analytics";
import { useShare } from "@/hooks/useShare";
import { useApp } from "./AppProvider";
import { ClockIcon, ExternalIcon, HeartIcon, ShareIcon } from "./Icons";
import { MonogramAvatar } from "./MonogramAvatar";
import { OfferImage } from "./OfferImage";
import { OfferBadges } from "./OfferBadges";
import { ValueBadge } from "./ValueBadge";

const MAX_BANK_PILLS = 3;

export const OfferCard = memo(function OfferCard({
  offer,
  onOpen,
  headingLevel = 3,
}: {
  offer: Offer;
  onOpen: (offerId: string) => void;
  headingLevel?: 2 | 3;
}) {
  const { t, today, merchantsById, favourites, toggleFavourite } = useApp();
  const { share, status: shareStatus } = useShare();
  const publisher = merchantsById.get(offer.merchantId);
  const expired = offerStatus(offer, today) === "expired";
  const expiry = expiryInfo(offer, today, t);
  const bankIds = offerBankIds(offer, merchantsById).filter((id) => id !== offer.merchantId);
  const shownBanks = bankIds.slice(0, MAX_BANK_PILLS);
  const isFavourite = favourites.includes(offer.id);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const typeLabel = publisher ? t(`type.${publisher.type}`) : "";

  const expiryTone =
    expiry.tone === "danger" ? "text-danger font-semibold" : expiry.tone === "warning" ? "text-warning font-medium" : "text-ink-muted";

  return (
    <article
      className={`@container relative flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm transition-shadow hover:shadow-md ${
        expired ? "opacity-70 grayscale" : ""
      }`}
    >
      {offer.imageUrl && <OfferImage src={offer.imageUrl} className="-mx-4 -mt-4 aspect-[2/1] rounded-t-2xl" />}
      <div className="flex items-start gap-3">
        <MonogramAvatar id={offer.merchantId} name={publisher?.name ?? offer.merchantId} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{publisher?.name}</p>
          <p className="truncate text-xs text-ink-muted">{typeLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => toggleFavourite(offer.id)}
          aria-pressed={isFavourite}
          aria-label={t(isFavourite ? "offer.unfavourite" : "offer.favourite", { title: offer.title })}
          className={`relative z-10 -m-1.5 inline-flex size-11 items-center justify-center rounded-full hover:bg-subtle ${
            isFavourite ? "text-danger" : "text-ink-muted"
          }`}
        >
          <HeartIcon filled={isFavourite} />
        </button>
      </div>

      <div>
        <ValueBadge offer={offer} muted={expired} />
      </div>

      <div className="flex-1">
        <Heading className="text-base font-semibold leading-snug">
          {/* The ::after overlay makes the whole card open the detail view; other controls sit above it (z-10). */}
          <button
            type="button"
            onClick={() => onOpen(offer.id)}
            className="text-left after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:underline"
          >
            {offer.title}
          </button>
        </Heading>
        <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{offer.description}</p>
      </div>

      {(shownBanks.length > 0 || (offer.days && offer.days.length > 0)) && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {shownBanks.map((id) => (
            <span key={id} className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-strong">
              {merchantsById.get(id)?.name ?? id}
            </span>
          ))}
          {bankIds.length > MAX_BANK_PILLS && (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-strong">
              {t("offer.moreBanks", { count: bankIds.length - MAX_BANK_PILLS })}
            </span>
          )}
          {offer.days && offer.days.length > 0 && (
            <span className="rounded-full border border-line px-2 py-0.5 text-ink-muted">{formatDays(offer.days, t)}</span>
          )}
        </div>
      )}

      <OfferBadges offer={offer} />

      <p className={`flex items-center gap-1.5 text-sm ${expiryTone}`}>
        <ClockIcon width={16} height={16} />
        {expiry.text}
      </p>

      <div className="relative z-10 flex items-center gap-1 border-t border-line pt-3">
        <button
          type="button"
          onClick={() => void share(offer.id, offer.title)}
          aria-label={t("offer.shareLabel", { title: offer.title })}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-medium text-ink-muted hover:bg-subtle"
        >
          <ShareIcon width={18} height={18} />
          <span className="hidden @[17rem]:inline">{t("offer.share")}</span>
        </button>
        <span role="status" className="pointer-events-none absolute -top-1 left-0 -translate-y-full text-xs font-medium text-accent">
          {shareStatus === "copied" ? t("offer.linkCopied") : shareStatus === "failed" ? t("offer.copyFailed") : ""}
        </span>
        <a
          href={offer.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track({ name: "offer_source_click", offerId: offer.id })}
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-right text-sm font-semibold text-accent hover:bg-accent-soft"
        >
          {t("offer.checkOfficial")}
          <ExternalIcon width={16} height={16} />
          <span className="sr-only">{t("offer.opensNewTab")}</span>
        </a>
      </div>
    </article>
  );
});
