/**
 * Analytics hook (intentionally a no-op).
 *
 * Lanka Offers ships with NO analytics or trackers. If you add analytics later:
 *  - use a privacy-friendly, cookie-less tool you can self-host or that is
 *    served from your own origin (the CSP only allows 'self'),
 *  - make it opt-in: only call the real implementation after the user agrees,
 *  - never send search text, card/bank selections or anything personal.
 * Then replace the body of `track` and update the CSP in scripts/postbuild.mjs.
 */
export type AnalyticsEvent =
  | { name: "offer_open"; offerId: string }
  | { name: "offer_source_click"; offerId: string }
  | { name: "offer_share"; offerId: string };

export function track(_event: AnalyticsEvent): void {
  // Intentionally empty.
}
