"use client";

import Link from "next/link";
import type { Offer, SourceResult } from "@/data/types";
import { offersFromRow, shortUrl, type SourceRow } from "@/lib/sources";
import { formatDate } from "@/lib/format";
import { plural } from "@/i18n";
import { useApp } from "./AppProvider";
import { Badge, type BadgeTone } from "./Badge";
import { ExternalIcon } from "./Icons";
import { MonogramAvatar } from "./MonogramAvatar";

type Shown = SourceResult | "paused" | "pending";

const TONE: Record<Shown, BadgeTone> = {
  ok: "accent",
  unchanged: "accent",
  "no-offers": "neutral",
  "no-text": "warning",
  blocked: "warning",
  error: "danger",
  paused: "neutral",
  pending: "neutral",
};

export function SourceList({
  rows,
  offers,
  showMerchant = true,
  onOpenOffer,
}: {
  rows: SourceRow[];
  offers: readonly Offer[];
  showMerchant?: boolean;
  onOpenOffer?: (offerId: string) => void;
}) {
  const { t, today, merchantsById } = useApp();
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {rows.map((row) => {
        const merchant = merchantsById.get(row.merchantId);
        const shown: Shown = !row.enabled ? "paused" : (row.status?.result ?? "pending");
        const fromPage = offersFromRow(row, offers, today);
        const merchantHref = merchant ? (merchant.type === "bank" ? `/banks/${merchant.id}/` : `/merchants/${merchant.id}/`) : undefined;
        return (
          <li key={row.url} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              {showMerchant && merchant && <MonogramAvatar id={merchant.id} name={merchant.name} size="sm" />}
              <div className="min-w-0 flex-1">
                {showMerchant && merchant && merchantHref && (
                  <Link href={merchantHref} className="block text-sm font-semibold hover:underline">
                    {merchant.name}
                  </Link>
                )}
                {row.label && <p className="text-sm font-medium">{row.label}</p>}
              </div>
              <Badge tone={TONE[shown]}>{t(`sources.status.${shown}`)}</Badge>
            </div>
            <a
              href={row.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-1.5 text-sm text-accent underline-offset-2 [overflow-wrap:anywhere] hover:underline"
            >
              <span className="min-w-0">{shortUrl(row.url)}</span>
              <ExternalIcon width={14} height={14} className="shrink-0" />
              <span className="sr-only">{t("offer.opensNewTab")}</span>
            </a>
            <p className="text-xs text-ink-muted">
              {row.status ? t("sources.lastChecked", { date: formatDate(row.status.checkedOn) }) : t("sources.notChecked")}
              {row.status?.extractor && ` · ${row.status.extractor.startsWith("rules") ? t("sources.viaRules") : t("sources.viaAi")}`}
              {row.status?.finalUrl && <span className="block break-all">{t("sources.redirectsTo", { url: shortUrl(row.status.finalUrl) })}</span>}
            </p>
            {row.status?.message && <p className="text-xs text-ink-muted">{row.status.message}</p>}
            {row.notes && <p className="text-xs text-ink-muted">{row.notes}</p>}
            {fromPage.length > 0 && (
              <div>
                <p className="text-sm font-medium">{plural(t, "sources.offersFromPage", fromPage.length)}</p>
                <ul className="mt-1 space-y-0.5">
                  {fromPage.slice(0, 5).map((offer) => (
                    <li key={offer.id}>
                      {onOpenOffer ? (
                        <button type="button" onClick={() => onOpenOffer(offer.id)} className="min-h-11 text-left text-sm text-accent underline-offset-2 hover:underline sm:min-h-0">
                          {offer.title}
                        </button>
                      ) : (
                        <Link href={`/?offer=${offer.id}`} className="text-sm text-accent underline-offset-2 hover:underline">
                          {offer.title}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
