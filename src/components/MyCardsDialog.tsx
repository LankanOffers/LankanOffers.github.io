"use client";

import { useId } from "react";
import { toggleInList } from "@/lib/storage";
import { useApp } from "./AppProvider";
import { Dialog } from "./Dialog";
import { CloseIcon } from "./Icons";
import { MonogramAvatar } from "./MonogramAvatar";

/** Lets the user tick the banks whose cards they hold. Stored locally; never asks for card details. */
export function MyCardsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, merchants, myCards, setMyCards } = useApp();
  const titleId = useId();
  const banks = merchants.filter((m) => m.type === "bank");
  return (
    <Dialog open={open} onClose={onClose} labelledBy={titleId}>
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-bold">
            {t("myCards.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("offer.close")}
            className="-m-2 inline-flex size-11 items-center justify-center rounded-full hover:bg-subtle"
          >
            <CloseIcon />
          </button>
        </div>
        <p className="mt-2 text-sm text-ink-muted">{t("myCards.body")}</p>
        <fieldset className="mt-4">
          <legend className="sr-only">{t("myCards.title")}</legend>
          <ul className="grid gap-1 sm:grid-cols-2">
            {banks.map((bank) => (
              <li key={bank.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-subtle">
                  <input
                    type="checkbox"
                    checked={myCards.includes(bank.id)}
                    onChange={() => setMyCards(toggleInList(myCards, bank.id))}
                    className="size-5 accent-[var(--accent)]"
                  />
                  <MonogramAvatar id={bank.id} name={bank.name} size="sm" />
                  <span className="text-sm">{bank.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-accent px-4 font-semibold text-on-accent hover:bg-accent-strong"
        >
          {t("myCards.done")}
        </button>
      </div>
    </Dialog>
  );
}
