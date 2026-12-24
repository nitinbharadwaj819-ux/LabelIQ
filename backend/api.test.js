// API tests against the real product data. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
process.env.LABELIQ_OFFLINE = '1'; // never call Open Food Facts from tests
const fs = require('fs');
const path = require('path');
const app = require('./server');
const { fromApiResponse } = require('./liveLookup');

let server;
let base;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

const get = async (path) => {
  const res = await fetch(base + path);
  return { status: res.status, body: await res.json() };
};

const post = async (path, body) => {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, body: await res.json() };
};

test('health check', async () => {
  const { status, body } = await get('/api/health');
  assert.strictEqual(status, 200);
  assert.ok(body);
});

test('search needs a query', async () => {
  const { status } = await get('/api/search');
  assert.strictEqual(status, 400);
});

test('search returns graded products with scores and photos', async () => {
  const { status, body } = await get('/api/search?q=chips');
  assert.strictEqual(status, 200);
  assert.ok(body.length > 0 && body.length <= 20);
  for (const key of ['product_id', 'product_name', 'risk_count', 'has_ingredients', 'image_url', 'nutriscore_grade', 'nova_group']) {
    assert.ok(key in body[0], `missing ${key}`);
  }
  // most flagged first
  const counts = body.map((p) => p.risk_count);
  assert.deepStrictEqual(counts, [...counts].sort((a, b) => b - a));
});

test('search treats % and _ literally', async () => {
  const { body } = await get('/api/search?q=%25');
  assert.ok(body.every((p) => `${p.product_name} ${p.brand}`.includes('%')));
});

test('filter: graded only', async () => {
  const { body } = await get('/api/search?q=biscuit&graded=1');
  assert.ok(body.length > 0);
  assert.ok(body.every((p) => p.has_ingredients === 1));
});

test('filter: grade A-B', async () => {
  const { body } = await get('/api/search?q=biscuit&cleanish=1');
  assert.ok(body.length > 0);
  assert.ok(body.every((p) => p.has_ingredients === 1 && p.risk_count <= 1));
});

test('filter: not ultra-processed', async () => {
  const { body } = await get('/api/search?q=chips&notUltra=1');
  assert.ok(body.length > 0);
  assert.ok(body.every((p) => ['1', '2', '3'].includes(p.nova_group)));
});

test('filter: no palm oil', async () => {
  const { body } = await get('/api/search?q=chips&noPalm=1');
  assert.ok(body.length > 0);
  for (const p of body) {
    const detail = await get(`/api/products/${p.product_id}`);
    assert.ok(!detail.body.hidden_ingredients.some((f) => /palm/i.test(f.exact_ingredient)), p.product_name);
  }
});

test('product detail has flags and clean allergen names', async () => {
  const { body: results } = await get('/api/search?q=chips&graded=1');
  const { status, body } = await get(`/api/products/${results[0].product_id}`);
  assert.strictEqual(status, 200);
  assert.ok(Array.isArray(body.hidden_ingredients));
  assert.ok(body.hidden_ingredients.length > 0);
  const allowed = new Set(['Milk', 'Gluten', 'Soy', 'Tree nuts', 'Peanuts', 'Sesame', 'Mustard', 'Sulphites',
    'Eggs', 'Celery', 'Fish', 'Crustaceans', 'Molluscs', 'Lupin']);
  for (const a of body.allergens ? body.allergens.split(', ') : []) assert.ok(allowed.has(a), a);
});

test('unknown product is 404', async () => {
  const { status } = await get('/api/products/0000000000000');
  assert.strictEqual(status, 404);
});

test('rules list for the grading page', async () => {
  const { body } = await get('/api/rules');
  assert.ok(body.length >= 20);
  assert.ok(body.every((r) => r.name && r.category && r.note));
});

test('analytics endpoints', async () => {
  const brands = await get('/api/analytics/brands');
  assert.ok(brands.body.length > 0 && brands.body.every((b) => b.total_products_audited >= 3));
  const flagged = await get('/api/analytics/top-flagged');
  const totals = flagged.body.map((p) => p.total_flagged);
  assert.deepStrictEqual(totals, [...totals].sort((a, b) => b - a));
});

test('label audit', async () => {
  const ok = await post('/api/audit-label', { ingredientsText: 'Wheat flour, palm oil, INS 627, 631' });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.flagged_additives.length, 3);
  const bad = await post('/api/audit-label', { ingredientsText: 42 });
  assert.strictEqual(bad.status, 400);
  const junk = await post('/api/audit-label', { ingredientsText: 'REDMI NOTE 8 PRO AI QUAD CAMERA. MRP Rs 10 incl. of all taxes' });
  assert.strictEqual(junk.status, 422);
  assert.match(junk.body.error, /doesn’t look like an ingredient list/);
});

test('report validation', async () => {
  assert.strictEqual((await post('/api/report', { productId: 'abc', reason: 'grade' })).status, 400);
  assert.strictEqual((await post('/api/report', { productId: '123', reason: 'nope' })).status, 400);
  assert.strictEqual((await post('/api/report', { productId: '0000000000000', reason: 'grade' })).status, 404);
});

test('unknown API route is JSON 404', async () => {
  const { status, body } = await get('/api/nope');
  assert.strictEqual(status, 404);
  assert.strictEqual(body.error, 'Not found');
});

test('alternatives: same category, fewer flags, not itself', async () => {
  const { body: results } = await get('/api/search?q=chips&graded=1');
  const target = results.find((p) => p.risk_count >= 3);
  const { body: product } = await get(`/api/products/${target.product_id}`);
  const { status, body } = await get(`/api/products/${target.product_id}/alternatives`);
  assert.strictEqual(status, 200);
  assert.ok(body.length <= 4);
  for (const alt of body) {
    assert.notStrictEqual(alt.product_id, target.product_id);
    assert.strictEqual(alt.category, product.category);
    assert.ok(alt.risk_count < target.risk_count);
  }
});

test('alternatives: none for grade A or unknown products', async () => {
  const { body: honey } = await get('/api/search?q=honey&cleanish=1');
  const gradeA = honey.find((p) => p.risk_count === 0);
  assert.deepStrictEqual((await get(`/api/products/${gradeA.product_id}/alternatives`)).body, []);
  assert.deepStrictEqual((await get('/api/products/0000000000000/alternatives')).body, []);
});

test('unreadable ingredient text is not graded', async () => {
  // Garbled OCR (Nutella), a licence number (Milk Bikis), phone-camera text (Tata Salt)
  for (const id of ['3017620425035', '8901063136434', '14018808']) {
    const { body } = await get(`/api/products/${id}`);
    assert.strictEqual(body.ingredients_text, '', id);
    assert.strictEqual(body.ingredients_unreadable, '1', id);
    assert.deepStrictEqual(body.hidden_ingredients, [], id);
  }
  // The readable Tata Salt list is still graded
  const { body: salt } = await get('/api/products/8904043901015');
  assert.ok(salt.ingredients_text);
  assert.strictEqual(salt.ingredients_unreadable, '');
});

test('added sugars count once towards the grade', async () => {
  const { body: results } = await get('/api/search?q=biscuit&graded=1');
  for (const p of results) {
    const { body } = await get(`/api/products/${p.product_id}`);
    const sugars = body.hidden_ingredients.filter((f) => f.risk_category === 'Hidden Sugar').length;
    assert.strictEqual(body.additive_score, body.hidden_ingredients.length - Math.max(0, sugars - 1));
    assert.strictEqual(p.risk_count, body.additive_score);
  }
});

test('barcodes not in the catalog are 404 when offline; non-numeric ids are 404', async () => {
  assert.strictEqual((await get('/api/products/3017620422003')).status, 404);
  assert.strictEqual((await get('/api/products/abc')).status, 404);
});

test('Open Food Facts replies are cleaned and graded like the catalog', () => {
  const product = fromApiResponse('3017620422003', {
    status: 1,
    product: {
      product_name: 'Hazelnut &amp; cocoa spread',
      brands: 'Ferrero,Nutella',
      lang: 'en',
      ingredients_text: 'Sugar, palm oil, hazelnuts 13%, skimmed _milk_ powder, emulsifier: lecithins (_soya_)',
      additives_tags: ['en:e322'],
      categories_tags: ['en:spreads', 'en:cocoa-and-hazelnuts-spreads'],
      image_front_url: 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.1.400.jpg',
      nutriscore_grade: 'e',
      nova_group: 4,
      allergens_tags: ['en:milk', 'en:nuts', 'en:soybeans', 'en:banana']
    }
  });
  assert.strictEqual(product.product_name, 'Hazelnut & cocoa spread');
  assert.strictEqual(product.brand, 'Ferrero');
  assert.strictEqual(product.category, 'Cocoa and hazelnuts spreads');
  assert.ok(product.ingredients_text.includes('skimmed milk powder'));
  assert.strictEqual(product.allergens, 'Milk, Tree nuts, Soy');
  assert.strictEqual(product.nutriscore_grade, 'e');
  assert.strictEqual(product.nova_group, '4');
  assert.strictEqual(product.source, 'openfoodfacts');
  assert.deepStrictEqual(product.hidden_ingredients.map((f) => f.exact_ingredient).sort(),
    ['Palm / Palmolein Oil', 'Refined Sugar / Sucrose']);
});

test('Open Food Facts: missing, empty placeholder and unsafe image', () => {
  assert.strictEqual(fromApiResponse('123', { status: 0 }), null);
  assert.strictEqual(fromApiResponse('99999999999993', { status: 1, product: { code: '99999999999993' } }), null);
  const p = fromApiResponse('12345678', { status: 1, product: { product_name: 'X', image_front_url: 'https://evil.example/x.jpg', lang: 'fr', ingredients_text: 'sucre' } });
  assert.strictEqual(p.image_url, '');
  assert.strictEqual(p.ingredients_text, ''); // only English lists are graded
  assert.deepStrictEqual(p.hidden_ingredients, []);
});

const BUILD_INDEX = path.join(__dirname, '..', 'frontend', 'build', 'index.html');

test('product pages carry a link preview for that product', { skip: !fs.existsSync(BUILD_INDEX) && 'frontend not built' }, async () => {
  const { body: results } = await get('/api/search?q=chips&graded=1');
  const top = results[0];
  const res = await fetch(`${base}/product/${top.product_id}`);
  const html = await res.text();
  assert.strictEqual(res.status, 200);
  assert.match(html, /<title>[^<]*Additive grade [A-F] \| LabelIQ<\/title>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/images\.openfoodfacts\.org\//);
  assert.match(html, new RegExp(`<meta property="og:url" content="http://127\\.0\\.0\\.1:\\d+/product/${top.product_id}"`));
  // other pages still get absolute preview images
  const home = await (await fetch(`${base}/how-we-grade`)).text();
  assert.match(home, /<meta property="og:image" content="http:\/\/127\.0\.0\.1:\d+\/logo512\.png"/);
});

test('product detail carries Claim vs. Reality cards', async () => {
  const juice = await get('/api/products/8901888006370'); // Real Orange: water, sugar, 6.45% concentrate
  assert.strictEqual(juice.status, 200);
  const fruit = juice.body.claims.find((c) => c.id === 'real_fruit');
  assert.strictEqual(fruit.status, 'half-truth');
  assert.ok(fruit.reality.length > 0 && fruit.verdict);

  const diet = await get('/api/products/8901764061257'); // Diet Coke: aspartame + acesulfame K
  assert.strictEqual(diet.body.claims[0].status, 'half-truth');

  const plain = await get('/api/products/8901719117312'); // Parle-G makes no checked claim
  assert.deepStrictEqual(plain.body.claims, []);
});

test('label audit checks optional front-of-pack claims', async () => {
  const ingredientsText = 'Refined wheat flour (maida), palmolein oil, sugar, invert sugar syrup, salt';
  const withFront = await post('/api/audit-label', { ingredientsText, frontText: 'Multigrain, Cholesterol Free' });
  assert.strictEqual(withFront.status, 200);
  assert.deepStrictEqual(withFront.body.claims.map((c) => [c.id, c.status]),
    [['multigrain', 'misleading'], ['no_cholesterol', 'half-truth']]);

  const without = await post('/api/audit-label', { ingredientsText });
  assert.deepStrictEqual(without.body.claims, []);
});

test('Open Food Facts labels and nutrition feed the claim check', () => {
  const product = fromApiResponse('8900000000017', {
    status: 1,
    product: {
      product_name: 'Choco Protein Bar',
      lang: 'en',
      ingredients_text: 'Soy crisps, sugar, glucose syrup, cocoa',
      labels_tags: ['en:no-preservatives', 'fr:sans-gluten'],
      nutriments: { sugars_100g: 30, proteins_100g: 15.04, 'energy-kcal_100g': 410, 'saturated-fat_100g': 'n/a' }
    }
  });
  assert.strictEqual(product.labels, 'no-preservatives');
  assert.strictEqual(product.proteins_100g, '15');
  assert.strictEqual(product.saturated_fat_100g, '');
  assert.deepStrictEqual(product.claims.map((c) => [c.id, c.status]),
    [['protein', 'misleading'], ['no_preservatives', 'verified']]);
});

test('clean product photos are served, and missing ones are a plain 404', async () => {
  const { body } = await get('/api/search?q=oats');
  const withPhoto = body.find((p) => p.photo_url);
  if (!withPhoto) return; // photos not generated in this checkout
  assert.match(withPhoto.photo_url, /^\/photos\/\d+\.avif$/);
  const photo = await fetch(base + withPhoto.photo_url);
  assert.strictEqual(photo.status, 200);
  assert.strictEqual(photo.headers.get('content-type'), 'image/avif');
  assert.match(photo.headers.get('cache-control'), /max-age=604800/);

  const missing = await fetch(base + '/photos/0000000000000.avif');
  assert.strictEqual(missing.status, 404);
  assert.ok(!(await missing.text()).includes('<div id="root">'), 'not the app page');
});
