# LabelIQ

[![CI](https://github.com/nitinbharadwaj819-ux/LabelIQ/actions/workflows/ci.yml/badge.svg)](https://github.com/nitinbharadwaj819-ux/LabelIQ/actions/workflows/ci.yml)

**Find what's really in Indian packaged food.** LabelIQ grades 1,500+ packaged foods sold in India by the added sugars, palm oil, synthetic colours, preservatives and flavour enhancers in their ingredient lists. Scan a packet's barcode to open its grade, or photograph the ingredient label to grade any packet on the spot.

**Live site:** https://labeliq-lucs.onrender.com
(free hosting: the first visit after a quiet spell can take up to a minute while the server wakes up)

![Catalog](docs/screenshots/catalog.png)

| Product details and alternatives with fewer additives | Compare products |
| --- | --- |
| ![Product pop-up with flagged additives and alternatives with fewer additives](docs/screenshots/product.png) | ![Two products compared side by side](docs/screenshots/compare.png) |

| Label scanner | Brand insights |
| --- | --- |
| ![Label scanner grading a pasted ingredient list](docs/screenshots/scanner.png) | ![Brand and product rankings](docs/screenshots/insights.png) |

<img src="docs/screenshots/mobile.png" alt="Catalog with filters on a phone" width="300">

## Features

- **Search by name, brand or category**, whatever the spelling (`nestle`, `lays`, `parle biscuits`), sorted by most flagged, fewest additives, Nutri-Score or name.
- **Quick shelves:** chips, biscuits, namkeen, honey, chocolates and popular brands, with clean product photos (background removed, on white).
- **Additive grade (A–F)** for every product with a readable English ingredient list, with an explanation of each flagged ingredient and the Nutri-Score shown beside it.
- **Claim vs. Reality:** front-of-pack promises ("No added sugar", "Multigrain", "Made with real fruit", "High protein", "Zero cholesterol", "No preservatives") checked against the ingredient list and nutrition table, each marked Misleading, Half-truth or Verified with the contradicting ingredients and their position.
- **My food profile:** pick the allergens and ingredients you avoid (milk, gluten, nuts, palm oil, added sugar...), and every product, barcode and label scan shows whether it contains them, with the wording it found. Search and alternatives can be limited to products that fit. The profile is saved only in the browser.
- **Nutri-Score, NOVA processing level and allergens** in each product pop-up.
- **Filters:** fits my profile, graded only, additive grade A–B, no palm oil, not ultra-processed.
- **Barcode scanning:** scan with the phone camera, upload a photo of the barcode, or type the number. Barcodes that are not in the catalog are looked up live on Open Food Facts and graded on the spot.
- **Fewer additives:** each product suggests up to 4 products in the same category with a better additive grade.
- **Compare** up to 3 products side by side; the one with the fewest additives is highlighted.
- **Shareable links:** every product has its own address (`/product/<barcode>`) with a link preview showing its name, grade and photo, plus a Share button.
- **Label scanner:** upload a photo of an ingredient list (read in the browser with Tesseract OCR, so the photo never leaves the device) or paste the text. Optionally type or photograph the front of the pack to fact-check its claims.
- **Market insights:** brands with the most flagged additives per product, and the most flagged products.
- **"How we grade" page** listing every rule, generated from the same rule list the grader uses.
- **Installable app** with an offline copy of the interface, keyboard and screen-reader support, and a "Report a problem" form on each product.

## How grading works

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

All added sugars together count as one towards the grade, so a biscuit with sugar, liquid glucose and invert syrup counts 1 for sugar, not 3 (each is still listed). An A means no tracked additives, not "healthy": a product can still be high in sugar, salt or fat, so the Nutri-Score is shown next to the grade.

Text that doesn't read like an ingredient list is not graded (`backend/ingredientCheck.js`). This catches garbled photo text, licence numbers, marketing copy and nutrition tables that were entered as the ingredient list, which would otherwise get a clean A because no additives were found in them.

### Claim vs. Reality

`backend/claimCheck.js` is a table of 18 claim rules. Claims are read only from the product name, its Open Food Facts labels (such as `no-added-sugar`) and front-of-pack text from the scanner; the evidence is read only from the ingredient list (split into top-level items with their position and percentage, with "no added X" statements removed) and per-100 g nutrition. For example:

- "No added sugar" with maltodextrin, jaggery or invert syrup in the list is **Misleading**; sweetened with sucralose or maltitol instead, it is a **Half-truth**.
- "Oats" or "Multigrain" with refined flour listed before the grain is a **Half-truth**; with no whole grain at all, **Misleading**.
- "High protein" uses FSSAI's thresholds (20% of calories from protein; 10% for "source of protein"), and more sugar than protein is **Misleading**.
- Fruit concentrate percentages are measured before water is added back, so they are judged only by whether sugar outweighs them.

If the evidence doesn't settle a claim, no card is shown. Of the 1,578 catalog products, 118 get at least one card.

The same function grades the catalog (once, when the server starts) and anything typed or scanned in the label scanner, so the two always agree. The grade counts additives; it is not a safety rating, since every tracked additive is permitted by FSSAI and quantities are not considered.

### My food profile

`backend/foodProfile.js` reads 14 allergens from the ingredient list and adds any that Open Food Facts lists. The 6 other options (added sugar, palm oil, artificial sweeteners, synthetic colours, preservatives, flavour enhancers) use the grading rules, plus jaggery, honey and syrups for sugar. A missed allergen is worse than a false alarm, so unclear wording is flagged:

- **Contains:** named in the ingredient list or a "Contains" statement, e.g. `ghee` for milk, `maida` for gluten, `INS 223` for sulphites. `Coconut milk`, `cocoa butter` and `gluten-free` don't count.
- **May contain:** "may contain" and "made in a facility that also processes" statements, artificial flavours (`cashew flavouring`), and ingredients usually made from an allergen when the label doesn't say, such as lecithin (soya).
- **Can't check:** no readable ingredient list. These products are never shown as fitting a profile.

It can still miss an allergen, so the site always tells people to read the packet.

## Data

Product data comes from [Open Food Facts](https://world.openfoodfacts.org), a free, volunteer-built food database, © Open Food Facts contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

`data-pipeline/off_import.py` streams the Open Food Facts Parquet export (about 4 GB, not in Git), keeps products sold in India, cleans names, brands, categories and ingredient text, keeps front-of-pack labels and per-100 g sugar, protein, saturated fat and energy, and writes `data-pipeline/products.csv` (1,578 products, about 480 KB). That CSV is the only data file the app needs.

### Product photos

Open Food Facts photos are taken by shoppers, so they often show hands, kitchen counters and shelves. `data-pipeline/packshots.py` downloads each full-size front photo, cuts the packet out with Apple Vision's subject lifting (`packshot.swift`, macOS 14+), and centres it on a white 600 x 600 square saved as AVIF (about 18 KB each) in `data-pipeline/photos/`. The server serves them at `/photos/<barcode>.avif`. Products without a clean photo, live barcode lookups, and browsers that can't show AVIF use the Open Food Facts photo instead. `photos/report.csv` records what the cut-out found. Every result was checked by eye: 1,314 of the 1,360 photos have a clean version. `photo-rejects.txt` lists the 35 where the cut-out came out worse than the original (usually because a picture printed on the pack, such as a mascot or a food shot, was cut out instead of the pack). Those keep their original photo, and the script skips them on later runs.

Photos: © Open Food Facts contributors, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The edited versions are shared under the same licence.

Coverage: 809 products have a readable English ingredient list and are graded, 1,360 have a photo, 578 have a Nutri-Score and 775 have a NOVA group.

## Tech stack

| Part | Built with |
| --- | --- |
| Frontend | React 19 (Create React App), axios, Tesseract.js for in-browser OCR, ZXing for barcodes, a hand-written service worker |
| Backend | Node.js 24, Express 5, helmet (security headers and CSP), express-rate-limit |
| Database | Node's built-in `node:sqlite`, in memory, loaded from the CSV at startup (no database server) |
| Data pipeline | Python 3 with pyarrow |
| Hosting and CI | Render (`render.yaml`), GitHub Actions |

Express serves both the API and the built React app, so the whole site deploys as one service.

## Run it locally

Needs Node.js 22.13 or newer (24 recommended).

```bash
npm run build   # install backend and frontend dependencies, then build the React app
npm start       # http://localhost:5001
```

For frontend development with hot reload, run the API and the React dev server in two terminals:

```bash
npm start                  # API on port 5001
npm start --prefix frontend  # site on http://localhost:3000, /api is proxied to 5001
```

## Tests

```bash
npm test
```

Runs the grading rule tests (`backend/labelAuditor.test.js`) and the API and search tests (`backend/api.test.js`, `backend/search.test.js`, `backend/foodProfile.test.js`) with Node's built-in test runner. The tests never call Open Food Facts, so they run offline. GitHub Actions runs the build and all tests on every push to `main` and on every pull request.

## Refresh the product data

1. Download `food.parquet` from the [Open Food Facts product database on Hugging Face](https://huggingface.co/datasets/openfoodfacts/product-database) into `data-pipeline/`.
2. Run:

   ```bash
   cd data-pipeline
   python3 -m venv venv && venv/bin/pip install -r requirements.txt
   venv/bin/python off_import.py
   ```

3. Commit the new `products.csv`. The server re-grades everything the next time it starts.

## Deploy

The repo includes a Render Blueprint (`render.yaml`): one free Node web service that runs `npm run build` and `npm start`, with `/api/health` as the health check. Pushing to `main` redeploys it.

Problem reports sent from the site are written to the server log as single `[REPORT]` lines (Render dashboard → Logs, search `[REPORT]`). No IP address or personal data is stored.

## API

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/search?q=chips` | 20 products matching the name, brand or category. Optional: `sort` (`flagged` by default, `fewest`, `nutri`, `name`), `offset=20` for the next page, and the filters `graded=1`, `cleanish=1` (grade A–B), `noPalm=1`, `notUltra=1` and `avoid=milk,palm-oil` (only products that fit a food profile). The `X-Total-Count` header holds the number of matches |
| GET | `/api/products/:id` | One product with its flagged ingredients, Claim vs. Reality cards (`claims`), Nutri-Score, NOVA group, allergens, and what a food profile can match (`contains`, `may_contain`). Barcodes not in the catalog are looked up live on Open Food Facts (`source: "openfoodfacts"`) |
| GET | `/api/products/:id/alternatives` | Up to 4 products in the same category with a lower additive score. With `avoid=`, only ones that fit the profile |
| GET | `/api/analytics/brands` | Brands ranked by average flagged additives per product (3+ graded products) |
| GET | `/api/analytics/top-flagged` | The 10 products with the most flagged additives |
| GET | `/api/rules` | Every tracked ingredient with its group and explanation |
| POST | `/api/audit-label` | Grades `{ "ingredientsText": "...", "frontText": "..." }`; `frontText` (optional) is fact-checked into `claims`. Also returns `contains` and `may_contain` |
| POST | `/api/report` | Logs a problem report: `{ "productId", "reason", "note" }` |
| GET | `/api/health` | Health check |

All API routes are rate limited (120 requests a minute per IP; 20 live barcode lookups a minute; 10 reports an hour). Live lookups are cached for a day.

Page addresses: `/`, `/insights`, `/scan`, `/how-we-grade`, `/compare`, `/profile` and `/product/<barcode>`. The server fills in each product page's title and link-preview tags, so shared links show the product.

## Project structure

```
backend/
  server.js            Express app: API, security headers, link previews, serves the React build
  db.js                Loads products.csv into in-memory SQLite and grades each product
  liveLookup.js        Live Open Food Facts lookup for barcodes not in the catalog
  labelAuditor.js      Grading rules and ingredient-list parser
  ingredientCheck.js   Decides whether text reads like an ingredient list
  claimCheck.js        Claim vs. Reality: front-of-pack claims checked against the ingredients
  foodProfile.js       My food profile: allergens and avoided ingredients in a product
  *.test.js            Rule and API tests
frontend/
  public/sw.js         Service worker (offline copy of the app)
  src/App.js           Catalog, filters, insights, page layout
  src/ProductModal.js  Product pop-up and report form
  src/ClaimCards.js    Claim vs. Reality cards
  src/LabelScanner.js  Photo OCR and paste-to-grade
  src/BarcodeScanner.js  Camera / photo / typed barcode lookup
  src/Compare.js       Side-by-side comparison
  src/FoodProfile.js   "My food profile" page (options in profile.js, results in ProfileMatch.js)
  src/HowWeGrade.js    "How we grade" page
data-pipeline/
  off_import.py        Builds products.csv from the Open Food Facts export
  packshots.py         Makes the clean product photos (with packshot.swift)
  photo-rejects.txt    Cut-outs rejected in review (keep the original photo)
  photos/              Clean product photos, served at /photos/
  products.csv         The product data the app uses
docs/screenshots/      Images used in this README
render.yaml            Render deployment
```

## Limitations

- Only products with an English ingredient list on Open Food Facts can be graded. Open Food Facts entries can be incomplete or out of date.
- Claims are only found when they appear in the product name, its Open Food Facts labels or scanned front-of-pack text, so many products have no claim card.
- OCR accuracy depends on the photo. Crop closely around the ingredient list and use good light.
- LabelIQ is for general information only and is not medical or dietary advice.
