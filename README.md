# Lanka Offers

> Current deals, discounts and bank card promotions from Sri Lankan retailers,
> supermarkets, food delivery apps and banks, in one place.

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Hosted on GitHub Pages](https://img.shields.io/badge/hosted%20on-GitHub%20Pages-222?logo=github)](https://pages.github.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Lanka Offers is a fast, installable web app (PWA) for finding and comparing offers:
percentage and flat discounts, 0% instalment (EMI) plans, cashback, free delivery,
weekend grocery deals and festival sales (Avurudu, Vesak, Christmas, 11.11, Black Friday).
It is a fully static Next.js site, so it runs free on GitHub Pages with no backend,
no database and no API keys.

> [!WARNING]
> **Sample data.** The offers in this repository are *sample data* (`"isSample": true`)
> that show how the app works. They are **not real promotions**. The app shows a
> banner whenever sample offers are visible: *"Sample data: verify every offer on the
> merchant's or bank's official page before you buy."* Lanka Offers isn't affiliated
> with any merchant or bank. Names are used only to identify offers, and official logos
> are deliberately not used.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Local setup](#local-setup)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Custom domain](#custom-domain)
- [Adding and editing offers](#adding-and-editing-offers)
- [Keeping data fresh (autonomous updates)](#keeping-data-fresh-autonomous-updates)
- [Offer URLs](#offer-urls)
- [Project structure](#project-structure)
- [Security and privacy](#security-and-privacy)
- [Accessibility](#accessibility)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Screenshots

| Mobile | Desktop |
| --- | --- |
| ![Home page on a phone, with offer search and type filters](docs/screenshots/mobile.png) | ![Home page on desktop with the filter sidebar and an offer grid](docs/screenshots/desktop.png) |

| Offer details | Dark theme |
| --- | --- |
| ![Offer detail sheet with validity, terms and a link to the official page](docs/screenshots/mobile-detail.png) | ![Home page in dark theme](docs/screenshots/desktop-dark.png) |

## Features

- **Search** across offer titles, descriptions, merchants, banks and categories
  (ignores case and accents, debounced as you type).
- **Filters**: merchant type, merchant, bank/card, category, offer kind (percent off,
  0% EMI, cashback, free delivery…), channel (online, in-store, app), *valid today*
  (checks the weekday and dates in Asia/Colombo time), *ending soon* (≤ 7 days) and
  *show expired*.
- **Sort**: ending soonest (default), highest % off, newest verified, A–Z.
- **Shareable views**: every filter, search and sort is kept in the URL, so a filtered
  view can be sent over WhatsApp and opens exactly the same. `?offer=<id>` opens a
  specific offer.
- **Offer cards** with a value badge ("25% OFF", "LKR 2,000 OFF", "0% EMI · 24 mo"),
  participating banks, valid days, an expiry line and badges (*Sample*, *May be
  outdated*, *Featured*, *Card offer*), plus a detail sheet with the full terms.
- **Honest data**: expired offers are hidden by default; offers verified more than 14
  days ago are marked *May be outdated*; every offer links to its official page.
- **Favourites** and **My cards** (tick the banks you hold to hide offers you can't
  use). Both are stored only on your device, and the app keeps working when storage
  is blocked.
- **Merchant and bank pages**: `/merchants/`, `/merchants/<id>/`, `/banks/`, `/banks/<id>/`
  (bank offers grouped by merchant), each listing the pages checked for its offers.
- **Offer sources** (`/sources/`): every page the site reads for offers (listed in
  `src/data/offer-urls.json` or found automatically), its status, and the offers it gave.
- **PWA**: installable, with an offline fallback and a small hand-written service
  worker (network-first for pages and data, so new offers show up after a redeploy).
- **Light, dark and system themes** with no flash on load. **English** UI, with
  Sinhala and Tamil files ready for translation (Noto Sans Sinhala/Tamil load only
  when those languages are active).

## Tech stack

| | |
| --- | --- |
| Framework | Next.js 15 (App Router, static export) + React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 |
| Data validation | Zod (at build time and in `npm run validate`) |
| Tests | Vitest (+ V8 coverage) |
| Hosting | GitHub Pages via GitHub Actions |

## Local setup

Requires **Node.js 20+**.

```bash
git clone https://github.com/<owner>/<repo>.git
cd <repo>
npm install
npm run dev          # http://localhost:3000 (development, hot reload)
```

Build and preview the static site exactly as GitHub Pages will serve it:

```bash
npm run build        # static export to ./out (+ CSP hashes, see below)
npx serve out        # or: npm start  (built-in server, supports a base path)
```

To test a project-site sub-path such as `/lanka-offers`:

```bash
NEXT_PUBLIC_BASE_PATH=/lanka-offers npm run build
NEXT_PUBLIC_BASE_PATH=/lanka-offers npm start   # http://localhost:3000/lanka-offers/
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Static export to `./out`, then `scripts/postbuild.mjs` adds the CSP |
| `npm start` | Serves `./out` (respects `NEXT_PUBLIC_BASE_PATH`, `PORT`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run validate` | Validates the offer data and prints a summary |
| `npm test` | Unit tests (`npm run test:coverage` for coverage) |
| `npm run url:add` / `url:check` / `url:list` | Manage and preview the offer pages in `src/data/offer-urls.json` |
| `npm run refresh` | Reads official websites and updates the offers (free rule-based extraction locally) |

## Deploy to GitHub Pages

1. **Create a repository** on GitHub and **push** this code to its `main` branch.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run the *Deploy to GitHub Pages* workflow from the **Actions**
   tab). The workflow runs `npm ci`, validates the data, builds the static export and
   deploys `./out`.
4. Your site is live at `https://<owner>.github.io/<repo>/` (the deploy job shows the URL).

**The base path is set automatically.** The deploy workflow sets
`NEXT_PUBLIC_BASE_PATH` from the repository name, so the repo name is never
hard-coded:

| Repository | Served from | Base path |
| --- | --- | --- |
| `<owner>/<anything>` (project site) | `https://<owner>.github.io/<anything>/` | `/<anything>` |
| `<owner>/<owner>.github.io` (user/organisation site) | `https://<owner>.github.io/` | `""` |
| Any repo with `public/CNAME` (custom domain) | `https://your-domain/` | `""` |

The workflow also sets `NEXT_PUBLIC_REPO_URL`, which the About page uses for the
"Report an offer" and "Suggest a new offer" links.

## Custom domain

1. Create `public/CNAME` containing only your domain, e.g. `offers.example.lk`.
2. Point DNS at GitHub Pages: a `CNAME` record to `<owner>.github.io` for a
   subdomain, or GitHub's `A`/`AAAA` records for an apex domain.
3. In **Settings → Pages**, enter the domain and enable **Enforce HTTPS**.
4. The base path must be `""` for a custom domain. The deploy workflow does this
   automatically when `public/CNAME` exists. For manual builds, use
   `NEXT_PUBLIC_BASE_PATH=""`.

## Adding and editing offers

All data lives in two hand-editable JSON files:

- `src/data/merchants.json`: merchants and banks
- `src/data/offers.json`: offers

A complete offer looks like this:

```json
{
  "id": "keells-sampath-weekend-2026-12",
  "merchantId": "keells",
  "title": "15% off weekend groceries with Sampath credit cards",
  "description": "Save on your weekend grocery bill at Keells when you pay with a Sampath Bank credit card.",
  "kind": "percent",
  "discountPercent": 15,
  "minSpendLKR": 5000,
  "maxDiscountLKR": 2500,
  "bankIds": ["sampath"],
  "merchantIds": [],
  "cardTypes": ["credit"],
  "days": ["sat", "sun"],
  "channel": ["in_store", "online"],
  "category": "groceries",
  "validFrom": "2026-12-01",
  "validUntil": "2027-01-31",
  "sourceUrl": "https://www.keellssuper.com",
  "imageUrl": "https://www.keellssuper.com/media/offer.jpg",
  "lastVerified": "2026-12-02",
  "terms": "Copy the key conditions from the official page in your own words.",
  "isSample": false,
  "featured": false
}
```

And a merchant:

```json
{
  "id": "keells",
  "name": "Keells",
  "type": "supermarket",
  "website": "https://www.keellssuper.com",
  "categories": ["groceries"]
}
```

Then run `npm run validate`. The same checks run during `npm run build`, and **the build
fails** with a clear message if an id is duplicated, a `merchantId`, `bankIds` or
`merchantIds` reference is unknown, a URL is not https, a date is invalid or
`validUntil` is before `validFrom`. See [CONTRIBUTING.md](CONTRIBUTING.md) for every
field.

> Before going live with real data, check every seed URL (merchant websites and
> `sourceUrl`s) and replace the sample offers with verified ones (`"isSample": false`).
> Once no sample offers are visible, the sample-data banner disappears on its own.

## Keeping data fresh (autonomous updates)

The site **updates itself every 3 hours** with no human step
(`.github/workflows/update.yml`). GitHub often starts scheduled runs late or skips them, so
the workflow is woken twice an hour and a quick check lets it through only when the last
successful update is 2h45m old or more. A skipped slot never leaves the site stale for long. As a backup that doesn't depend on
GitHub's scheduler at all, each update also starts the next one after a wait (the `next` job).

1. It reads the offer and promotion pages linked from each merchant's and bank's
   **official website** and turns them into offers. This is **free**: it uses GitHub Models
   with the workflow's own token (no API key), and falls back to built-in rules that
   need no AI at all.
2. Every offer is checked against the page before it is kept: its quoted wording and its
   discount must actually appear there, or it is dropped. Kept offers show an
   **"Auto-imported"** badge and link to the page they came from.
3. The data is validated and the tests run. If anything fails, nothing is published.
4. Changed data is committed, and the site is rebuilt and redeployed. The rebuild happens
   every run, so expiry and "May be outdated" labels stay current.

Old auto-imported offers are replaced when a page changes and pruned 7 days after they
end. A merchant's sample offers are removed once real offers exist for it. If a run
would wipe out most current offers at once (a site outage, for example), it saves
nothing and the old data stays live.

**No setup or key is needed**: once the workflow is on the default branch it runs on
its own. Optionally, a paid Claude API key (`ANTHROPIC_API_KEY` secret) can be used
instead. Settings, the free-tier limits and the responsible-use rules (robots.txt, rate
limits, no logins or bot bypassing) are in [`scripts/refresh/README.md`](scripts/refresh/README.md). Community
corrections through the issue forms and pull requests still work alongside it.

## Offer URLs

You can list any web pages that show offers in **`src/data/offer-urls.json`**. The site reads
them every 3 hours and shows the offers it finds, and the **Offer sources** page (`/sources/`)
shows each page's status, when it was last checked and which offers came from it.

```json
{
  "urls": [
    { "url": "https://www.example-bank.lk/card-offers", "label": "Card offers" },
    { "url": "https://deals.example.lk/keells", "merchantId": "keells", "label": "Weekly deals" },
    { "url": "https://www.example.lk/old-page", "enabled": false, "notes": "Paused: page moved" }
  ]
}
```

- `merchantId` can be left out when the URL is on a merchant's own website (it's matched by
  domain). Otherwise, name the merchant or bank from `merchants.json`.
- `"render": true` opens the page in a headless browser (Chromium, in GitHub Actions)
  for pages that only show their offers after JavaScript runs, such as Sampath Bank's
  offer tabs and HNB's card promotions. The browser also clicks the page's tabs and
  "Load more" buttons, and offer pages linked from it are opened the same way. No
  internal APIs are called; robots.txt and the 2-second per-site spacing still apply.
- The file is validated during the build and by `npm run validate`: https only, no
  duplicates, known merchants.
- Helpers: `npm run url:check -- <url>` previews the offers a page would give (writes
  nothing), `npm run url:add -- <url> [--merchant <id>] [--label "..."]` adds it safely, and
  `npm run url:list` shows every page with its last result.
- When the file changes on `main`, the update workflow runs straight away, so new pages
  appear within minutes.

Offers from these pages get the same checks as everything else: they're only kept if their
wording and discount are found on the page.

## Project structure

```
.
├─ .github/
│  ├─ workflows/deploy.yml        # build + deploy to Pages (base path set automatically)
│  ├─ workflows/ci.yml            # lint, typecheck, validate, tests, audit, build
│  ├─ workflows/update.yml        # every 3 hours: refresh data, validate, commit, redeploy
│  └─ ISSUE_TEMPLATE/             # report-offer.yml, new-offer.yml
├─ public/                        # .nojekyll, icons, manifest, sw.js, offline.html, theme-init.js
├─ scripts/
│  ├─ validate-data.ts            # npm run validate
│  ├─ postbuild.mjs               # per-page CSP hashes, copies data to out/data/
│  ├─ serve.mjs                   # npm start (static server with base path support)
│  ├─ generate-icons.mjs          # regenerates PWA icons
│  └─ refresh/                    # autonomous refresh: discovery, Claude extraction, verification
├─ src/
│  ├─ app/                        # routes: /, /merchants/[id], /banks/[id], /sources, /favourites, /about, 404
│  ├─ components/                 # Header, BottomNav, SearchBar, FilterPanel, OfferCard, OfferDetail…
│  ├─ data/                       # merchants.json, offers.json, offer-urls.json, source-status.json, validation
│  ├─ hooks/                      # storage-backed state, Colombo "today"
│  ├─ i18n/                       # en.ts, si.ts, ta.ts, index.ts
│  └─ lib/                        # filter, sort, dates (Asia/Colombo), format, url-state, storage…
├─ tests/                         # Vitest unit tests
├─ CONTRIBUTING.md
└─ LICENSE (MIT)
```

## Security and privacy

- **No trackers or analytics.** `src/lib/analytics.ts` is a documented no-op hook. Any
  future analytics must be privacy-friendly and opt-in.
- **Content-Security-Policy** as a `<meta http-equiv>` tag (GitHub Pages can't set
  headers): `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline';
  script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'`.
  Next.js puts small inline scripts in each page, so `scripts/postbuild.mjs` adds their
  exact SHA-256 hashes to that page's `script-src` instead of allowing `'unsafe-inline'`.
  The build fails if a page contains inline event handlers or `javascript:` URLs.
  (The dev server does not apply the CSP.)
- `referrer: strict-origin-when-cross-origin`. All external links use
  `rel="noopener noreferrer"`.
- Every URL in the data is validated as https and rendered only as an `href`. There is
  no `dangerouslySetInnerHTML` anywhere (ESLint enforces `react/no-danger`).
- The app never asks for, stores or sends card numbers, NIC numbers, phone numbers or
  any personal data. Favourites and "My cards" (bank names only) stay in `localStorage`.
- CI runs `npm audit --omit=dev --audit-level=high`. `package.json` pins Next.js's
  bundled PostCSS to a patched version through `overrides`.

## Accessibility

Built to WCAG 2.1 AA: semantic landmarks with one `<h1>` per page, a skip link,
keyboard-operable controls with a visible focus ring, 44×44 px touch targets, text
contrast of at least 4.5:1 in both themes, native `<dialog>` modals (focus kept inside,
Esc closes, focus returns), an `aria-live` region announcing result counts, badges that
always include text, and `prefers-reduced-motion` support.

## Roadmap

- [ ] Render JavaScript-only promotion pages (headless browser) in the refresh pipeline
- [ ] Complete, native-reviewed Sinhala and Tamil translations
- [ ] Price and offer alerts via Web Push (needs a small backend to store subscriptions)
- [ ] Merchant-submitted offers with a verification step
- [ ] Per-offer pages for better search-engine indexing

## Contributing

Corrections and new offers are very welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
