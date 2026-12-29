# LabelIQ

[![CI](https://github.com/nitinbharadwaj819-ux/LabelIQ/actions/workflows/ci.yml/badge.svg)](https://github.com/nitinbharadwaj819-ux/LabelIQ/actions/workflows/ci.yml)

**Flip before you bite.** LabelIQ is a full-stack web app that reads the ingredient lists of 1,500+ packaged foods sold in India and grades each one from A to F by the added sugars, palm oil, synthetic colours, preservatives and other tracked additives it contains. Products outside the catalog can be checked by scanning a barcode or photographing the label.

**Live site:** https://labeliq-lucs.onrender.com
(free hosting: the first visit after a quiet spell can take up to a minute while the server wakes up)

![Home page with a packet to flip over](docs/screenshots/home.png)

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Testing](#testing)
- [How it works](#how-it-works)
- [API reference](#api-reference)
- [Data pipeline](#data-pipeline)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Limitations](#limitations)
- [Data and image credits](#data-and-image-credits)

## Screenshots

| Flip the packet | Browse a category |
| --- | --- |
| ![Back of a packet with its flagged ingredients marked](docs/screenshots/home-flipped.png) | ![Chocolates, with each product's additive grade](docs/screenshots/catalog.png) |

| Product details | Compare products |
| --- | --- |
| ![Product pop-up with its grade and marked ingredient list](docs/screenshots/product.png) | ![Three products compared side by side](docs/screenshots/compare.png) |

| Basket grade and swaps | Ingredient pages |
| --- | --- |
| ![A basket with one grade and a swap for each product](docs/screenshots/basket.png) | ![Palm oil: what it is, why it is used and how common it is](docs/screenshots/ingredient.png) |

| Label scanner | Insights |
| --- | --- |
| ![Label scanner grading an ingredient list](docs/screenshots/scanner.png) | ![Most flagged brands and products](docs/screenshots/insights.png) |

<img src="docs/screenshots/mobile.png" alt="Home page on a phone" width="300">

## Features

### Browse and search

- **Interactive home page:** flip a real packet to read its ingredient list with every flagged ingredient marked. Each visit opens on a different heavily flagged product.
- **Search by name, brand or category**, whatever the spelling (`nestle`, `lays`, `parle biscuits`), sorted by most flagged, fewest additives, Nutri-Score or name.
- **Category tiles** for chips, biscuits, namkeen, honey, chocolates and popular brands.
- **Filters:** fits my profile, graded only, additive grade A or B, no palm oil, not ultra-processed.

### Understand a product

- **Additive grade (A–F)** for every product with a readable English ingredient list, alongside its Nutri-Score, NOVA processing level and allergens.
- **Marked ingredient lists:** the list as printed, with each flagged ingredient highlighted where it stands and named in plain words ("627" is a flavour enhancer).
- **Sugar in teaspoons:** how much sugar is in 100 g, a glass or the whole pack, and a warning when a product is high in sugar, saturated fat or salt. The additive grade doesn't count these, so an A-graded product can still carry a warning.
- **Ingredient pages:** each of the 32 tracked ingredients has its own page (`/ingredient/palm-oil`) with what it is, why it's used, its other names, sourced health notes and every product that contains it.
- **Claim vs. Reality:** front-of-pack promises such as "No added sugar" or "Multigrain" checked against the ingredients and nutrition table, and marked Misleading, Half-truth or Verified.
- **Fewer additives:** up to 4 products in the same category with a better additive grade.
- **Compare** up to 3 products side by side.
- **Insights:** the brands and products with the most flagged ingredients.

### Check any packet

- **Barcode scanning** with the camera, from a photo, or by typing the number. Barcodes outside the catalog are looked up live on Open Food Facts.
- **Add a missing ingredient list:** when a scanned product has no ingredient list, or nobody knows the barcode, the camera opens with a crop box to photograph the list. The visitor checks the text, sees the grade right away, and the list is stored for everyone who scans that product next.
- **Label scanner:** photograph or paste an ingredient list. Text recognition runs in the browser, so the photo never leaves the device.

### Personal and shareable

- **My basket:** every barcode scanned is saved to a basket, which gets one grade for the whole shop, a count of the sugary products and a swap with fewer additives where there is one. Products taken out stay in the scan history. Both are stored only in the browser.
- **My food profile:** pick from 14 allergens and 6 other ingredients to avoid, and every product, barcode and label scan is checked against them. The profile is stored only in the browser.
- **Shareable links:** every product has its own address (`/product/<barcode>`) with a link preview.
- **Made for phones first:** the sections sit in a bar at the bottom with Scan in the middle, a product's buttons stay in reach while you read, and everything to press is large enough for a thumb.
- **Installable app** with an offline copy of the interface, a responsive layout, keyboard and screen-reader support, and reduced-motion support.
- **Problem reports** on each product.

## Tech stack

| Part | Built with |
| --- | --- |
| Frontend | React 19 (Create React App), plain CSS, axios, Tesseract.js for in-browser OCR, ZXing for barcodes, a hand-written service worker |
| Backend | Node.js 24, Express 5, helmet (security headers and CSP), express-rate-limit |
| Database | Node's built-in `node:sqlite`, in memory, loaded from a CSV at startup; Postgres (or a local file) for ingredient lists added by visitors |
| Data pipeline | Python 3 with pyarrow; Swift and Apple Vision for product photos |
| Testing and CI | Node's built-in test runner, GitHub Actions |
| Hosting | Render (`render.yaml`) |

## Architecture

```mermaid
flowchart LR
  OFF[Open Food Facts export] -->|off_import.py| CSV[products.csv]
  CSV -->|loaded and graded at startup| DB[(In-memory SQLite)]
  DB --> API[Express API]
  LIVE[Open Food Facts API] -->|barcodes not in the catalog| API
  PG[(Postgres)] <-->|ingredient lists added by visitors| API
  API <-->|JSON| APP[React app]
  APP --- OCR[Barcode reading and OCR in the browser]
```

Design decisions worth knowing:

- **One service:** Express serves both the API and the built React app, so there is a single deployment and no cross-origin setup.
- **No database server for the catalog:** it is small and only changes with a data refresh, so it is loaded from `products.csv` into memory. Changing a grading rule only needs a restart, not a migration. Only what visitors add needs a database, and the site keeps working when that is down.
- **One set of grading rules:** `backend/labelAuditor.js` grades the catalog, live lookups and scanned labels, and generates the "How we grade" page, so they always agree.
- **Private by default:** photos are read on the device (only the text of an added ingredient list is sent), and the food profile, basket and compare list are kept in `localStorage`. There are no accounts.

## Getting started

### Requirements

- Node.js 22.13 or newer (24 recommended)

### Install and run

```bash
git clone https://github.com/nitinbharadwaj819-ux/LabelIQ.git
cd LabelIQ
npm run build   # installs backend and frontend dependencies, then builds the React app
npm start       # http://localhost:5001
```

### Development

Run the API and the React dev server (hot reload) in two terminals:

```bash
npm start                    # API on port 5001
npm start --prefix frontend  # site on http://localhost:3000, /api is proxied to 5001
```

### Environment variables

All are optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5001` | Port the server listens on |
| `TRUST_PROXY` | not set | Number of proxies in front of the server (`1` on Render), so rate limits use the visitor's real IP |
| `DATABASE_URL` | not set | Postgres connection string for the ingredient lists visitors add. Without it they go to `data/added-lists.json` |
| `LABELIQ_OFFLINE` | not set | Set to `1` to turn off live Open Food Facts lookups and keep added lists in memory only (used by the tests) |

## Testing

```bash
npm test
```

The backend suite runs on Node's built-in test runner and never calls Open Food Facts, so it works offline.

| File in `backend/` | Covers |
| --- | --- |
| `labelAuditor.test.js` | Grading rules and ingredient parsing |
| `marks.test.js` | Positions of flagged ingredients in the text, across the whole catalog, and the home page packets |
| `foodProfile.test.js` | Allergen and avoided-ingredient detection |
| `nutrition.test.js` | Sugar, fat and salt levels, teaspoons, drinks and implausible figures |
| `ingredients.test.js` | Ingredient pages, sitemap, basket API and the basket's own logic |
| `addedLists.test.js` | Adding and correcting ingredient lists, storing them, the crop box and tidying a photo's text |
| `search.test.js` | Search, sorting, filters and paging |
| `api.test.js` | API endpoints |

GitHub Actions runs the production build (where lint warnings count as errors) and all tests on every push to `main` and every pull request.

## How it works

### Additive grade

`backend/labelAuditor.js` holds a list of 32 tracked ingredients in 7 groups (hidden sugars, refined oils and fats, preservatives, synthetic colours, flavour enhancers, artificial sweeteners, emulsifiers). Each has a regular expression that matches its common names and INS/E numbers.

| Additive grade | Tracked additives found |
| --- | --- |
| A | 0 |
| B | 1 |
| C | 2 |
| D | 3–4 |
| F | 5 or more |
| Not graded | no readable English ingredient list |

The parser handles how Indian labels are written:

- INS number lists are expanded, e.g. `Flavour enhancers (INS 627, 631)` counts as both 627 and 631.
- Negated claims are ignored, e.g. `No added sugar` or `Free from MSG, colours or preservatives`, while `No MSG. Palm oil` still flags palm oil.
- Quantities in brackets are not read as additive codes, e.g. `Milk (211 kcal per serve)` is not INS 211.
- Common label spellings are matched, e.g. `vegetable fat (palm)`, `palm kernel oil`, `mono & di-glycerides` and `partially hydrogenated oils`, but not `non-hydrogenated` or vitamin `palmitate`.
- Each ingredient counts once, even when it matches more than one pattern.

All added sugars together count as one towards the grade, so a biscuit with sugar, liquid glucose and invert syrup counts 1 for sugar, not 3 (each is still listed). An A means no tracked additives, not "healthy": a product can still be high in sugar, salt or fat, so those levels and the Nutri-Score are shown next to the grade.

Text that doesn't read like an ingredient list is not graded (`backend/ingredientCheck.js`). This catches garbled photo text, licence numbers, marketing copy and nutrition tables that were entered as the ingredient list, which would otherwise get a clean A because no additives were found in them.

`auditIngredientText()` grades the catalog (once, when the server starts) and anything typed or scanned in the label scanner, so the two always agree. The grade counts additives; it is not a safety rating, since every tracked additive is permitted by FSSAI and quantities are not considered.

### Marked ingredient lists

`markFlagged()` in `backend/labelAuditor.js` returns the start and end of each flagged ingredient in the original text, and the frontend highlights those ranges. It uses the same patterns as the grader. In the catalog it locates 1,522 of the 1,539 flagged ingredients; the other 17 come only from Open Food Facts' own additive codes, and are listed below the text with a note.

### Sugar, fat and salt

`backend/nutrition.js` turns the per-100 g figures into teaspoons (4 g each) and high, medium or low levels. India's own front-of-pack warning label is still being drafted, so the limits are the [UK's traffic light ones](https://www.gov.scot/publications/supporting-healthy-choices-framework-voluntary-action/pages/13/):

| High means more than | Sugar | Saturated fat | Salt |
| --- | --- | --- | --- |
| Food, per 100 g | 22.5 g | 5 g | 1.5 g |
| Drinks, per 100 ml | 11.25 g | 2.5 g | 0.75 g |
| Drinks, per 250 ml glass | 13.5 g | 3 g | 0.9 g |

Whether something is a drink is worked out from its category, name and pack size, so squash, malt powder and cooking oil are judged as food. The figures are typed in by volunteers, so impossible ones are left out: more than 100 g in 100 g, more energy in the sugar than in the product, a salty mango drink, or 0 g of sugar in something that lists sugar. A missing figure is never shown as low. 969 of the 1,578 products have at least one level, and 100 of the 284 A-graded products are high in something.

### Basket grade

The basket's grade is the average number of tracked additives per product, rounded, on the same A to F scale. Products without an ingredient list aren't counted. A swap is the best-graded product in the same category that isn't already in the basket, fits the food profile and isn't high in anything the original isn't.

### Ingredient lists added by visitors

1. The photo is cropped and read in the browser. `frontend/src/labelText.js` cuts off the heading and anything after the list, and corrects words where i, l and 1 were mixed up ("Paimolein", "lodised").
2. The visitor compares the text with the packet, types a name if the barcode is new, and saves. The server refuses text that doesn't read like an ingredient list, barcodes with a wrong check digit, and products that already have a list.
3. The list is stored by `backend/addedLists.js`, then graded with the same rules as every other product.

Nobody has checked these lists, so the product page says a visitor added it. They are left out of the food profile filter, suggested swaps, Insights and the sitemap. Only the device that added a list can correct it. To remove a bad one, delete its row and restart the server:

```sql
DELETE FROM added_lists WHERE product_id = '8901234567890';
```

When a data refresh brings the product's own list from Open Food Facts, that one is used instead.

### Claim vs. Reality

`backend/claimCheck.js` is a table of 18 claim rules. Claims are read only from the product name, its Open Food Facts labels (such as `no-added-sugar`) and front-of-pack text from the scanner; the evidence is read only from the ingredient list (split into top-level items with their position and percentage, with "no added X" statements removed) and per-100 g nutrition. For example:

- "No added sugar" with maltodextrin, jaggery or invert syrup in the list is **Misleading**; sweetened with sucralose or maltitol instead, it is a **Half-truth**.
- "Oats" or "Multigrain" with refined flour listed before the grain is a **Half-truth**; with no whole grain at all, **Misleading**.
- "High protein" uses FSSAI's thresholds (20% of calories from protein; 10% for "source of protein"), and more sugar than protein is **Misleading**.
- Fruit concentrate percentages are measured before water is added back, so they are judged only by whether sugar outweighs them.

If the evidence doesn't settle a claim, no card is shown. Of the 1,578 catalog products, 118 get at least one card.

### My food profile

`backend/foodProfile.js` reads 14 allergens from the ingredient list and adds any that Open Food Facts lists. The 6 other options (added sugar, palm oil, artificial sweeteners, synthetic colours, preservatives, flavour enhancers) use the grading rules, plus jaggery, honey and syrups for sugar. A missed allergen is worse than a false alarm, so unclear wording is flagged:

- **Contains:** named in the ingredient list or a "Contains" statement, e.g. `ghee` for milk, `maida` for gluten, `INS 223` for sulphites. `Coconut milk`, `cocoa butter` and `gluten-free` don't count.
- **May contain:** "may contain" and "made in a facility that also processes" statements, artificial flavours (`cashew flavouring`), and ingredients usually made from an allergen when the label doesn't say, such as lecithin (soya).
- **Can't check:** no readable ingredient list. These products are never shown as fitting a profile.

It can still miss an allergen, so the site always tells people to read the packet.

## API reference

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/search?q=chips` | 20 products matching the name, brand or category. Optional: `sort` (`flagged` by default, `fewest`, `nutri`, `name`), `offset=20` for the next page, and the filters `graded=1`, `cleanish=1` (grade A–B), `noPalm=1`, `notUltra=1` and `avoid=milk,palm-oil` (only products that fit a food profile). `ingredient=palm-oil` lists the products that contain a tracked ingredient, with or without `q`. Each product's `high` lists what it is high in. The `X-Total-Count` header holds the number of matches |
| GET | `/api/products/:id` | One product with its flagged ingredients, Claim vs. Reality cards (`claims`), sugar, fat and salt levels (`nutrition`), Nutri-Score, NOVA group, allergens, where the flagged ingredients are in the text (`marks`), and what a food profile can match (`contains`, `may_contain`). Barcodes not in the catalog are looked up live on Open Food Facts (`source: "openfoodfacts"`). `list_added` is `"1"` when a visitor added the ingredient list |
| POST | `/api/products/:id/ingredients` | Stores an ingredient list for a product without one: `{ "ingredientsText", "productName", "editKey" }`. `productName` is needed only for unknown barcodes; `editKey` is 32 random hex digits that allow the same device to correct the list later. Returns the graded product, `409` if it already has a list and `422` if the text isn't an ingredient list |
| GET | `/api/products/:id/alternatives` | Up to 4 products in the same category with a lower additive score. With `avoid=`, only ones that fit the profile |
| POST | `/api/basket` | For `{ "ids": ["8901063139190"], "avoid": "palm-oil" }` (up to 40 barcodes, `avoid` optional): each product's score, flagged ingredients and levels, with a `swap` or `null` |
| GET | `/api/analytics/brands` | Brands ranked by average flagged additives per product (3+ graded products) |
| GET | `/api/analytics/top-flagged` | The 10 products with the most flagged additives |
| GET | `/api/rules` | Every tracked ingredient with its group, explanation, page address (`slug`) and product count |
| GET | `/api/ingredients/:slug` | One tracked ingredient: what it is, why it's used, other names, health note with its source, and how common it is. Also found by number, e.g. `ins-627` |
| POST | `/api/audit-label` | Grades `{ "ingredientsText": "...", "frontText": "..." }`; `frontText` (optional) is fact-checked into `claims`. Also returns `marks`, `contains` and `may_contain` |
| POST | `/api/report` | Logs a problem report: `{ "productId", "reason", "note" }` |
| GET | `/api/health` | Health check |

All API routes are rate limited (120 requests a minute per IP; 20 live barcode lookups a minute; 20 added ingredient lists and 10 reports an hour). Live lookups are cached for a day.

Page addresses: `/`, `/insights`, `/scan`, `/basket`, `/how-we-grade`, `/compare`, `/profile`, `/ingredient/<name>` and `/product/<barcode>`. The server fills in the title, description and link-preview tags of product and ingredient pages, so shared links and search results show what they are about. `/sitemap.xml` lists every ingredient and graded product for search engines, and `/robots.txt` points to it.

## Data pipeline

### Catalog

Product data comes from [Open Food Facts](https://world.openfoodfacts.org), a free, volunteer-built food database, © Open Food Facts contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

`data-pipeline/off_import.py` streams the Open Food Facts Parquet export (about 4 GB, not in Git), keeps products sold in India, cleans names, brands, categories and ingredient text, keeps front-of-pack labels and per-100 g sugar, protein, saturated fat, salt and energy, and writes `data-pipeline/products.csv` (1,578 products, about 485 KB). That CSV is the only data file the app needs.

Coverage: 809 products have a readable English ingredient list and are graded, 1,360 have a photo, 578 have a Nutri-Score, 775 have a NOVA group and 966 have a sugar figure.

### Refresh the data

1. Download `food.parquet` from the [Open Food Facts product database on Hugging Face](https://huggingface.co/datasets/openfoodfacts/product-database) into `data-pipeline/`.
2. Rebuild the catalog:

   ```bash
   cd data-pipeline
   python3 -m venv venv && venv/bin/pip install -r requirements.txt
   venv/bin/python off_import.py
   cd ..
   ```

3. Update the home page packets, then check everything:

   ```bash
   node data-pipeline/hero-examples.js
   npm test
   ```

4. Commit `products.csv` and `frontend/src/heroExamples.json`. The server re-grades everything the next time it starts.

### Product photos

Open Food Facts photos are taken by shoppers, so they often show hands, kitchen counters and shelves. `data-pipeline/packshots.py` downloads each full-size front photo, cuts the packet out with Apple Vision's subject lifting (`packshot.swift`, macOS 14+), and centres it on a white 600 x 600 square saved as AVIF (about 18 KB each) in `data-pipeline/photos/`. The server serves them at `/photos/<barcode>.avif`. Products without a clean photo, live barcode lookups, and browsers that can't show AVIF use the Open Food Facts photo instead. `photos/report.csv` records what the cut-out found. Every result was checked by eye: 1,314 of the 1,360 photos have a clean version. `photo-rejects.txt` lists the 35 where the cut-out came out worse than the original (usually because a picture printed on the pack, such as a mascot or a food shot, was cut out instead of the pack). Those keep their original photo, and the script skips them on later runs.

The home page uses a few of these with the white background made transparent, in `frontend/public/cutouts/`.

## Project structure

```
backend/
  server.js              Express app: API, security headers, link previews, serves the React build
  db.js                  Loads products.csv into in-memory SQLite and grades each product
  labelAuditor.js        Grading rules, ingredient-list parser and marked positions
  ingredientCheck.js     Decides whether text reads like an ingredient list
  nutrition.js           Sugar in teaspoons, and high / medium / low levels
  ingredientFacts.js     What the ingredient pages say, with sources
  claimCheck.js          Front-of-pack claims checked against the ingredients
  foodProfile.js         Allergens and avoided ingredients in a product
  liveLookup.js          Live Open Food Facts lookup for barcodes not in the catalog
  addedLists.js          Stores ingredient lists added by visitors (Postgres or a file)
  *.test.js              Tests
frontend/
  public/cutouts/        Packets with transparent backgrounds, for the home page
  public/sw.js           Service worker (offline copy of the app)
  src/App.js             Routes, search and page layout
  src/App.css            All styles, with design notes at the top
  src/Hero.js            Home page packets to flip over (data in heroExamples.json)
  src/ProductShelf.js    Product cards
  src/Icons.js           The icon set
  src/EmptyState.js      What an empty basket or comparison shows
  src/ProductModal.js    Product pop-up and report form
  src/MarkedText.js      Ingredient list with the flagged ingredients marked
  src/FlaggedList.js     Flagged ingredients, grouped and explained
  src/Nutrition.js       Teaspoons of sugar, and high / medium / low levels
  src/IngredientPage.js  Page for one tracked ingredient
  src/BasketPage.js      Basket grade, swaps and scan history (storage in basket.js)
  src/ClaimCards.js      Claim vs. Reality cards
  src/BarcodeScanner.js  Camera, photo and typed barcode lookup
  src/LabelScanner.js    Label photo reading and pasted text
  src/AddList.js         Photograph, check and save a missing ingredient list
  src/PhotoCropper.js    Camera with a crop box (its maths in crop.js)
  src/readPhoto.js       Text recognition (tidied up by labelText.js)
  src/FoodProfile.js     My food profile page (options in profile.js, results in ProfileMatch.js)
  src/Compare.js         Side-by-side comparison
  src/Insights.js        Most flagged brands and products
  src/HowWeGrade.js      Grading rules page
data-pipeline/
  off_import.py          Builds products.csv from the Open Food Facts export
  hero-examples.js       Refreshes the home page packets from products.csv
  packshots.py           Makes the clean product photos (with packshot.swift)
  photo-rejects.txt      Cut-outs rejected in review (keep the original photo)
  photos/                Clean product photos, served at /photos/
  products.csv           The catalog
docs/screenshots/        Images used in this README
render.yaml              Render deployment
```

## Deployment

The repo includes a Render Blueprint (`render.yaml`): one free Node web service that runs `npm run build` and `npm start`, with `/api/health` as the health check. Pushing to `main` redeploys it.

Render's free plan wipes the disk whenever the service restarts or wakes up, so ingredient lists added by visitors need a Postgres database:

1. Create a free project on [Neon](https://neon.com/pricing), whose free plan doesn't expire. (Render's own free Postgres is [deleted after 30 days](https://render.com/docs/free).)
2. Copy its connection string.
3. In the Render dashboard, open the service → Environment, add `DATABASE_URL` with that string, and save. The table is created on the first start.

Each added list is also written to the log as an `[ADDED LIST]` line. Problem reports sent from the site are written to the server log as single `[REPORT]` lines (Render dashboard → Logs, search `[REPORT]`). No IP address or personal data is stored.

## Limitations

- Products need an English ingredient list, from Open Food Facts or a visitor's photo, to be graded. Open Food Facts entries can be incomplete or out of date.
- Sugar, fat and salt levels need the nutrition table on Open Food Facts, and sugar figures include what is naturally in milk and fruit.
- The basket and scan history hold products found by barcode; a scanned label isn't added, because its text has no product name. They stay in one browser and aren't synced between devices.
- Claims are only found when they appear in the product name, its Open Food Facts labels or scanned front-of-pack text, so many products have no claim card.
- Ingredient lists added by visitors aren't reviewed, so they can contain mistakes.
- OCR accuracy depends on the photo. Crop closely around the ingredient list and use good light.
- LabelIQ is for general information only and is not medical or dietary advice.

## Data and image credits

- **Product data:** © [Open Food Facts](https://world.openfoodfacts.org) contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- **Product photos:** © Open Food Facts contributors, under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The edited versions are shared under the same licence.
- **Typeface:** [Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License.

Brand names and packaging belong to their owners. LabelIQ is not affiliated with any of them.
