"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { Offer } from "@/data/types";
import { offerBankIds, offerMerchantIds } from "@/lib/filter";
import { expiryInfo, formatChannels, formatDate, formatDays, formatLKR, validityText } from "@/lib/format";
import { offerStatus } from "@/lib/dates";
import { track } from "@/lib/analytics";
import { shortUrl } from "@/lib/sources";
import { useShare } from "@/hooks/useShare";
import { useApp } from "./AppProvider";
import { Dialog } from "./Dialog";
import { CloseIcon, ExternalIcon, HeartIcon, ShareIcon } from "./Icons";
import { MonogramAvatar } from "./MonogramAvatar";
import { OfferImage } from "./OfferImage";

import { OfferBadges } from "./OfferBadges";
import { ValueBadge } from "./ValueBadge";

export function OfferDetail({ offer, onClose }: { offer: Offer | null; onClose: () => void }) {
  const titleId = useId();
  return (
    <Dialog open={offer !== null} onClose={onClose} labelledBy={titleId}>
      {offer && <OfferDetailBody offer={offer} titleId={titleId} onClose={onClose} />}
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-3 border-b border-line py-2.5 last:border-b-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function OfferDetailBody({ offer, titleId, onClose }: { offer: Offer; titleId: string; onClose: () => void }) {
  const { t, today, merchantsById, favourites, toggleFavourite } = useApp();
  const { share, status: shareStatus } = useShare();
  const publisher = merchantsById.get(offer.merchantId);
  const expired = offerStatus(offer, today) === "expired";
  const expiry = expiryInfo(offer, today, t);
  const banks = offerBankIds(offer, merchantsById);
  const where = offerMerchantIds(offer, merchantsById);
  const isFavourite = favourites.includes(offer.id);

  const merchantLink = (id: string) => {
    const m = merchantsById.get(id);
    if (!m) return null;
    const href = m.type === "bank" ? `/banks/${m.id}/` : `/merchants/${m.id}/`;
    return (
      <Link key={id} href={href} className="text-accent underline-offset-2 hover:underline">
        {m.name}
      </Link>
    );
  };

  const joinNodes = (nodes: ReactNode[]) =>
    nodes.filter(Boolean).flatMap((node, i) => (i === 0 ? [node] : [<span key={`sep-${i}`}>, </span>, node]));

  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <MonogramAvatar id={offer.merchantId} name={publisher?.name ?? offer.merchantId} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{publisher?.name}</p>
          <p className="text-sm text-ink-muted">{publisher ? t(`type.${publisher.type}`) : ""}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("offer.close")}
          className="-m-2 inline-flex size-11 items-center justify-center rounded-full hover:bg-subtle"
        >
          <CloseIcon />
        </button>
      </div>

      {offer.imageUrl && <OfferImage src={offer.imageUrl} className="mt-4 max-h-72 rounded-xl" />}
      <div className="mt-4">
        <ValueBadge offer={offer} muted={expired} size="lg" />
      </div>
      <h2 id={titleId} className="mt-3 text-xl font-bold leading-snug">
        {offer.title}
      </h2>
      <p className="mt-2 text-ink-muted">{offer.description}</p>
      <div className="mt-3">
        <OfferBadges offer={offer} />
      </div>

      {offer.isSample && (
        <p className="mt-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">{t("offer.sampleNote")}</p>
      )}

      <dl className="mt-4">
        <Row label={t("offer.validity")}>
          {validityText(offer, t)}
          <span className={`block ${expiry.tone === "danger" ? "font-semibold text-danger" : "text-ink-muted"}`}>
            {expiry.text}
          </span>
        </Row>
        <Row label={t("offer.validDays")}>
          {offer.days && offer.days.length > 0 ? formatDays(offer.days, t) : t("offer.everyDay")}
        </Row>
        {where.length > 0 && <Row label={t("offer.merchantsWhere")}>{joinNodes(where.map(merchantLink))}</Row>}
        {banks.length > 0 && <Row label={t("offer.banks")}>{joinNodes(banks.map(merchantLink))}</Row>}
        {offer.minSpendLKR !== undefined && <Row label={t("offer.minSpend")}>{formatLKR(offer.minSpendLKR)}</Row>}
        {offer.maxDiscountLKR !== undefined && <Row label={t("offer.cap")}>{formatLKR(offer.maxDiscountLKR)}</Row>}
        {offer.cardTypes && offer.cardTypes.length > 0 && (
          <Row label={t("offer.cardTypes")}>{offer.cardTypes.map((c) => t(`card.${c}`)).join(", ")}</Row>
        )}
        <Row label={t("offer.channels")}>{formatChannels(offer.channel, t)}</Row>
        <Row label={t("offer.category")}>
          <span className="capitalize">{offer.category}</span>
        </Row>
        <Row label={t("offer.sourcePage")}>
          <a href={offer.sourceUrl} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline-offset-2 hover:underline">
            {shortUrl(offer.sourceUrl)}
            <span className="sr-only"> {t("offer.opensNewTab")}</span>
          </a>
        </Row>
        <Row label={t("offer.lastVerified")}>{formatDate(offer.lastVerified)}</Row>
        {offer.terms && (
          <Row label={t("offer.terms")}>
            <span className="whitespace-pre-line">{offer.terms}</span>
          </Row>
        )}
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <a
          href={offer.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track({ name: "offer_source_click", offerId: offer.id })}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 font-semibold text-on-accent hover:bg-accent-strong sm:flex-none"
        >
          {t("offer.checkOfficial")}
          <ExternalIcon width={18} height={18} />
          <span className="sr-only">{t("offer.opensNewTab")}</span>
        </a>
        <button
          type="button"
          onClick={() => toggleFavourite(offer.id)}
          aria-pressed={isFavourite}
          aria-label={t(isFavourite ? "offer.unfavourite" : "offer.favourite", { title: offer.title })}
          className={`inline-flex size-11 items-center justify-center rounded-xl border border-line hover:bg-subtle ${
            isFavourite ? "text-danger" : "text-ink-muted"
          }`}
        >
          <HeartIcon filled={isFavourite} />
        </button>
        <button
          type="button"
          onClick={() => void share(offer.id, offer.title)}
          aria-label={t("offer.shareLabel", { title: offer.title })}
          className="inline-flex size-11 items-center justify-center rounded-xl border border-line text-ink-muted hover:bg-subtle"
        >
          <ShareIcon />
        </button>
        <span role="status" className="text-sm text-ink-muted">
          {shareStatus === "copied" ? t("offer.linkCopied") : shareStatus === "failed" ? t("offer.copyFailed") : ""}
        </span>
      </div>
    </div>
  );
}
