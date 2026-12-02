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
│  ├─ official-pages.ts       # main adapter: official websites → offers (uses Claude)
│  ├─ example-fixture.ts      # example adapter that reads a local file (disabled)
│  └─ index.ts                # adapter registry
├─ discover.ts                # finds offer/promotion pages from links on each homepage
├─ extract.ts                 # Claude extraction + verification against the page text
├─ html.ts                    # HTML → text, links
├─ http.ts                    # politeFetch(): User-Agent, robots.txt, ≥ 2 s between requests
├─ state.ts / state.json      # page content hashes (unchanged pages are not re-read)
└─ sources.json               # per-site overrides: disable a site, add known pages
```

## How the official-pages adapter works

For every merchant and bank in `src/data/merchants.json`:

1. Fetch the homepage (the `website` field) and pick up to 3 **same-site links** whose
   URL or text mentions offers, promotions, deals, discounts or card offers. No URLs are
   guessed; only links the site publishes are followed.
2. Fetch each page and convert it to text. If the text hasn't changed since the last run
   (hash stored in `state.json`), skip it. This keeps runs fast and cheap.
3. For changed pages, ask Claude (`claude-opus-5-5` by default, effort `low`,
   structured output) to list the promotions the page states.
4. **Verify every offer** before keeping it:
   - its `evidence` quote must appear verbatim on the page, and the discount
     percentage or amount must appear in that quote. Invented offers are dropped.
   - expired offers, reversed dates and impossible values are dropped.
   - bank and merchant names are mapped to known ids. Unknown names are ignored.
5. Kept offers get ids starting with `auto-`, `isSample: false`, `lastVerified` = today and
   `sourceUrl` = the official page. The site shows an "Auto-imported" badge on them.

`run.ts` then:

- replaces the earlier auto offers from each page it re-read, and drops auto offers from
  pages a site no longer links to (only when the whole site loaded fine),
- removes a merchant's **sample** offers once real offers exist for it,
- prunes auto offers that ended more than 7 days ago,
- **refuses to save** if more than half of the current auto offers would vanish in one
  run (a site outage or extraction failure). The old data stays live.

Manually added offers (ids without `auto-`) are never touched.

## Setup

1. Create an API key at https://platform.claude.com and add it as an Actions **secret**
   named `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions). Without it,
   the workflow still rebuilds and redeploys every 3 hours, but doesn't read any websites.
2. Make sure Settings → Pages → Source is **GitHub Actions**.
3. If the default branch is protected, allow `github-actions[bot]` to push to it, or the
   "Save changed data" step will fail.
4. Optional repository **variables**:

   | Variable | Default | Effect |
   | --- | --- | --- |
   | `AUTO_UPDATE` | on | `false` stops the scheduled workflow completely |
   | `ENABLE_DATA_REFRESH` | on | `false` keeps rebuilding but stops reading websites |
   | `REFRESH_MODEL` | `claude-opus-5-5` | Model used for extraction |
   | `REFRESH_MAX_MODEL_CALLS` | `40` | Most pages sent to the model per run |

### Cost

Only pages whose text changed are sent to the model. With the default model, one page
costs roughly US$0.05–0.15. The first run reads every page it finds (up to
`REFRESH_MAX_MODEL_CALLS`). Later runs usually read only the few pages that changed.
The worst case is every page changing on every run: 40 calls × 8 runs a day. To cap
spending, lower `REFRESH_MAX_MODEL_CALLS` or choose a cheaper model with `REFRESH_MODEL`,
and set a monthly spend limit in the Claude Console.

## Responsible use

- **Check each site's terms of use.** `robots.txt` is checked automatically, but terms
  can't be. If a site forbids automated access, add its id to `disabled` in `sources.json`.
- Requests identify the bot with a clear User-Agent (`LankaOffersBot`, with a link to this
  repository), wait at least 2 seconds per host, send no cookies, and stop on
  401/403/429. The bot never logs in or tries to get around bot protection.
- Pages built entirely with JavaScript have almost no text in their HTML and are skipped.
  Add another known official page in `extraPages`, or ask the merchant for a feed.
- Only facts are stored: no logos, images or copied marketing text.

## Running it yourself

```bash
ANTHROPIC_API_KEY=... npm run refresh -- --dry-run   # read sites, show what would change
ANTHROPIC_API_KEY=... npm run refresh                # write offers.json and state.json
```

## Writing another adapter

Implement `OfferAdapter` from `types.ts` (see `example-fixture.ts`), use `politeFetch()`
for every request, give its offers ids starting with `auto-`, and register it in
`adapters/index.ts`. Return a `replaces` predicate to retire your earlier offers.
