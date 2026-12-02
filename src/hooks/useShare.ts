"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { BASE_PATH } from "@/lib/withBasePath";

export type ShareStatus = "idle" | "copied" | "failed";

/** Absolute link that opens the offer's detail view on the home page. */
export function offerShareUrl(offerId: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}${BASE_PATH}/?offer=${encodeURIComponent(offerId)}`;
}

/** Web Share API where available (mobile), otherwise copy the link to the clipboard. */
export function useShare() {
  const [status, setStatus] = useState<ShareStatus>("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flash = (next: ShareStatus) => {
    setStatus(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus("idle"), 2500);
  };

  const share = useCallback(async (offerId: string, title: string) => {
    const url = offerShareUrl(offerId);
    track({ name: "offer_share", offerId });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("copied");
    } catch {
      flash("failed");
    }
  }, []);

  return { share, status };
}
