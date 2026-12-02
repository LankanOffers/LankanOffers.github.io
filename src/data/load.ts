import merchantsJson from "./merchants.json";
import offersJson from "./offers.json";
import type { Merchant, Offer } from "./types";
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
