// API tests against the real product data. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const app = require('./server');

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
