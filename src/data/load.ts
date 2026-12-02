import merchantsJson from "./merchants.json";
import offersJson from "./offers.json";
import offerUrlsJson from "./offer-urls.json";
import sourceStatusJson from "./source-status.json";
import { readSourceStatus, validateOfferUrls } from "./sources";
import type { Merchant, Offer, OfferUrl, SourceStatus } from "./types";
import { validateData } from "./validate";

/**
 * Loads and validates the data at build time. Server components import this module
 * during `next build`, so invalid data (duplicate ids, unknown references, non-https
 * URLs, bad or reversed dates…) fails the build with a readable list of errors.
 */
export { DataValidationError, isHttpsUrl, isValidIsoDate, validateData, type Dataset } from "./validate";

const dataset = validateData(merchantsJson, offersJson);

export const merchants: Merchant[] = dataset.merchants;
export const offers: Offer[] = dataset.offers;
export const offerUrls: OfferUrl[] = validateOfferUrls(offerUrlsJson, dataset.merchants);
export const sourceStatus: Record<string, SourceStatus> = readSourceStatus(sourceStatusJson);
