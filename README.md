# LankanOffers

> Deals, discounts and promotions from across Sri Lanka, collected in one place.

[![Website](https://img.shields.io/badge/website-lankanoffers.github.io-blue)](https://lankanoffers.github.io)
[![GitHub Pages](https://img.shields.io/badge/hosted%20on-GitHub%20Pages-222?logo=github)](https://pages.github.com/)

**Live site:** https://lankanoffers.github.io

---

## Table of contents

- [About](#about)
- [Features](#features)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Deployment](#deployment)
- [Adding or updating an offer](#adding-or-updating-an-offer)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)
- [License](#license)

## About

LankanOffers is a static website, hosted on GitHub Pages, that lists current offers in Sri Lanka. These include bank card promotions, retail and supermarket deals, dining discounts, travel packages and seasonal sales. The aim is to let shoppers find the best deals without checking dozens of separate websites and social media pages.

## Features

- 🏷️ **Offer listings**: each offer shows the merchant, discount, validity period and terms
- 🗂️ **Categories**: offers grouped by type, such as banks and cards, dining, shopping, travel and online
- 📱 **Responsive design**: works on mobile, tablet and desktop
- ⚡ **Fast and free**: a static site with no backend, served by GitHub Pages

> **Note:** The project is in its early stages. Some features above are planned and not yet built.

## Project structure

GitHub Pages serves the site from the root of the default branch. A typical layout:

```
LankanOffers.github.io/
├── index.html        # Home page
├── assets/
│   ├── css/          # Stylesheets
│   ├── js/           # Scripts
│   └── images/       # Logos, banners and icons
├── data/             # Offer data (e.g. JSON)
└── README.md
```

## Getting started

You don't need a build step. To run the site locally:

```bash
# 1. Clone the repository
git clone https://github.com/LankanOffers/LankanOffers.github.io.git
cd LankanOffers.github.io

# 2. Start a local web server (pick one)
python3 -m http.server 8000
# or
npx serve .

# 3. Open the site
# http://localhost:8000
```

> Use a local server instead of opening `index.html` directly. Browsers block `fetch()` requests for local data files when you open a page from `file://`.

## Deployment

GitHub Pages deploys the site automatically:

1. Push or merge changes to the default branch (`main`).
2. GitHub Pages builds and publishes the site, usually within a minute or two.
3. The changes appear at https://lankanoffers.github.io.

The deployment settings are under **Settings → Pages** in the repository.

## Adding or updating an offer

1. Create a branch: `git checkout -b add-offer-<merchant-name>`
2. Add or edit the offer and include these details:
   - Merchant or provider name
   - Offer description and discount amount
   - Start and end dates
   - Eligibility or terms (e.g. "Valid for XYZ Bank credit cards only")
   - A link to the official source
3. Check the change locally (see [Getting started](#getting-started)).
4. Open a pull request that describes the change and links to the source.

Remove expired offers, or mark them as expired, so the listings stay accurate.

## Contributing

Contributions are welcome. You can help by:

- 🆕 Submitting new offers with a link to the official source
- 🐛 Reporting broken links, expired deals or display problems in [Issues](https://github.com/LankanOffers/LankanOffers.github.io/issues)
- 💡 Suggesting features or design improvements
- 🔧 Opening pull requests with fixes or enhancements

Please keep pull requests focused on a single change, and check that the site still works locally before you submit.

## Disclaimer

LankanOffers is an independent listing site. It is not affiliated with any of the banks, merchants or brands it lists. Offer details are provided for information only and can change without notice. Always check the terms with the provider before making a purchase.

## License

No license has been chosen for this project yet. Until one is added, all rights are reserved by the repository owner. To allow reuse, add a `LICENSE` file (e.g. [MIT](https://choosealicense.com/licenses/mit/)).
