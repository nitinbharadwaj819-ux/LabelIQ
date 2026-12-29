// Looks up barcodes that are not in the catalog on the live Open Food Facts API and
// grades them with the same rules as the catalog. Results are cached in memory.
const { auditIngredientText, markFlagged, additiveScore } = require('./labelAuditor');
const { looksLikeIngredients } = require('./ingredientCheck');
const { checkClaims } = require('./claimCheck');
const { profileFacts, allergenNames } = require('./foodProfile');
const { nutritionLevels } = require('./nutrition');
const { withSlugs } = require('./ingredientFacts');
const { gradingText, cleanAllergens } = require('./db');

const API = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = [
    'code', 'product_name', 'product_name_en', 'brands', 'categories_tags', 'quantity', 'lang',
    'ingredients_text', 'ingredients_text_en', 'additives_tags', 'image_front_url',
    'nutriscore_grade', 'nova_group', 'allergens_tags', 'labels_tags', 'nutriments'
].join(',');
// Open Food Facts asks API clients to identify themselves
const USER_AGENT = 'LabelIQ/1.0 (+https://labeliq-lucs.onrender.com)';
const TIMEOUT_MS = 8000;
const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE = 500;

const cache = new Map(); // barcode -> { at, ttl, product|null }

const isBarcode = (code) => typeof code === 'string' && /^\d{8,14}$/.test(code);

function cleanText(value) {
    return String(value || '')
        .replace(/<[^>]*>/g, '')
        .replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e])
        .replace(/_/g, '') // allergens are marked like _milk_
        .replace(/\s+/g, ' ')
        .trim();
}

function englishCategory(tags) {
    const last = (tags || []).filter((t) => t.startsWith('en:')).pop();
    if (!last) return '';
    const words = last.slice(3).replace(/-/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

// Per-100 g values for nutrition levels and claims like "high protein" ('' when missing or implausible)
function per100g(nutriments, key, limit, digits = 1) {
    const value = Number(nutriments?.[`${key}_100g`]);
    return nutriments?.[`${key}_100g`] != null && Number.isFinite(value) && value >= 0 && value <= limit
        ? String(Number(value.toFixed(digits))) : '';
}

function toProduct(code, raw) {
    const text = cleanText(raw.ingredients_text_en || (raw.lang === 'en' ? raw.ingredients_text : ''));
    // Unreadable text (garbled OCR, a nutrition table) is treated as no ingredient list
    const unreadable = Boolean(text) && !looksLikeIngredients(text);
    const ingredients = unreadable ? '' : text;
    const image = typeof raw.image_front_url === 'string' && raw.image_front_url.startsWith('https://images.openfoodfacts.org/')
        ? raw.image_front_url : '';
    const nutri = String(raw.nutriscore_grade || '').toLowerCase();
    const product = {
        product_id: code,
        product_name: cleanText(raw.product_name_en || raw.product_name).slice(0, 200) || 'Unnamed product',
        brand: cleanText(String(raw.brands || '').split(',')[0]).slice(0, 100),
        category: englishCategory(raw.categories_tags),
        quantity: cleanText(raw.quantity).slice(0, 50),
        ingredients_text: ingredients.slice(0, 5000),
        additives: (raw.additives_tags || []).filter((t) => t.startsWith('en:')).map((t) => t.slice(3)).join(','),
        image_url: image,
        nutriscore_grade: 'abcde'.includes(nutri) && nutri.length === 1 ? nutri : '',
        nova_group: ['1', '2', '3', '4'].includes(String(raw.nova_group)) ? String(raw.nova_group) : '',
        allergens: cleanAllergens((raw.allergens_tags || []).filter((t) => t.startsWith('en:')).map((t) => t.slice(3)).join(',')),
        labels: (raw.labels_tags || []).filter((t) => typeof t === 'string' && t.startsWith('en:')).map((t) => t.slice(3)).join(',').slice(0, 1000),
        sugars_100g: per100g(raw.nutriments, 'sugars', 100),
        proteins_100g: per100g(raw.nutriments, 'proteins', 100),
        saturated_fat_100g: per100g(raw.nutriments, 'saturated-fat', 100),
        energy_kcal_100g: per100g(raw.nutriments, 'energy-kcal', 900),
        salt_100g: per100g(raw.nutriments, 'salt', 100, 2),
        ingredients_unreadable: unreadable ? '1' : '',
        source: 'openfoodfacts'
    };
    product.hidden_ingredients = product.ingredients_text
        ? withSlugs(auditIngredientText(gradingText(product)).flagged_additives.map(({ risk_category, exact_ingredient, note }) =>
            ({ risk_category, exact_ingredient, note })))
        : [];
    const { contains, may_contain } = profileFacts(
        product.ingredients_text && gradingText(product), product.hidden_ingredients, product
    );
    Object.assign(product, { contains, may_contain, allergens: allergenNames(contains), traces: allergenNames(may_contain) });
    product.nutrition = nutritionLevels(product);
    product.additive_score = additiveScore(product.hidden_ingredients);
    product.marks = markFlagged(product.ingredients_text, product.hidden_ingredients);
    product.claims = checkClaims(product, product.hidden_ingredients);
    return product;
}

// API reply -> product, or null if missing. Some barcodes exist only as empty
// placeholders, so those count as missing too.
function fromApiResponse(code, body) {
    const raw = body && body.status === 1 ? body.product : null;
    const hasData = raw && (raw.product_name || raw.product_name_en || raw.ingredients_text
        || raw.ingredients_text_en || raw.image_front_url);
    return hasData ? toProduct(code, raw) : null;
}

function remember(code, product) {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(code, { at: Date.now(), ttl: product ? FOUND_TTL_MS : MISSING_TTL_MS, product });
}

// Cached result only: undefined = never looked up, null = not on Open Food Facts
function cached(code) {
    const hit = cache.get(code);
    if (!hit || Date.now() - hit.at > hit.ttl) return undefined;
    return hit.product;
}

async function lookupBarcode(code) {
    if (!isBarcode(code) || process.env.LABELIQ_OFFLINE === '1') return null;
    const hit = cached(code);
    if (hit !== undefined) return hit;

    const res = await fetch(`${API}${code}.json?fields=${FIELDS}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status === 404) {
        remember(code, null);
        return null;
    }
    if (!res.ok) throw new Error(`Open Food Facts responded ${res.status}`);
    const product = fromApiResponse(code, await res.json());
    remember(code, product);
    return product;
}

module.exports = { lookupBarcode, cachedLookup: cached, isBarcode, fromApiResponse };
