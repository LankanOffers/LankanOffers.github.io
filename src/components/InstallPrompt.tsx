"use client";

import { useEffect, useState } from "react";
import { storage, STORAGE_KEYS } from "@/lib/storage";
import { useApp } from "./AppProvider";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SESSION_FLAG = "lo:visit-counted";

/**
 * "Add to home screen" hint. Chromium browsers (Android) fire beforeinstallprompt;
 * we show our own dismissible hint from the second visit onwards.
 */
export function InstallPrompt() {
  const { t } = useApp();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visits, setVisits] = useState(0);

  useEffect(() => {
    let count = Number(storage.get(STORAGE_KEYS.visits)) || 0;
    let counted = false;
    try {
      counted = window.sessionStorage.getItem(SESSION_FLAG) === "1";
      if (!counted) window.sessionStorage.setItem(SESSION_FLAG, "1");
    } catch {
      // Storage blocked: count this page view once.
    }
    if (!counted) {
      count += 1;
      storage.set(STORAGE_KEYS.visits, String(count));
    }
    setVisits(count);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismissed = storage.get(STORAGE_KEYS.installDismissed) === "1";
  if (!deferred || visits < 2 || dismissed) return null;

  const dismiss = () => {
    storage.set(STORAGE_KEYS.installDismissed, "1");
    setDeferred(null);
  };

  return (
    <div
      role="region"
      aria-label={t("install.action")}
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-lg lg:bottom-4"
    >
      <p className="flex-1 text-sm">{t("install.text")}</p>
      <button type="button" onClick={dismiss} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-ink-muted hover:bg-subtle">
        {t("install.dismiss")}
      </button>
      <button
        type="button"
        onClick={async () => {
          await deferred.prompt();
          await deferred.userChoice.catch(() => undefined);
          setDeferred(null);
        }}
        className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-strong"
      >
        {t("install.action")}
      </button>
    </div>
  );
}
