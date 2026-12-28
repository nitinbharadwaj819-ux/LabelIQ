// Search tests against the real product data. Run with: npm test
// A separate file from api.test.js, so each gets its own server and its own rate limit
// (reading every page of a search takes many requests).
const test = require('node:test');
const assert = require('node:assert');
process.env.LABELIQ_OFFLINE = '1'; // never call Open Food Facts from tests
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

// All pages of a search, joined together
const getAll = async (query) => {
  const items = [];
  let total;
  do {
    const res = await fetch(`${base}/api/search?${query}&offset=${items.length}`);
    total = Number(res.headers.get('x-total-count'));
    const page = await res.json();
    if (page.length === 0) break;
    items.push(...page);
  } while (items.length < total);
  return { items, total };
};

test('search also matches the category', async () => {
  const { items } = await getAll('q=biscuits');
  const onlyByCategory = items.filter((p) => !/biscuit/i.test(`${p.product_name} ${p.brand}`));
  assert.ok(onlyByCategory.length > 0);
  assert.ok(onlyByCategory.every((p) => /biscuit/i.test(p.category)));
});

test('search ignores accents, apostrophes and word order', async () => {
  const ids = async (q) => (await getAll(`q=${encodeURIComponent(q)}`)).items.map((p) => p.product_id);
  assert.deepStrictEqual(await ids('nestle'), await ids('Nestlé'));
  assert.deepStrictEqual(await ids('lays'), await ids('Lay’s'));
  assert.deepStrictEqual(await ids('haldiram'), await ids("Haldiram's"));
  const parle = await ids('biscuits parle');
  assert.ok(parle.length > 0);
  assert.deepStrictEqual(parle, await ids('parle biscuits'));
});

test('searching chips finds crisps, not choco chip biscuits', async () => {
  const { items } = await getAll('q=chips');
  assert.ok(items.some((p) => /crisps/i.test(p.category)));
  assert.ok(items.every((p) => /chips|crisps/i.test(`${p.product_name} ${p.brand} ${p.category}`)));
});

test('search with only punctuation finds nothing', async () => {
  const { status, body } = await get('/api/search?q=---');
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body, []);
});

test('search pages cover every match once, in every order', async () => {
  for (const sort of ['flagged', 'fewest', 'nutri', 'name']) {
    const { items, total } = await getAll(`q=haldiram&sort=${sort}`);
    assert.ok(total > 20);
    assert.strictEqual(items.length, total);
    assert.strictEqual(new Set(items.map((p) => p.product_id)).size, total, sort);
  }
});

test('sort: fewest additives, with ungraded products last', async () => {
  const { items } = await getAll('q=biscuit&sort=fewest');
  const graded = items.filter((p) => p.has_ingredients === 1);
  assert.ok(graded.length > 0 && graded.length < items.length);
  assert.ok(items.slice(0, graded.length).every((p) => p.has_ingredients === 1));
  const counts = graded.map((p) => p.risk_count);
  assert.deepStrictEqual(counts, [...counts].sort((a, b) => a - b));
});

test('sort: Nutri-Score, with unscored products last', async () => {
  const { items } = await getAll('q=biscuit&sort=nutri');
  const scores = items.map((p) => p.nutriscore_grade || 'z');
  assert.deepStrictEqual(scores, [...scores].sort());
});

test('unknown sort and bad offset fall back to the defaults', async () => {
  const { body: normal } = await get('/api/search?q=chips');
  const { status, body } = await get('/api/search?q=chips&sort=constructor&offset=-5');
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body, normal);
});
