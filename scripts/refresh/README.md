# Data refresh adapters

GitHub Pages can't fetch live data, so fresh offers reach the site through a
**scheduled workflow that opens a pull request** for a person to review
(`.github/workflows/refresh-data.yml`). The workflow is **off by default**.

```
scripts/refresh/
├─ run.ts                 # runs adapters, merges by id, validates, writes offers.json
├─ http.ts                # politeFetch(): User-Agent, robots.txt, ≥ 2 s between requests
├─ types.ts               # OfferAdapter interface
├─ adapters/
│  ├─ index.ts            # register adapters here
│  └─ example-fixture.ts  # example: reads fixtures/example-offers.json (no network)
└─ fixtures/
```

Try it locally:

```bash
npm run refresh -- --all --dry-run   # runs every adapter, writes nothing
```

## Rules every adapter must follow

Before writing an adapter for a site:

1. **Read the site's terms of use and `robots.txt`.** If they forbid automated
   access, don't write the adapter. Ask the merchant or bank for a feed instead.
2. **Prefer official, public, machine-readable sources**: RSS, JSON feeds or a
   public promotions page. Never scrape pages behind a login.
3. **Use `politeFetch()` from `http.ts` for every request.** It identifies the bot
   with a clear User-Agent, checks `robots.txt`, waits at least 2 seconds between
   requests to the same host, and sends no cookies.
4. **Never log in, and never bypass paywalls, CAPTCHAs or bot protection.** Treat
   401, 403 and 429 responses as a stop sign; `politeFetch()` throws on them.
5. **Copy facts, not content.** Store only what the schema needs. Don't copy logos,
   images or long marketing text.
6. **Set `sourceUrl`** to the official page a shopper can check, and
   **`lastVerified`** to today. Set `isSample: false` only for real, checked offers.
7. **Keep keys out of the repo.** If a source needs an API key, store it in
   GitHub Actions secrets and read it from `process.env`. It must never reach the
   client bundle (no `NEXT_PUBLIC_` prefix).

## Writing an adapter

```ts
// scripts/refresh/adapters/example-bank.ts
import type { OfferAdapter } from "../types";
import { politeFetch } from "../http";
import { colomboDate } from "../../../src/lib/dates";

export const exampleBankAdapter: OfferAdapter = {
  id: "example-bank",
  source: "https://www.example-bank.lk/promotions.json (official JSON feed)",
  enabled: true,
  async fetchOffers() {
    const feed = JSON.parse(await politeFetch("https://www.example-bank.lk/promotions.json", "application/json"));
    const today = colomboDate(new Date());
    return feed.items.map((item: { id: string; title: string; summary: string; url: string; percent: number; ends: string }) => ({
      id: `example-bank-${item.id}`,
      merchantId: "example-bank",          // must exist in merchants.json
      title: item.title.slice(0, 80),
      description: item.summary.slice(0, 280),
      kind: "percent",
      discountPercent: item.percent,
      bankIds: ["example-bank"],
      merchantIds: [],
      channel: ["in_store"],
      category: "groceries",
      validFrom: null,
      validUntil: item.ends,
      sourceUrl: item.url,                  // https only
      lastVerified: today,
      isSample: false,
    }));
  },
};
```

Then add it to `adapters/index.ts`. `run.ts` validates the merged data with the
same rules as the build, so a bad mapping fails the run instead of reaching the site.

## Enabling the scheduled workflow

1. Add at least one real, reviewed adapter with `enabled: true`.
2. In the repository, open **Settings → Secrets and variables → Actions →
   Variables** and add `ENABLE_DATA_REFRESH` = `true`.
3. Optional: add the variable `REFRESH_CONTACT_URL` (shown in the bot's
   User-Agent) and any API keys as **secrets**.
4. The workflow runs daily at 02:30 Sri Lanka time (`0 21 * * *` UTC), or on
   demand from the Actions tab. It opens or updates a pull request. Review every
   change against the official pages before merging.
