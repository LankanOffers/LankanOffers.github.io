# Autonomous data refresh

The site updates itself every 3 hours with no human step
(`.github/workflows/update.yml`):

1. **Refresh**: `npm run refresh` reads each merchant's and bank's official website and
   updates `src/data/offers.json`.
2. **Check**: `npm run validate` and `npm test` must pass, or nothing is published.
3. **Save**: changed data is committed to the default branch by `github-actions[bot]`.
4. **Publish**: the site is rebuilt and redeployed to GitHub Pages. This happens every
   run, so "Ends today", "Expired" and "May be outdated" stay correct even when no offer
   changed.

```
scripts/refresh/
├─ run.ts                     # orchestrates: adapters → replace/prune/guard → validate → write
├─ adapters/
│  ├─ official-pages.ts       # main adapter: official websites → offers
│  ├─ example-fixture.ts      # example adapter that reads a local file (disabled)
│  └─ index.ts                # adapter registry
├─ discover.ts                # finds offer/promotion pages from links on each homepage
├─ extract.ts                 # shared prompt, Claude extractor, verification against the page text
├─ github-models.ts           # free AI extraction via GitHub Models (workflow GITHUB_TOKEN)
├─ rules.ts                   # free rule-based extraction (no AI)
├─ html.ts                    # HTML → text, links
├─ http.ts                    # politeFetch(): User-Agent, robots.txt, ≥ 2 s between requests
├─ state.ts / state.json      # page content hashes (unchanged pages are not re-read)
├─ sources.json               # homepage search settings (pages per site, disabled sites)
├─ probe.ts                   # look at a candidate site: robots.txt, text, links, pictures
└─ mypromo-businesses.ts      # businesses promoting on mypromo.lk, with their official websites

src/data/offer-urls.json      # the pages you list for reading (npm run url:add)
src/data/source-status.json   # written each run: outcome per page (shown on /sources/)
```

## How the official-pages adapter works

For every merchant and bank in `src/data/merchants.json`:

1. Collect the pages to read:
   - every enabled URL listed for it in **`src/data/offer-urls.json`** (any https site),
   - plus up to 3 **same-site links** from its homepage whose URL or text mentions offers,
     promotions, deals, discounts or card offers. No URLs are guessed; only links the site
     publishes are followed. Merchants listed in `disabled` in `sources.json` skip this
     homepage search, but their listed URLs are still read.
2. Fetch each page and convert it to text. If the text hasn't changed since the last run
   (hash stored in `state.json`), skip it and mark its offers as re-checked today.
3. Read the offers from changed pages using the best extractor available (below).
4. **Verify every offer** before keeping it:
   - its `evidence` quote must appear verbatim on the page, and the discount
     percentage or amount must appear in that quote. Invented offers are dropped.
   - expired offers, reversed dates and impossible values are dropped.
   - bank and merchant names are mapped to known ids. Unknown names are ignored.
5. Kept offers get ids starting with `auto-`, `isSample: false`, `lastVerified` = today and
   `sourceUrl` = the official page. The site shows an "Auto-imported" badge on them.
6. Each kept offer also gets the picture shown with it on that page, if there is one (`imageUrl`):
   the picture on its card on a listing, or its own page's picture (`images.ts`). Only https
   pictures that look like content are used: no logos, icons, svg/gif, tiny or repeated images.
   The site loads them from the publisher's site, without a referrer, and hides any that fail.

`run.ts` then:

- replaces the earlier auto offers from each page it re-read, and drops auto offers from
  pages a site no longer links to (only when the whole site loaded fine),
- removes a merchant's **sample** offers once real offers exist for it,
- prunes auto offers that ended more than 7 days ago,
- **refuses to save** if more than half of the current auto offers would vanish in one
  run (a site outage or extraction failure). The old data stays live.

Manually added offers (ids without `auto-`) are never touched.

### Extractors (free by default)

| Extractor | Cost | When it is used |
| --- | --- | --- |
| **GitHub Models** (`openai/gpt-4.1-mini` by default) | **Free.** Uses the workflow's own `GITHUB_TOKEN` with `permissions: models: read`; no key or billing | Default inside GitHub Actions, for up to 12 changed pages per run |
| **Built-in rules** | **Free**, no AI, no limits | Always available: used when no AI is configured, when an AI call fails (for example the free daily quota is used up), or when the run's AI budget is spent. Those pages are re-read with AI on a later run. |
| Claude API | Paid (your API key) | Only if you add the optional secret `ANTHROPIC_API_KEY` |

The built-in rules recognise patterns such as "20% off", "LKR 2,000 off", "0% interest
instalments … 24 months", "buy 1 get 1", "free delivery" and "5% cashback". From the
lines around each match they also read Sri Lankan date formats, bank and merchant
names, credit/debit, weekdays and weekends, minimum spend and caps. They are less
thorough than an AI model and skip offers they can't read confidently.

GitHub Models' free tier is rate-limited per day and caps how long a request can be.
That's why each run reads at most 12 pages with it (8 runs a day) and only the first
16,000 characters of a long page (the cut is logged). Check the current limits in the
GitHub Models documentation. If you hit them, lower `REFRESH_MAX_MODEL_CALLS`.

## Setup

Nothing is required: the workflow uses the free extractors by default. Make sure:

1. Settings → Pages → Source is **GitHub Actions**.
2. If the default branch is protected, `github-actions[bot]` is allowed to push to it, or
   the "Save changed data" step will fail.
3. GitHub Models is enabled for the account or organization. It is on by default for
   personal accounts; organizations can turn it off in their settings. If it is
   unavailable, runs fall back to the built-in rules automatically.

Optional repository **variables** (Settings → Secrets and variables → Actions → Variables):

| Variable | Default | Effect |
| --- | --- | --- |
| `AUTO_UPDATE` | on | `false` stops the scheduled workflow completely |
| `REFRESH_EVERY_MINUTES` | 165 | Least time between two scheduled updates (the workflow is woken twice an hour) |
| `CHAIN_UPDATES` | on | `false` stops each update from starting the next one itself (backup for GitHub's scheduler) |
| `ENABLE_DATA_REFRESH` | on | `false` keeps rebuilding but stops reading websites |
| `REFRESH_EXTRACTOR` | `auto` | `rules` (no AI at all), `github-models`, or `claude` |
| `GITHUB_MODELS_MODEL` | `openai/gpt-4.1-mini` | Any chat model from the GitHub Models catalog |
| `REFRESH_MAX_MODEL_CALLS` | 12 (GitHub Models) / 40 (Claude) | Most pages sent to the AI per run |
| `REFRESH_MODEL` | `claude-opus-5-5` | Model for the optional paid Claude extractor |

The optional `ANTHROPIC_API_KEY` **secret** switches to the paid Claude API (roughly
US$0.05–0.15 per changed page with the default model). Set a spend limit in the Claude
Console if you use it.

## Page status

Every run records what happened to each page in `src/data/source-status.json`, and the
site shows it on the **Offer sources** page (`/sources/`) and on merchant and bank pages:

| Status | Meaning |
| --- | --- |
| Working | Offers were read from the page this run |
| Working, no changes | The page text hasn't changed; its offers were re-confirmed |
| No offers found | The page was read but no offer passed verification |
| Can't be read | Not a web page, or almost no text without JavaScript |
| Blocked by the site | robots.txt disallows it, or the site refused (401/403/429) |
| Error | Network or server error; tried again next run |

## Responsible use

- **Check each site's terms of use.** `robots.txt` is checked automatically, but terms
  can't be. If a site forbids automated access, add its id to `disabled` in `sources.json`.
- Requests identify the bot with a clear User-Agent (`LankaOffersBot`, with a link to this
  repository), wait at least 2 seconds per host, send no cookies, and stop on
  401/403/429. The bot never logs in or tries to get around bot protection.
- Pages built entirely with JavaScript have almost no text in their HTML and are skipped.
  List another page that shows the same offers in `src/data/offer-urls.json`, or ask the merchant for a feed.
- Only facts are stored: no logos, images or copied marketing text.

## Finding more merchants

`npx tsx scripts/refresh/mypromo-businesses.ts` lists the businesses and banks that currently
have promotions on mypromo.lk, with the official website each one's profile links to. It is a
discovery aid only: mypromo.lk's terms forbid reproducing its content, so nothing is imported
from it. Official websites from that list are added to `src/data/merchants.json` after review,
and their offers are read from those websites like any other merchant's. Businesses without an
own website (only Facebook or Instagram) and global hotel-group sites are left out.

## Running it yourself

```bash
npm run refresh -- --dry-run      # built-in rules: read sites, show what would change
npm run refresh                   # write offers.json and state.json
GITHUB_TOKEN=<token with GitHub Models access> REFRESH_EXTRACTOR=github-models npm run refresh -- --dry-run
```

## Writing another adapter

Implement `OfferAdapter` from `types.ts` (see `example-fixture.ts`), use `politeFetch()`
for every request, give its offers ids starting with `auto-`, and register it in
`adapters/index.ts`. Return a `replaces` predicate to retire your earlier offers.
