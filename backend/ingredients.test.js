// Ingredient pages, the sitemap and the basket, against the real product data. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
process.env.LABELIQ_OFFLINE = '1'; // never call Open Food Facts from tests
const fs = require('fs');
const path = require('path');
const app = require('./server');
const { ADDITIVE_RULES, auditIngredientText } = require('./labelAuditor');
const { INGREDIENTS, FACTS, findIngredient } = require('./ingredientFacts');

let server;
let base;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

const get = async (address) => {
  const res = await fetch(base + address);
  return { status: res.status, total: Number(res.headers.get('x-total-count')), body: await res.json() };
};

const basket = async (body) => {
  const res = await fetch(`${base}/api/basket`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, body: await res.json() };
};

const BUILD_INDEX = path.join(__dirname, '..', 'frontend', 'build', 'index.html');
const needsBuild = { skip: !fs.existsSync(BUILD_INDEX) && 'frontend not built' };

// ===== Ingredient pages =====

test('every tracked ingredient has a page, and nothing else does', () => {
  assert.deepStrictEqual(Object.keys(FACTS).sort(), ADDITIVE_RULES.map((rule) => rule.name).sort());
  assert.strictEqual(new Set(INGREDIENTS.map((item) => item.slug)).size, INGREDIENTS.length, 'two pages share an address');
  for (const item of INGREDIENTS) {
    assert.match(item.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(item.what && item.why && Array.isArray(item.labels), item.name);
    if (item.source) assert.ok(item.know && item.source.title && item.source.url.startsWith('https://'), item.name);
  }
});

test('the other names on a page are names the grader finds', () => {
  for (const { name, labels } of INGREDIENTS) {
    for (const label of labels) {
      const found = auditIngredientText(`Wheat flour, ${label}, salt`).flagged_additives.map((flag) => flag.exact_ingredient);
      assert.deepStrictEqual(found, [name], label);
    }
  }
});

test('an ingredient is found by its address or its INS number', () => {
  assert.strictEqual(findIngredient('palm-oil').name, 'Palm / Palmolein Oil');
  for (const slug of ['627', 'ins-627', 'INS627', 'e627']) assert.strictEqual(findIngredient(slug)?.name, 'Disodium Guanylate (INS 627)', slug);
  for (const slug of ['', 'water', '999', 'constructor', undefined]) assert.strictEqual(findIngredient(slug), null, String(slug));
});

test('an ingredient page counts and lists the products that contain it', async () => {
  const { body } = await get('/api/ingredients/palm-oil');
  assert.strictEqual(body.title, 'Palm oil');
  assert.ok(body.product_count > 100 && body.product_count < body.graded_count);
  assert.ok(body.found_in.length > 0 && body.found_in.every((entry) => entry.category && entry.products >= 2));

  const products = await get('/api/search?ingredient=palm-oil');
  assert.strictEqual(products.total, body.product_count);
  const first = await get(`/api/products/${products.body[0].product_id}`);
  assert.ok(first.body.hidden_ingredients.some((flag) => flag.slug === 'palm-oil'));
});

test('ingredient search works with a term, and unknown ingredients are refused', async () => {
  const all = await get('/api/search?ingredient=sugar');
  const biscuits = await get('/api/search?ingredient=sugar&q=biscuits');
  assert.ok(biscuits.total > 0 && biscuits.total < all.total);
  assert.strictEqual((await get('/api/search?ingredient=water')).status, 400);
  assert.strictEqual((await get('/api/ingredients/water')).status, 404);
});

test('scanned labels link their flagged ingredients too', async () => {
  const res = await fetch(`${base}/api/audit-label`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ingredientsText: 'Refined wheat flour, sugar, palmolein oil, salt, emulsifier (INS 471)' })
  });
  const { flagged_additives: flags } = await res.json();
  assert.deepStrictEqual(flags.map((flag) => flag.slug).sort(), ['mono-and-diglycerides-ins-471', 'palm-oil', 'sugar']);
});

test('ingredient pages have their own title, description and address', needsBuild, async () => {
  const page = await (await fetch(`${base}/ingredient/ins-211`)).text();
  assert.match(page, /<title>What is Sodium Benzoate \(INS 211\)\? \| LabelIQ<\/title>/);
  assert.match(page, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/ingredient\/sodium-benzoate-ins-211"\/>/);
  assert.match(page, /<meta name="description" content="A salt of benzoic acid/);
  assert.strictEqual((await fetch(`${base}/ingredient/water`)).status, 404);
});

test('the sitemap lists every ingredient and graded product, and robots.txt points to it', async () => {
  const { body } = await get('/api/ingredients/sugar');
  const res = await fetch(`${base}/sitemap.xml`);
  assert.match(res.headers.get('content-type'), /xml/);
  const pages = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.strictEqual(new Set(pages).size, pages.length);
  assert.ok(pages.every((page) => page.startsWith(`${base}/`)));
  assert.strictEqual(pages.filter((page) => page.includes('/ingredient/')).length, INGREDIENTS.length);
  assert.strictEqual(pages.filter((page) => page.includes('/product/')).length, body.graded_count);

  const robots = await (await fetch(`${base}/robots.txt`)).text();
  assert.ok(robots.includes(`Sitemap: ${base}/sitemap.xml`));
});

// ===== Basket =====

test('search results say what each product is high in', async () => {
  const { body } = await get('/api/search?q=bourbon');
  assert.ok(body.every((product) => Array.isArray(product.high)));
  assert.ok(body.some((product) => product.high.includes('sugar')));
});

test('the basket grades each product and suggests a swap with fewer additives', async () => {
  const shop = (await get('/api/search?q=biscuits&graded=1')).body.slice(0, 6);
  const ids = shop.map((product) => product.product_id);
  const { status, body } = await basket({ ids });
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body.map((item) => item.product_id), ids);

  const swaps = body.filter((item) => item.swap);
  assert.ok(swaps.length > 0);
  for (const { swap, ...item } of swaps) {
    assert.ok(swap.risk_count < item.risk_count);
    assert.strictEqual(swap.category, item.category);
    assert.ok(!ids.includes(swap.product_id), 'suggested something already in the basket');
    if (item.high.length) assert.ok(swap.high.every((nutrient) => item.high.includes(nutrient)), 'swap is high in something new');
  }
  assert.strictEqual(new Set(swaps.map((item) => item.swap.product_id)).size, swaps.length, 'the same swap twice');
});

test('basket swaps fit the food profile', async () => {
  const ids = (await get('/api/search?q=biscuits&graded=1')).body.slice(0, 10).map((product) => product.product_id);
  const { body } = await basket({ ids, avoid: 'palm-oil' });
  for (const { swap } of body) assert.ok(!swap || !('palm-oil' in swap.contains));
});

test('the basket leaves out barcodes it does not know, and refuses bad requests', async () => {
  assert.deepStrictEqual((await basket({ ids: [] })).body, []);
  assert.deepStrictEqual((await basket({ ids: ['0000000000000'] })).body, []);
  for (const body of [{}, { ids: '8901063139190' }, { ids: [8901063139190] }, { ids: ['../x'] },
    { ids: Array.from({ length: 41 }, (_, i) => String(1000 + i)) }, { ids: [], avoid: 'nonsense' }]) {
    assert.strictEqual((await basket(body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
});

// The basket itself lives in the browser
const product = (id, additive_score, ingredients_text = 'Flour') => ({ product_id: id, product_name: `Product ${id}`, additive_score, ingredients_text });
const ids = (entries) => entries.map((entry) => entry.product_id);

test('the basket grade is the average, without products that have no ingredient list', async () => {
  const { addProduct, basketScore } = await import('../frontend/src/basket.js');
  const items = [product('1', 5), product('2', 2), product('3', 0, '')].reduce(addProduct, []);
  assert.deepStrictEqual(basketScore(items), { score: 4, average: 3.5, graded: 2 });
  assert.strictEqual(basketScore([product('3', 0, '')].reduce(addProduct, [])), null);
  assert.strictEqual(basketScore([]), null);
});

test('scanning, taking out, swapping and clearing', async () => {
  const { addProduct, takeOut, putBack, swapProduct, emptyBasket, forgetHistory, inBasket } = await import('../frontend/src/basket.js');
  let entries = [product('1', 5), product('2', 2), product('1', 5)].reduce(addProduct, []);
  assert.deepStrictEqual(ids(entries), ['1', '2'], 'scanned twice, listed once, newest first');

  entries = takeOut(entries, '1');
  assert.deepStrictEqual(ids(inBasket(entries)), ['2']);
  assert.deepStrictEqual(ids(inBasket(putBack(entries, '1'))), ['1', '2']);

  entries = swapProduct(entries, '2', { product_id: '9', product_name: 'Better', risk_count: 0, has_ingredients: 1 });
  assert.deepStrictEqual(ids(inBasket(entries)), ['9']);
  assert.deepStrictEqual(ids(entries), ['1', '9', '2'], 'the swapped product stays in the history');

  assert.deepStrictEqual(ids(forgetHistory(entries)), ['9']);
  assert.deepStrictEqual(inBasket(emptyBasket(entries)), []);
});

test('a full basket still remembers what was scanned', async () => {
  const { addProduct, inBasket, MAX_BASKET } = await import('../frontend/src/basket.js');
  const entries = Array.from({ length: MAX_BASKET + 2 }, (_, i) => product(String(i + 1), 1)).reduce(addProduct, []);
  assert.strictEqual(inBasket(entries).length, MAX_BASKET);
  assert.strictEqual(entries.length, MAX_BASKET + 2);
  assert.strictEqual((await basket({ ids: ids(inBasket(entries)) })).status, 200, 'the API accepts a full basket');
});
