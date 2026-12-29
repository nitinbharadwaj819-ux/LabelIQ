const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const db = require('./db'); 
const { auditIngredientText, markFlagged, getSafetyGrade, additiveScore, PALM_OIL, SUGAR_GROUP } = require('./labelAuditor');
const { looksLikeIngredients } = require('./ingredientCheck');
const { checkClaims } = require('./claimCheck');
const { profileFacts, fitsProfile, PROFILE_KEYS } = require('./foodProfile');
const { INGREDIENTS, findIngredient, withSlugs } = require('./ingredientFacts');

// The grade's score in SQL, matching additiveScore(): distinct flagged ingredients,
// with all added sugars counted once.
const SCORE_SQL = `COUNT(DISTINCT CASE WHEN pi.risk_category = '${SUGAR_GROUP}' THEN '${SUGAR_GROUP}' ELSE pi.exact_ingredient END)`;
const { openStore, hashKey } = require('./addedLists');
const { lookupBarcode, cachedLookup, isBarcode } = require('./liveLookup');

const app = express();

// Behind a hosting proxy, use the visitor's real IP for rate limiting
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            // The label scanner (tesseract.js) loads its engine from jsdelivr into a blob worker
            scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'blob:', 'https://cdn.jsdelivr.net'],
            workerSrc: ["'self'", 'blob:'],
            connectSrc: ["'self'", 'data:', 'blob:', 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https://images.openfoodfacts.org'],
            upgradeInsecureRequests: null // breaks http://localhost in Safari; the host forces HTTPS
        }
    }
}));
app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    skip: (req) => req.path === '/health', // the host polls this
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a minute and try again.' }
}));
app.use(express.json({ limit: '50kb' }));

// Basic health check route
app.get('/api/health', (req, res) => {
    res.json({ status: 'success', message: 'LabelIQ API is running.' });
});

// ==========================================
// 1. SEARCH ENDPOINT (Find products by name, brand or category + live risk count)
// ==========================================
const SEARCH_PAGE_SIZE = 20;

// ?avoid=milk,palm-oil -> ['milk', 'palm-oil']: what the visitor's food profile avoids.
// null for a name we don't know: skipping it could show someone a product they can't eat.
function avoidList(value) {
    if (value === undefined || value === '') return [];
    const keys = typeof value === 'string' ? [...new Set(value.split(','))] : [null];
    return keys.every((key) => PROFILE_KEYS.has(key)) ? keys : null;
}
const UNKNOWN_AVOID = { error: 'Unknown food profile option.' };

// Every order ends with the name and barcode, so "Load more" never repeats or skips a product.
// A product we could not grade is unknown, not clean, so it goes last in "fewest".
const NUTRI_ORDER = "CASE WHEN p.nutriscore_grade = '' THEN 'z' ELSE p.nutriscore_grade END ASC";
const NAME_ORDER = 'p.product_name COLLATE NOCASE ASC, p.product_id ASC';
const SEARCH_SORTS = {
    flagged: `risk_count DESC, flag_count DESC, has_ingredients DESC, ${NAME_ORDER}`,
    fewest: `has_ingredients DESC, risk_count ASC, flag_count ASC, ${NUTRI_ORDER}, ${NAME_ORDER}`,
    nutri: `${NUTRI_ORDER}, has_ingredients DESC, risk_count ASC, ${NAME_ORDER}`,
    name: NAME_ORDER
};

// Words that should also find products listed under another name. "chips" is spelled out
// because its singular would match "choco chip" biscuits.
const SEARCH_SYNONYMS = {
    chips: ['chips', 'crisps'],
    crisps: ['chips', 'crisps'],
    namkeen: ['namkeen', 'bhujia'],
    namkeens: ['namkeen', 'bhujia']
};

// One search word -> LIKE patterns, any of which may match
function wordPatterns(word) {
    const escaped = (text) => text.replace(/[\\%_]/g, '\\$&');
    if (Object.hasOwn(SEARCH_SYNONYMS, word)) return SEARCH_SYNONYMS[word].map((w) => `%${escaped(w)}%`);
    // Very short words must match whole: the "5" in "5 star" is not the one in "50-50"
    if (/^[\p{L}\p{N}]{1,2}$/u.test(word)) return [`% ${word} %`];
    // "biscuits" also finds "biscuit"
    const singular = /^.{3,}[^s]s$/.test(word) ? word.slice(0, -1) : word;
    return [`%${escaped(singular)}%`];
}

// What a product card needs besides the SQL columns: food profile facts, and what it is high in
const withFacts = (row) => ({ ...row, ...db.factsOf(row.product_id), high: db.nutritionOf(row.product_id)?.high || [] });

app.get('/api/search', (req, res) => {
    try {
        const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
        // ?ingredient=palm-oil: products that contain it, with or without a search term
        const ingredient = req.query.ingredient === undefined ? null : findIngredient(req.query.ingredient);
        if (req.query.ingredient !== undefined && !ingredient) {
            return res.status(400).json({ error: 'Unknown ingredient.' });
        }

        if (!searchQuery && !ingredient) {
            return res.status(400).json({ error: 'Please provide a search term (e.g., ?q=cookie)' });
        }

        const avoid = avoidList(req.query.avoid);
        if (!avoid) return res.status(400).json(UNKNOWN_AVOID);

        // Every word has to appear in the name, brand or category, in any order
        const words = db.searchable(searchQuery).split(' ').filter(Boolean).slice(0, 8);
        const conditions = [];
        const params = [];
        for (const word of words) {
            const patterns = wordPatterns(word);
            conditions.push(`(${patterns.map(() => "s.words LIKE ? ESCAPE '\\'").join(' OR ')})`);
            params.push(...patterns);
        }
        if (searchQuery && words.length === 0) conditions.push('0'); // only punctuation: matches nothing
        if (ingredient) {
            conditions.push(`EXISTS (SELECT 1 FROM product_ingredients y
                WHERE y.product_id = p.product_id AND y.exact_ingredient = ?)`);
            params.push(ingredient.name);
        }

        // Optional filters (?graded=1&cleanish=1&noPalm=1&notUltra=1). "A-B" and "no palm oil"
        // only make sense for products we could grade, so they imply graded=1.
        const on = (name) => req.query[name] === '1';
        if (on('graded') || on('cleanish') || on('noPalm')) conditions.push("p.ingredients_text != ''");
        if (on('noPalm')) {
            conditions.push(`NOT EXISTS (SELECT 1 FROM product_ingredients x
                WHERE x.product_id = p.product_id AND x.exact_ingredient = ?)`);
            params.push(PALM_OIL);
        }
        if (on('notUltra')) conditions.push("p.nova_group IN ('1', '2', '3')");
        const having = on('cleanish') ? 'HAVING risk_count <= 1' : '';
        const sort = Object.hasOwn(SEARCH_SORTS, req.query.sort) ? req.query.sort : 'flagged';
        const offset = /^\d{1,5}$/.test(req.query.offset) ? Number(req.query.offset) : 0;

        const matches = db.query(
            `SELECT p.product_id, p.product_name, p.brand, p.category, p.image_url, p.photo_url,
                    p.nutriscore_grade, p.nova_group, p.list_added,
                    p.ingredients_text != '' AS has_ingredients,
                    COUNT(DISTINCT pi.exact_ingredient) AS flag_count,
                    ${SCORE_SQL} AS risk_count
             FROM products p
             JOIN product_search s ON s.product_id = p.product_id
             LEFT JOIN product_ingredients pi ON p.product_id = pi.product_id
             WHERE ${conditions.join(' AND ')}
             GROUP BY p.product_id
             ${having}
             ORDER BY ${SEARCH_SORTS[sort]}`,
            params
        );

        // A list read from a photo can miss a word, so it is never promised to fit a food profile
        const rows = avoid.length
            ? matches.filter((p) => !p.list_added && fitsProfile(db.factsOf(p.product_id), p.has_ingredients, avoid))
            : matches;

        // The total goes in a header so the body stays a plain list: phones can still be
        // running a cached older copy of the app that expects one.
        res.set('X-Total-Count', String(rows.length));
        res.json(rows.slice(offset, offset + SEARCH_PAGE_SIZE).map(withFacts));
    } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ==========================================
// 2. PRODUCT DETAILS (catalog first, then live Open Food Facts for other barcodes)
// ==========================================
function catalogProduct(productId) {
    const product = db.query('SELECT * FROM products WHERE product_id = ?', [productId])[0];
    if (!product) return null;
    product.hidden_ingredients = withSlugs(db.query(
        'SELECT risk_category, exact_ingredient, note FROM product_ingredients WHERE product_id = ?',
        [productId]
    ));
    product.additive_score = additiveScore(product.hidden_ingredients);
    product.marks = markFlagged(product.ingredients_text, product.hidden_ingredients);
    product.claims = checkClaims(product, product.hidden_ingredients);
    Object.assign(product, db.factsOf(productId)); // contains, may_contain
    product.nutrition = db.nutritionOf(productId);
    product.source = 'catalog';
    return product;
}

const isInCatalog = (productId) => db.query('SELECT 1 FROM products WHERE product_id = ?', [productId]).length > 0;

// Live lookups call Open Food Facts, so they get a tighter limit than catalog reads
const liveLookupLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    skip: (req) => isInCatalog(req.params.id),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many barcode lookups. Please wait a minute and try again.' }
});

app.get('/api/products/:id', liveLookupLimit, async (req, res) => {
    const productId = req.params.id;
    const fromCatalog = catalogProduct(productId);
    if (fromCatalog) return res.json(fromCatalog);
    if (!isBarcode(productId)) return res.status(404).json({ error: 'Product not found' });

    try {
        const live = await lookupBarcode(productId);
        if (!live) return res.status(404).json({ error: 'Product not found' });
        res.json(live);
    } catch (error) {
        console.error('Open Food Facts lookup failed:', error.message);
        res.status(502).json({ error: 'Could not reach Open Food Facts. Please try again.' });
    }
});

// ==========================================
// 2b. ALTERNATIVES WITH FEWER ADDITIVES (same category, lower additive score)
// ==========================================
function alternativesFor(product, avoid) {
    if (!product || !product.category) return [];

    const graded = Boolean(product.ingredients_text);
    const score = additiveScore(product.hidden_ingredients);
    // With a food profile, only suggest products that fit it. If this product doesn't fit,
    // one that does is worth suggesting even when its grade is the same.
    const swap = graded && avoid.length > 0 && !fitsProfile(product, true, avoid);
    if (graded && score === 0 && !swap) return []; // already grade A
    const maxScore = !graded ? 1 : swap ? score : score - 1;

    const rows = db.query(
        `SELECT p.product_id, p.product_name, p.brand, p.category, p.image_url, p.photo_url,
                p.nutriscore_grade, p.nova_group,
                1 AS has_ingredients,
                COUNT(DISTINCT pi.exact_ingredient) AS flag_count,
                ${SCORE_SQL} AS risk_count
         FROM products p
         LEFT JOIN product_ingredients pi ON p.product_id = pi.product_id
         WHERE p.category = ? AND p.ingredients_text != '' AND p.list_added = '' AND p.product_id != ?
         GROUP BY p.product_id
         HAVING risk_count <= ?
         ORDER BY risk_count ASC,
                  flag_count ASC,
                  CASE WHEN p.nutriscore_grade = '' THEN 'z' ELSE p.nutriscore_grade END ASC,
                  p.product_name ASC`,
        [product.category, product.product_id, maxScore]
    );
    return rows.filter((p) => fitsProfile(db.factsOf(p.product_id), true, avoid)).map(withFacts);
}

app.get('/api/products/:id/alternatives', (req, res) => {
    const avoid = avoidList(req.query.avoid);
    if (!avoid) return res.status(400).json(UNKNOWN_AVOID);
    res.json(alternativesFor(catalogProduct(req.params.id) || cachedLookup(req.params.id), avoid).slice(0, 4));
});

// ==========================================
// 2c. BASKET: every product in it, with a swap that has fewer additives
// ==========================================
const MAX_BASKET = 40;

app.post('/api/basket', (req, res) => {
    const { ids, avoid: avoidKeys = '' } = req.body || {};
    if (!Array.isArray(ids) || ids.length > MAX_BASKET || !ids.every((id) => typeof id === 'string' && /^\d{1,20}$/.test(id))) {
        return res.status(400).json({ error: `Send up to ${MAX_BASKET} barcodes.` });
    }
    const avoid = avoidList(avoidKeys);
    if (!avoid) return res.status(400).json(UNKNOWN_AVOID);

    const taken = new Set(ids); // never suggest something already in the basket, or the same swap twice
    const items = [];
    for (const id of new Set(ids)) {
        // A live lookup the server has since forgotten is left out: the page has its own copy
        const product = catalogProduct(id) || cachedLookup(id);
        if (!product) continue;
        // Fewer additives, but not at the price of being high in something this product isn't
        const swap = alternativesFor(product, avoid).find((p) => !taken.has(p.product_id)
            && !(product.nutrition && p.high.some((nutrient) => !product.nutrition.high.includes(nutrient)))) || null;
        if (swap) taken.add(swap.product_id);
        items.push({ ...basketItem(product), swap });
    }
    res.json(items);
});

function basketItem(product) {
    const { product_id, product_name, brand, category, image_url, photo_url, contains, may_contain } = product;
    return {
        product_id, product_name, brand, category, image_url, photo_url, contains, may_contain,
        has_ingredients: product.ingredients_text ? 1 : 0,
        flag_count: product.hidden_ingredients.length,
        risk_count: product.additive_score,
        flagged: product.hidden_ingredients.map(({ exact_ingredient, slug }) => ({ name: exact_ingredient, slug })),
        high: product.nutrition?.high || []
    };
}

// ==========================================
// 3. ANALYTICS: FLAGGED INGREDIENTS BY BRAND
// ==========================================
app.get('/api/analytics/brands', (req, res) => {
    try {
        const query = `
            WITH BrandRisk AS (
                SELECT p.brand, p.product_id, COUNT(pi.exact_ingredient) AS hidden_ingredients_count
                FROM products p
                LEFT JOIN product_ingredients pi ON p.product_id = pi.product_id
                WHERE p.brand != '' AND p.ingredients_text != '' AND p.list_added = ''
                GROUP BY p.brand, p.product_id
            ),
            BrandAverages AS (
                SELECT brand, AVG(hidden_ingredients_count) AS avg_hidden_per_product, COUNT(product_id) AS total_products_audited
                FROM BrandRisk
                GROUP BY brand
                HAVING total_products_audited >= 3
            )
            SELECT brand, ROUND(avg_hidden_per_product, 2) AS avg_flags, total_products_audited, ROUND(PERCENT_RANK() OVER(ORDER BY avg_hidden_per_product ASC), 2) AS market_percentile
            FROM BrandAverages
            ORDER BY avg_flags DESC
            LIMIT 10;
        `;
        const rows = db.query(query);
        res.json(rows);
    } catch (error) {
        console.error('Analytics error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ==========================================
// 4. ANALYTICS: PRODUCTS WITH MOST FLAGS
// ==========================================
app.get('/api/analytics/top-flagged', (req, res) => {
    try {
        const query = `
            SELECT p.product_id, p.product_name, p.brand, p.image_url, p.photo_url,
                   COUNT(DISTINCT pi.risk_category) AS risk_types_found, 
                   COUNT(DISTINCT pi.exact_ingredient) AS total_flagged, 
                   GROUP_CONCAT(DISTINCT pi.exact_ingredient) AS flagged_ingredients_list
            FROM products p
            JOIN product_ingredients pi ON p.product_id = pi.product_id
            WHERE p.list_added = ''
            GROUP BY p.product_id, p.product_name, p.brand
            HAVING risk_types_found >= 1
            ORDER BY total_flagged DESC, risk_types_found DESC
            LIMIT 10;
        `;
        const rows = db.query(query);
        res.json(rows);
    } catch (error) {
        console.error('Top flagged error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// ==========================================
// 5. LIVE AUDIT ANY LABEL ENDPOINT
// ==========================================
app.post('/api/audit-label', (req, res) => {
    const ingredientsText = req.body?.ingredientsText;

    if (typeof ingredientsText !== 'string' || !ingredientsText.trim()) {
        return res.status(400).json({ error: 'Please paste an ingredient list or scan a label image first.' });
    }

    if (!looksLikeIngredients(ingredientsText)) {
        return res.status(422).json({
            error: 'This doesn’t look like an ingredient list, so it wasn’t graded. Try a sharper, closer photo of just the ingredients, or type them in.'
        });
    }

    const report = auditIngredientText(ingredientsText);
    report.marks = markFlagged(ingredientsText, report.flagged_additives);
    report.flagged_additives = withSlugs(report.flagged_additives);
    // Optional front-of-pack text ("No added sugar, Multigrain") to check against this list
    const frontText = typeof req.body?.frontText === 'string' ? req.body.frontText.slice(0, 2000) : '';
    report.claims = frontText.trim()
        ? checkClaims({ ingredients_text: ingredientsText }, report.flagged_additives, frontText)
        : [];
    Object.assign(report, profileFacts(ingredientsText, report.flagged_additives)); // contains, may_contain
    res.json(report);
});

// ==========================================
// 6. LIST OF TRACKED ADDITIVES ("How we grade" page)
// ==========================================
const productCount = (name) =>
    db.query('SELECT COUNT(DISTINCT product_id) AS n FROM product_ingredients WHERE exact_ingredient = ?', [name])[0].n;
const rulesList = () => INGREDIENTS.map(({ slug, name, category, note }) =>
    ({ slug, name, category, note, product_count: productCount(name) }));
app.get('/api/rules', (req, res) => res.json(rulesList()));

// ==========================================
// 6b. ONE TRACKED INGREDIENT (its page also lists products, through /api/search?ingredient=)
// ==========================================
const gradedCount = () => db.query("SELECT COUNT(*) AS n FROM products WHERE ingredients_text != ''")[0].n;

app.get('/api/ingredients/:slug', (req, res) => {
    const ingredient = findIngredient(req.params.slug);
    if (!ingredient) return res.status(404).json({ error: 'Ingredient not found' });
    const { slug, title, name, category, labels, what, why, know = null, source = null } = ingredient;
    // The kinds of food it is in most, ignoring categories with a single product
    const found_in = db.query(
        `SELECT p.category, COUNT(DISTINCT p.product_id) AS products
         FROM products p JOIN product_ingredients pi ON pi.product_id = p.product_id
         WHERE pi.exact_ingredient = ? AND p.category NOT IN ('', 'Groceries')
         GROUP BY p.category HAVING products >= 2
         ORDER BY products DESC, p.category LIMIT 5`, [name]
    );
    res.json({
        slug, title, category, labels, what, why, know, source, found_in,
        product_count: productCount(name), graded_count: gradedCount()
    });
});

// ==========================================
// 6c. ADD THE INGREDIENT LIST OF A PRODUCT THAT HAS NONE
// ==========================================
// The photo is read in the browser; only the text is sent here. The list is graded, stored
// (addedLists.js) and shown to everyone, marked as added by a visitor.
const addedLists = openStore();

async function loadAddedLists() {
    const lists = await addedLists.all();
    for (const list of lists) db.applyAddedList(list);
    if (lists.length) console.log(`Added ${lists.length} ingredient lists from visitors.`);
}

// The last digit of a barcode is a checksum, so a mistyped number is caught
function validBarcode(code) {
    if (!isBarcode(code)) return false;
    const digits = [...code].reverse().map(Number);
    const sum = digits.slice(1).reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === digits[0];
}

const oneLine = (value) => value.replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' ').trim();

app.post('/api/products/:id/ingredients', rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'You’ve added a lot of lists. Please wait an hour and try again.' }
}), async (req, res) => {
    const productId = req.params.id;
    const { ingredientsText, productName = '', editKey } = req.body || {};
    if (typeof ingredientsText !== 'string' || typeof productName !== 'string'
        || typeof editKey !== 'string' || !/^[0-9a-f]{32}$/.test(editKey)) {
        return res.status(400).json({ error: 'Something is missing. Please try again.' });
    }
    const text = oneLine(ingredientsText);
    if (text.length > 5000) return res.status(400).json({ error: 'That is too long for an ingredient list.' });
    if (!looksLikeIngredients(text)) {
        return res.status(422).json({ error: 'This doesn’t look like an ingredient list. Try a sharper photo of just the ingredients, or correct the text.' });
    }

    const taken = { error: 'This product already has an ingredient list. If it’s wrong, report a problem on its page.' };
    let details = null;
    if (!isInCatalog(productId)) {
        if (!validBarcode(productId)) return res.status(400).json({ error: 'That isn’t a valid barcode. Check the number and try again.' });
        try {
            details = await lookupBarcode(productId);
        } catch (error) {
            console.error('Open Food Facts lookup failed:', error.message);
            return res.status(502).json({ error: 'Could not reach Open Food Facts. Please try again.' });
        }
        if (details?.ingredients_text) return res.status(409).json(taken);
    } else if (db.hasOwnList(productId)) {
        return res.status(409).json(taken);
    }

    const name = oneLine(productName);
    const known = catalogProduct(productId);
    const needsName = known ? known.product_added === '1' : !details;
    if (needsName && (name.length < 2 || name.length > 80 || /https?:|www\.|@/i.test(name))) {
        return res.status(400).json({ error: 'Type the product’s name as it is on the packet, up to 80 characters.' });
    }

    const list = {
        product_id: productId,
        product_name: needsName ? name : (details || known).product_name,
        ingredients_text: text,
        details,
        edit_key: hashKey(editKey),
        added_at: new Date().toISOString()
    };
    try {
        if (!(await addedLists.save(list))) return res.status(409).json(taken);
    } catch (error) {
        console.error('Could not store an ingredient list:', error.message);
        return res.status(503).json({ error: 'Could not save the list right now. Please try again.' });
    }
    db.applyAddedList(list);
    console.log('[ADDED LIST]', JSON.stringify({ at: list.added_at, product_id: productId, product_name: list.product_name }));
    res.status(201).json(catalogProduct(productId));
});

// ==========================================
// 7. REPORT A PROBLEM WITH A PRODUCT
// ==========================================
// Reports are written to the server log as one "[REPORT]" JSON line each
// (Render dashboard > Logs, search "[REPORT]"). No IP or personal data is kept.
const REPORT_REASONS = new Set(['ingredients', 'grade', 'photo', 'other']);

app.post('/api/report', rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many reports from this device. Please try again later.' }
}), (req, res) => {
    const { productId, reason, note = '' } = req.body || {};

    if (typeof productId !== 'string' || !/^\d{1,20}$/.test(productId)) {
        return res.status(400).json({ error: 'Invalid product.' });
    }
    if (!REPORT_REASONS.has(reason)) {
        return res.status(400).json({ error: 'Please choose what is wrong.' });
    }
    if (typeof note !== 'string' || note.length > 500) {
        return res.status(400).json({ error: 'Please keep the note under 500 characters.' });
    }

    const product = db.query('SELECT product_name FROM products WHERE product_id = ?', [productId])[0]
        || cachedLookup(productId);
    if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
    }

    console.log('[REPORT]', JSON.stringify({
        at: new Date().toISOString(),
        product_id: productId,
        product_name: product.product_name,
        reason,
        note: note.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
    }));
    res.status(201).json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Clean product photos made by data-pipeline/packshots.py (background removed).
// A missing photo is a plain 404, so the page falls back to the Open Food Facts photo.
app.use('/photos', express.static(db.PHOTOS_DIR, { maxAge: '7d', index: false, fallthrough: false }));

// Serve the built React app, so the site and API share one address
const BUILD_DIR = path.join(__dirname, '..', 'frontend', 'build');

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Link previews (WhatsApp, X, etc.): absolute image/page URLs, and for /product/:id
// the product's own name, grade and photo.
function pageMeta(req) {
    const origin = `${req.protocol}://${req.get('host')}`;
    const meta = { url: origin + req.path, image: `${origin}/logo512.png` };
    if (req.path.startsWith('/ingredient/')) {
        const ingredient = findIngredient(req.path.split('/')[2]);
        if (!ingredient) return { ...meta, status: 404 };
        const count = productCount(ingredient.name);
        meta.url = `${origin}/ingredient/${ingredient.slug}`;
        meta.title = `What is ${ingredient.title}? | LabelIQ`;
        meta.description = `${ingredient.what} ${count === 0 ? '' : `See the ${count} Indian packaged ${count === 1 ? 'food' : 'foods'} on LabelIQ that ${count === 1 ? 'contains' : 'contain'} it.`}`.trim();
        return meta;
    }
    const match = req.path.match(/^\/product\/(\d{1,20})\/?$/);
    const product = match && (catalogProduct(match[1]) || cachedLookup(match[1]));
    if (!product) return meta;

    const flags = [...new Set(product.hidden_ingredients.map((f) => f.exact_ingredient))];
    const name = product.brand && !product.product_name.toLowerCase().includes(product.brand.toLowerCase())
        ? `${product.brand} ${product.product_name}` : product.product_name;
    if (product.ingredients_text) {
        const { grade, label } = getSafetyGrade(additiveScore(product.hidden_ingredients), flags.length);
        meta.title = `${name}: Additive grade ${grade} | LabelIQ`;
        meta.description = flags.length
            ? `${label}: ${flags.slice(0, 4).join(', ')}${flags.length > 4 ? ` and ${flags.length - 4} more` : ''}. Check what’s inside on LabelIQ.`
            : 'No tracked additives found in its ingredient list. Check what’s inside on LabelIQ.';
    } else {
        meta.title = `${name} | LabelIQ`;
        meta.description = 'See this product on LabelIQ, which checks Indian packaged food for added sugars, palm oil and additives.';
    }
    if (product.image_url) meta.image = product.image_url;
    return meta;
}

function renderIndex(req, res) {
    let html;
    try {
        html = fs.readFileSync(path.join(BUILD_DIR, 'index.html'), 'utf8');
    } catch {
        return res.status(404).send('Not found');
    }
    const meta = pageMeta(req);
    const setMeta = (attr, key, value) => {
        const re = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
        html = re.test(html)
            ? html.replace(re, `$1${escapeHtml(value)}$2`)
            : html.replace('</head>', `<meta ${attr}="${key}" content="${escapeHtml(value)}"/></head>`);
    };
    if (meta.title) {
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
        setMeta('property', 'og:title', meta.title);
        setMeta('name', 'description', meta.description);
        setMeta('property', 'og:description', meta.description);
    }
    setMeta('property', 'og:image', meta.image);
    setMeta('property', 'og:url', meta.url);
    setMeta('name', 'twitter:card', 'summary');
    // One address per page for search engines, however it was reached
    if (meta.title) html = html.replace('</head>', `<link rel="canonical" href="${escapeHtml(meta.url)}"/></head>`);
    res.status(meta.status || 200).set('Cache-Control', 'no-cache').type('html').send(html);
}

// For search engines: the pages worth finding, which are the ones with something to read.
// Products with a list added by a visitor are left out, as nobody has checked those.
const SITEMAP_PATHS = [
    '/', '/insights', '/scan', '/how-we-grade',
    ...INGREDIENTS.map((item) => `/ingredient/${item.slug}`),
    ...db.query("SELECT product_id FROM products WHERE ingredients_text != '' AND list_added = '' ORDER BY product_id").map((p) => `/product/${p.product_id}`)
];
app.get('/sitemap.xml', (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    const urls = SITEMAP_PATHS.map((page) => `<url><loc>${escapeHtml(origin + page)}</loc></url>`).join('\n');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});
app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(`User-agent: *\nDisallow: /api/\nSitemap: ${req.protocol}://${req.get('host')}/sitemap.xml\n`);
});

if (fs.existsSync(BUILD_DIR)) {
    app.use(express.static(BUILD_DIR, { index: false }));
    app.get('/{*path}', renderIndex);
}

// Never send stack traces to visitors
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    if (status >= 500) console.error('Unhandled error:', err);
    res.status(status).json({ error: status >= 500 ? 'Internal server error' : 'Bad request' });
});

const PORT = process.env.PORT || 5001;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
    // The catalog works without these, so a database that is down doesn't stop the site
    const load = () => loadAddedLists().catch((error) => {
        console.error('Could not load the added ingredient lists, trying again in a minute:', error.message);
        setTimeout(load, 60 * 1000).unref();
    });
    load();
}

module.exports = app;