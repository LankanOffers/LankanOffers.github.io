"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { CHANNELS, OFFER_KINDS, type Channel, type OfferKind } from "@/data/types";
import type { FilterState } from "@/lib/filter";
import { normalizeText } from "@/lib/filter";
import { toggleInList } from "@/lib/storage";
import { useApp } from "./AppProvider";
import { Chip } from "./Chip";
import { CardIcon } from "./Icons";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-b border-line py-4 first:pt-0 last:border-b-0">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-subtle">
      <input type="checkbox" checked={checked} onChange={onChange} className="size-5 shrink-0 accent-[var(--accent)]" />
      <span className="text-sm">{children}</span>
    </label>
  );
}

export function FilterPanel({
  state,
  onChange,
  categories,
  onManageCards,
}: {
  state: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  categories: string[];
  onManageCards: () => void;
}) {
  const { t, merchants, myCards } = useApp();
  const [merchantQuery, setMerchantQuery] = useState("");
  const merchantSearchId = useId();

  const shops = useMemo(() => merchants.filter((m) => m.type !== "bank"), [merchants]);
  const banks = useMemo(() => merchants.filter((m) => m.type === "bank"), [merchants]);
  const visibleShops = useMemo(() => {
    const q = normalizeText(merchantQuery);
    return q ? shops.filter((m) => normalizeText(m.name).includes(q)) : shops;
  }, [shops, merchantQuery]);

  return (
    <div>
      <Section title={t("offer.validity")}>
        <CheckRow checked={state.validToday} onChange={() => onChange({ validToday: !state.validToday })}>
          {t("filters.validToday")}
        </CheckRow>
        <CheckRow checked={state.endingSoon} onChange={() => onChange({ endingSoon: !state.endingSoon })}>
          {t("filters.endingSoon")}
        </CheckRow>
        <CheckRow checked={state.showExpired} onChange={() => onChange({ showExpired: !state.showExpired })}>
          {t("filters.showExpired")}
        </CheckRow>
      </Section>

      <Section title={t("filters.bank")}>
        <div className="mb-2 rounded-xl bg-subtle p-2">
          <CheckRow checked={state.myCards} onChange={() => onChange({ myCards: !state.myCards })}>
            {t("filters.myCards")}
          </CheckRow>
          <p className="px-2 text-xs text-ink-muted">
            {myCards.length > 0 ? t("filters.myCardsCount", { count: myCards.length }) : t("filters.myCardsEmpty")}
          </p>
          <button
            type="button"
            onClick={onManageCards}
            className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-accent hover:bg-accent-soft"
          >
            <CardIcon width={16} height={16} />
            {t("filters.myCardsManage")}
          </button>
        </div>
        <p className="mb-1 px-2 text-xs text-ink-muted">{t("filters.bankHint")}</p>
        <div className="max-h-64 overflow-y-auto">
          {banks.map((bank) => (
            <CheckRow
              key={bank.id}
              checked={state.banks.includes(bank.id)}
              onChange={() => onChange({ banks: toggleInList(state.banks, bank.id) })}
            >
              {bank.name}
            </CheckRow>
          ))}
        </div>
      </Section>

      <Section title={t("filters.merchant")}>
        <label htmlFor={merchantSearchId} className="sr-only">
          {t("filters.merchantSearch")}
        </label>
        <input
          id={merchantSearchId}
          type="search"
          value={merchantQuery}
          onChange={(e) => setMerchantQuery(e.target.value)}
          placeholder={t("filters.merchantSearch")}
          className="mb-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm placeholder:text-ink-muted"
        />
        <div className="max-h-64 overflow-y-auto">
          {visibleShops.map((m) => (
            <CheckRow
              key={m.id}
              checked={state.merchants.includes(m.id)}
              onChange={() => onChange({ merchants: toggleInList(state.merchants, m.id) })}
            >
              {m.name}
            </CheckRow>
          ))}
          {visibleShops.length === 0 && <p className="px-2 py-2 text-sm text-ink-muted">{t("filters.noMatches")}</p>}
        </div>
      </Section>

      <Section title={t("filters.category")}>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <Chip key={c} pressed={state.categories.includes(c)} onClick={() => onChange({ categories: toggleInList(state.categories, c) })}>
              <span className="capitalize">{c}</span>
            </Chip>
          ))}
        </div>
      </Section>

      <Section title={t("filters.kind")}>
        <div className="flex flex-wrap gap-2">
          {OFFER_KINDS.map((k) => (
            <Chip
              key={k}
              pressed={state.kinds.includes(k)}
              onClick={() => onChange({ kinds: toggleInList(state.kinds, k) as OfferKind[] })}
            >
              {t(`kind.${k}`)}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title={t("filters.channel")}>
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map((c) => (
            <Chip
              key={c}
              pressed={state.channels.includes(c)}
              onClick={() => onChange({ channels: toggleInList(state.channels, c) as Channel[] })}
            >
              {t(`channel.${c}`)}
            </Chip>
          ))}
        </div>
      </Section>
    </div>
  );
}
