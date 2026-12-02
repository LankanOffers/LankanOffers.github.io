"use client";

import { useStoredString } from "@/hooks/useStored";
import { storage, STORAGE_KEYS } from "@/lib/storage";
import { useApp } from "./AppProvider";
import { AlertIcon, CloseIcon } from "./Icons";

/** Shown whenever sample offers are visible. Dismissal is remembered on this device. */
export function SampleDataBanner({ visible }: { visible: boolean }) {
  const { t } = useApp();
  const dismissed = useStoredString(STORAGE_KEYS.sampleBannerDismissed) === "1";
  if (!visible || dismissed) return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-3 pl-4 text-warning">
      <AlertIcon className="mt-0.5 shrink-0" />
      <p className="flex-1 text-sm font-medium">{t("sampleBanner.text")}</p>
      <button
        type="button"
        onClick={() => storage.set(STORAGE_KEYS.sampleBannerDismissed, "1")}
        aria-label={t("sampleBanner.dismiss")}
        className="-my-2 -mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
      >
        <CloseIcon width={18} height={18} />
      </button>
    </div>
  );
}
