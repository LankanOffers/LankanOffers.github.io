import type { OfferAdapter } from "../types";
import { exampleFixtureAdapter } from "./example-fixture";

/** Register adapters here. Only adapters with `enabled: true` run (or all with --all). */
export const adapters: OfferAdapter[] = [exampleFixtureAdapter];
