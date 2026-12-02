import type { OfferAdapter } from "../types";
import { exampleFixtureAdapter } from "./example-fixture";
import { createOfficialPagesAdapter } from "./official-pages";

/** Register adapters here. Only adapters with `enabled: true` run (or all with --all). */
export function getAdapters(): OfferAdapter[] {
  const maxModelCalls = Number(process.env.REFRESH_MAX_MODEL_CALLS) || 40;
  return [createOfficialPagesAdapter({ maxModelCalls }), exampleFixtureAdapter];
}
