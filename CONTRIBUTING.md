# Contributing to Lanka Offers

Thanks for helping. Accuracy matters more than anything here: people may walk
into a shop expecting a discount because of what this site says.

## Ground rules for offer data

- **Official sources only.** Every offer needs a `sourceUrl` on the merchant's or
  bank's own website (https), where a shopper can check it.
- **Facts, not copies.** Write your own short title and description. Don't copy
  logos, images or long marketing text.
- **Real offers have `"isSample": false`.** Set `lastVerified` to the date you
  checked the official page.
- **No personal data.** Never add card numbers, NIC numbers, phone numbers or
  anything that identifies a person.
- **When unsure, leave it out.** A missing offer is better than a wrong one.

## Automatically imported offers

Offers with ids starting with `auto-` are written by the 3-hourly update workflow and are
replaced on each run. To correct one, report it (below), or change the pages that are read
(`src/data/offer-urls.json`, or `disabled` in `scripts/refresh/sources.json`). Editing the
offer by hand won't stick.
Offers without the `auto-` prefix are never changed by the automation.

## Add a page that lists offers

Pages listed in `src/data/offer-urls.json` are read every 3 hours, and their offers appear
on the site with an "Auto-imported" badge. The **Offer sources** page shows how each one is
doing.

```bash
npm run url:check -- https://www.example.lk/promotions   # preview the offers it would find (writes nothing)
npm run url:add -- https://www.example.lk/promotions --label "Promotions"
npm run url:list                                         # every listed page with its last result
```

`url:add` works out the merchant from the URL when the page is on a merchant's own website.
For any other site, pass `--merchant <id>`. Then commit `src/data/offer-urls.json` and open a
pull request. Once it's merged, the page is read straight away. You can also suggest a page
with the **Suggest an offer page** issue form.

| Field | Required | Notes |
| --- | --- | --- |
| `url` | yes | https only. Must be unique (compared without `#fragment` or trailing slash) |
| `merchantId` | when not inferable | An id from `merchants.json`. Needed for pages that aren't on the merchant's own site |
| `label` | no | Short name shown on the site, e.g. "Card offers" |
| `enabled` | no | `false` keeps the entry but stops reading it (shown as "Paused") |
| `render` | no | `true` for pages whose offers only appear after JavaScript runs (opened in a headless browser; tabs and "Load more" are clicked). Use `npm run url:check -- <url> --render` to preview |
| `notes` | no | Shown under the entry on the Offer sources page |

## Report a problem

Use the issue forms:

- **Report a wrong or expired offer**: `.github/ISSUE_TEMPLATE/report-offer.yml`
- **Suggest a new offer**: `.github/ISSUE_TEMPLATE/new-offer.yml`

## Add or fix an offer with a pull request

1. Fork the repository and create a branch, e.g. `offer/keells-weekend-dec`.
2. Edit `src/data/offers.json` (and `src/data/merchants.json` if the merchant or bank is new).
3. Run the checks:

   ```bash
   npm install
   npm run validate   # schema, ids, references, https URLs, dates
   npm run dev        # look at the offer in the app
   ```

4. Open a pull request with a link to the official page. CI runs lint, typecheck,
   validation, tests, a dependency audit and a full build.

### Offer fields

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Unique kebab-case, e.g. `keells-sampath-weekend-2026-12` |
| `merchantId` | yes | The merchant **or bank** that publishes the offer (an id from `merchants.json`) |
| `title` | yes | ≤ 80 characters |
| `description` | yes | ≤ 280 characters |
| `kind` | yes | `percent`, `flat`, `emi`, `bogo`, `cashback`, `free_delivery`, `bundle` or `other` |
| `discountPercent` | for `percent` | Also used by `cashback`, `bundle` and `other` |
| `discountAmountLKR` | for `flat` | Whole rupees |
| `emiMonths` | for `emi` | 1–60 |
| `minSpendLKR`, `maxDiscountLKR` | no | Minimum bill and discount cap |
| `bankIds` | yes | Banks whose cards qualify (`[]` if any payment works) |
| `merchantIds` | yes | For bank offers: merchants where it applies (`[]` otherwise) |
| `cardTypes` | no | `["credit"]`, `["debit"]` or both |
| `days` | no | e.g. `["sat","sun"]`. Leave it out if the offer runs every day |
| `channel` | yes | Any of `online`, `in_store`, `app` |
| `category` | yes | Lower-case, e.g. `groceries`, `electronics`, `fashion`, `food`, `gifts`, `travel` |
| `validFrom`, `validUntil` | yes | `YYYY-MM-DD` or `null`. Both days are included |
| `sourceUrl` | yes | Official page, https only |
| `lastVerified` | yes | `YYYY-MM-DD`. Offers show "May be outdated" after 14 days |
| `terms` | no | Plain text, ≤ 1000 characters |
| `isSample` | yes | `false` for real offers |
| `featured` | no | Highlights the offer |

The build fails if an id is duplicated, a reference is unknown, a URL isn't https,
a date is invalid or `validUntil` is before `validFrom`. That's on purpose.

## Translations (Sinhala and Tamil)

UI strings live in `src/i18n/en.ts`. `src/i18n/si.ts` and `src/i18n/ta.ts` have
the same keys and fall back to English for anything not yet translated.
Native-speaker review of the existing translations is very welcome.

## Code changes

- Node 20+, `npm install`, then `npm run dev`.
- Before opening a PR: `npm run lint && npm run typecheck && npm test && npm run build`.
- Keep it static: no API routes, server actions or middleware (GitHub Pages only serves files).
- No `dangerouslySetInnerHTML`, no inline event handlers, no third-party scripts
  (the Content-Security-Policy would block them anyway).
- Keep it accessible: keyboard operable, visible focus, 44×44 px touch targets,
  text alternatives for anything shown with colour.
