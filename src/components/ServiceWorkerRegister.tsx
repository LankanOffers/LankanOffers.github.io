"use client";

import { useEffect } from "react";
import { withBasePath } from "@/lib/withBasePath";

/** Registers public/sw.js in production builds only (dev reloads would fight the cache). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register(withBasePath("/sw.js"), { scope: withBasePath("/") })
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          // Cache what this first page view already loaded, so it also works offline.
          const urls = [
            window.location.href,
            ...performance
              .getEntriesByType("resource")
              .map((entry) => entry.name)
              .filter((name) => name.startsWith(window.location.origin)),
          ];
          registration.active?.postMessage({ type: "CACHE_URLS", urls });
        })
        .catch(() => {
          // Offline support is a progressive enhancement; ignore failures.
        });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
