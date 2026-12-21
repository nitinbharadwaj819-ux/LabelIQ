const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const db = require('./db'); 
const { auditIngredientText, ADDITIVE_RULES, PALM_OIL } = require('./labelAuditor');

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
// 1. SEARCH ENDPOINT (Find products by name + live risk count)
// ==========================================
app.get('/api/search', (req, res) => {
    try {
        const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
        
        if (!searchQuery) {
            return res.status(400).json({ error: 'Please provide a search term (e.g., ?q=cookie)' });
        }

        // Escape LIKE wildcards so "%" does not match everything
        const searchTerm = `%${searchQuery.replace(/[\\%_]/g, '\\$&')}%`;
        
        // Optional filters (?graded=1&cleanish=1&noPalm=1&notUltra=1). "A-B" and "no palm oil"
        // only make sense for products we could grade, so they imply graded=1.
        const on = (name) => req.query[name] === '1';
        const conditions = ["(p.product_name LIKE ? ESCAPE '\\' OR p.brand LIKE ? ESCAPE '\\')"];
        if (on('graded') || on('cleanish') || on('noPalm')) conditions.push("p.ingredients_text != ''");
        const params = [searchTerm, searchTerm];
        if (on('noPalm')) {
            conditions.push(`NOT EXISTS (SELECT 1 FROM product_ingredients x
                WHERE x.product_id = p.product_id AND x.exact_ingredient = ?)`);
            params.push(PALM_OIL);
        }
        if (on('notUltra')) conditions.push("p.nova_group IN ('1', '2', '3')");
        const having = on('cleanish') ? 'HAVING risk_count <= 1' : '';

        // Find matching products, most flagged first
        const rows = db.query(
            `SELECT p.product_id, p.product_name, p.brand, p.category, p.image_url,
                    p.nutriscore_grade, p.nova_group,
                    p.ingredients_text != '' AS has_ingredients,
                    COUNT(DISTINCT pi.exact_ingredient) AS risk_count
             FROM products p
             LEFT JOIN product_ingredients pi ON p.product_id = pi.product_id
             WHERE ${conditions.join(' AND ')}
             GROUP BY p.product_id
             ${having}
             ORDER BY risk_count DESC, has_ingredients DESC, p.product_name ASC
             LIMIT 20`,
            params
        );

        res.json(rows);
    } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ==========================================
// 2. PRODUCT AUDIT ENDPOINT (Get details + hidden ingredients)
// ==========================================
app.get('/api/products/:id', (req, res) => {
    try {
        const productId = req.params.id;

        // Fetch the main product details
        const productRows = db.query(
            'SELECT * FROM products WHERE product_id = ?',
            [productId]
        );

        if (productRows.length === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }

        // Fetch the hidden ingredients for this specific product
        const ingredientRows = db.query(
            'SELECT risk_category, exact_ingredient, note FROM product_ingredients WHERE product_id = ?',
            [productId]
        );

        // Package the data together nicely for the React frontend
        const productData = productRows[0];
        productData.hidden_ingredients = ingredientRows;

        res.json(productData);
    } catch (error) {
        console.error('Product fetch error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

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
                WHERE p.brand != '' AND p.ingredients_text != ''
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
            SELECT p.product_id, p.product_name, p.brand, p.image_url,
                   COUNT(DISTINCT pi.risk_category) AS risk_types_found, 
                   COUNT(DISTINCT pi.exact_ingredient) AS total_flagged, 
                   GROUP_CONCAT(DISTINCT pi.exact_ingredient) AS flagged_ingredients_list
            FROM products p
            JOIN product_ingredients pi ON p.product_id = pi.product_id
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

    const report = auditIngredientText(ingredientsText);
    res.json(report);
});

// ==========================================
// 6. LIST OF TRACKED ADDITIVES ("How we grade" page)
// ==========================================
const RULES_LIST = ADDITIVE_RULES.map(({ name, category, note }) => ({ name, category, note }));
app.get('/api/rules', (req, res) => res.json(RULES_LIST));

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

    const product = db.query('SELECT product_name FROM products WHERE product_id = ?', [productId])[0];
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

// Serve the built React app, so the site and API share one address
const BUILD_DIR = path.join(__dirname, '..', 'frontend', 'build');
if (fs.existsSync(BUILD_DIR)) {
    app.use(express.static(BUILD_DIR));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(BUILD_DIR, 'index.html')));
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
}

module.exports = app;