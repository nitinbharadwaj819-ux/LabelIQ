// Read-only product data from Open Food Facts (data-pipeline/products.csv), loaded into
// in-memory SQLite at startup. Each product is graded from its ingredient list with the
// same rules as the label scanner, so the catalog and the scanner always agree.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { auditIngredientText } = require('./labelAuditor');
const { looksLikeIngredients } = require('./ingredientCheck');
const { profileFacts, allergenNames } = require('./foodProfile');
const { nutritionLevels } = require('./nutrition');

const DATA_DIR = path.join(__dirname, '..', 'data-pipeline');

// CSV parser that handles quoted fields containing commas, quotes and newlines
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"' && text[i + 1] === '"') {
                field += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (ch !== '\r') {
            field += ch;
        }
    }
    if (field || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

// Rows as objects keyed by the header line
function readCsv(file) {
    const [header, ...rows] = parseCsv(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
    return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ''])));
}

// The ingredient list, plus the additive codes Open Food Facts parsed from it ("e211" -> "INS 211")
function gradingText(product) {
    const codes = product.additives.split(',').filter(Boolean).map((code) => `INS ${code.replace(/^e/, '')}`);
    return codes.length ? `${product.ingredients_text}\nAdditives: ${codes.join(', ')}` : product.ingredients_text;
}

// Open Food Facts allergen tags -> display names. Only the 14 major allergens are kept;
// free-text tags like "banana" or "creme" are dropped.
const ALLERGEN_NAMES = {
    milk: 'Milk', gluten: 'Gluten', soybeans: 'Soy', nuts: 'Tree nuts', peanuts: 'Peanuts',
    'sesame-seeds': 'Sesame', mustard: 'Mustard', 'sulphur-dioxide-and-sulphites': 'Sulphites',
    eggs: 'Eggs', celery: 'Celery', fish: 'Fish', crustaceans: 'Crustaceans', molluscs: 'Molluscs', lupin: 'Lupin'
};

function cleanAllergens(raw) {
    const names = String(raw || '').split(',').map((t) => ALLERGEN_NAMES[t.trim()]).filter(Boolean);
    return [...new Set(names)].join(', ');
}

// Text as the search compares it: lower case, no accents or apostrophes, other punctuation as
// spaces, so "nestle" finds "Nestlé" and "lays" finds "Lay's". "%" is kept ("100% juice").
function searchable(text) {
    return String(text || '').normalize('NFKD').replace(/[\u0300-\u036f'’‘`]/g, '').toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}%]+/gu, ' ').trim();
}

const COLUMNS = ['product_id', 'product_name', 'brand', 'category', 'quantity', 'ingredients_text',
    'additives', 'image_url', 'nutriscore_grade', 'nova_group', 'allergens', 'traces', 'labels',
    'sugars_100g', 'proteins_100g', 'saturated_fat_100g', 'energy_kcal_100g', 'salt_100g', 'ingredients_unreadable', 'photo_url'];

// Clean product photos (background removed) made by data-pipeline/packshots.py, served at /photos/.
// Products without one use their Open Food Facts photo.
const PHOTOS_DIR = path.join(DATA_DIR, 'photos');
const cleanPhotos = new Set(fs.existsSync(PHOTOS_DIR) ? fs.readdirSync(PHOTOS_DIR).filter((f) => f.endsWith('.avif')) : []);

const database = new DatabaseSync(':memory:');
database.exec(`
    CREATE TABLE products (${COLUMNS.map((c) => (c === 'product_id' ? `${c} TEXT PRIMARY KEY` : `${c} TEXT`)).join(', ')});
    CREATE TABLE product_ingredients (product_id TEXT, risk_category TEXT, exact_ingredient TEXT, note TEXT);
    CREATE TABLE product_search (product_id TEXT PRIMARY KEY, words TEXT);
    CREATE INDEX idx_pi_product ON product_ingredients (product_id);
    BEGIN;
`);
const addProduct = database.prepare(`INSERT INTO products VALUES (${COLUMNS.map(() => '?').join(', ')})`);
const addSearch = database.prepare('INSERT INTO product_search VALUES (?, ?)');
const addFlag = database.prepare('INSERT INTO product_ingredients VALUES (?, ?, ?, ?)');

const products = readCsv('products.csv');
const facts = new Map(); // barcode -> what a food profile can match (foodProfile.js)
const nutrition = new Map(); // barcode -> sugar, fat and salt levels (nutrition.js)
let flagCount = 0;
for (const product of products) {
    product.allergens = cleanAllergens(product.allergens);
    // Garbled OCR, licence numbers or a nutrition table entered as the ingredient list:
    // treat it as missing so the product is "Not graded" rather than a false grade A.
    product.ingredients_unreadable = product.ingredients_text && !looksLikeIngredients(product.ingredients_text) ? '1' : '';
    if (product.ingredients_unreadable) product.ingredients_text = '';
    product.photo_url = cleanPhotos.has(`${product.product_id}.avif`) ? `/photos/${product.product_id}.avif` : '';

    const flags = product.ingredients_text ? auditIngredientText(gradingText(product)).flagged_additives : [];
    const found = profileFacts(product.ingredients_text && gradingText(product), flags, product);
    facts.set(product.product_id, found);
    product.allergens = allergenNames(found.contains);
    product.traces = allergenNames(found.may_contain);

    nutrition.set(product.product_id, nutritionLevels({ ...product, hidden_ingredients: flags }));

    addProduct.run(...COLUMNS.map((c) => product[c]));
    // Spaces at both ends let the search ask for a whole word
    addSearch.run(product.product_id, ` ${searchable(`${product.product_name} ${product.brand} ${product.category}`)} `);
    for (const flag of flags) { // none without an ingredient list: shown as "not graded"
        addFlag.run(product.product_id, flag.risk_category, flag.exact_ingredient, flag.note);
        flagCount++;
    }
}
database.exec('COMMIT');
const unreadable = products.filter((p) => p.ingredients_unreadable).length;
console.log(`Loaded ${products.length} products and graded them (${flagCount} additives flagged, ${unreadable} unreadable ingredient lists skipped).`);

const factsOf = (productId) => facts.get(productId) || { contains: {}, may_contain: {} };

const nutritionOf = (productId) => nutrition.get(productId) || null;

function query(sql, params = []) {
    return database.prepare(sql).all(...params);
}

module.exports = { query, factsOf, nutritionOf, searchable, gradingText, cleanAllergens, PHOTOS_DIR };
