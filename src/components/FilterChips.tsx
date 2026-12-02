"use client";

import type { FilterState } from "@/lib/filter";
import { useApp } from "./AppProvider";
import { CloseIcon } from "./Icons";

interface ActiveChip {
  key: string;
  label: string;
  remove: () => void;
}

export function FilterChips({
  state,
  onChange,
  onClearAll,
}: {
  state: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  onClearAll: () => void;
}) {
  const { t, merchantsById } = useApp();
  const name = (id: string) => merchantsById.get(id)?.name ?? id;

  const chips: ActiveChip[] = [];
  if (state.q.trim()) chips.push({ key: "q", label: `“${state.q.trim()}”`, remove: () => onChange({ q: "" }) });
  if (state.type !== "all") chips.push({ key: "type", label: t(`type.${state.type}`), remove: () => onChange({ type: "all" }) });
  for (const id of state.merchants)
    chips.push({ key: `m-${id}`, label: name(id), remove: () => onChange({ merchants: state.merchants.filter((x) => x !== id) }) });
  for (const id of state.banks)
    chips.push({ key: `b-${id}`, label: name(id), remove: () => onChange({ banks: state.banks.filter((x) => x !== id) }) });
  if (state.myCards) chips.push({ key: "mine", label: t("filters.myCardsManage"), remove: () => onChange({ myCards: false }) });
  for (const c of state.categories)
    chips.push({ key: `c-${c}`, label: c.charAt(0).toUpperCase() + c.slice(1), remove: () => onChange({ categories: state.categories.filter((x) => x !== c) }) });
  for (const k of state.kinds)
    chips.push({ key: `k-${k}`, label: t(`kind.${k}`), remove: () => onChange({ kinds: state.kinds.filter((x) => x !== k) }) });
  for (const ch of state.channels)
    chips.push({ key: `ch-${ch}`, label: t(`channel.${ch}`), remove: () => onChange({ channels: state.channels.filter((x) => x !== ch) }) });
  if (state.validToday) chips.push({ key: "today", label: t("filters.validToday"), remove: () => onChange({ validToday: false }) });
  if (state.endingSoon) chips.push({ key: "soon", label: t("filters.endingSoon"), remove: () => onChange({ endingSoon: false }) });
  if (state.showExpired) chips.push({ key: "expired", label: t("filters.showExpired"), remove: () => onChange({ showExpired: false }) });

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="sr-only">{t("filters.active")}</h2>
      <ul className="contents">
        {chips.map((chip) => (
          <li key={chip.key}>
            <button
              type="button"
              onClick={chip.remove}
              aria-label={t("filters.remove", { label: chip.label })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft pl-3.5 pr-2.5 text-sm font-medium text-accent-strong hover:border-accent"
            >
              {chip.label}
              <CloseIcon width={16} height={16} />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClearAll}
        className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-accent underline-offset-2 hover:underline"
      >
        {t("filters.clearAll")}
      </button>
    </div>
  );
}
