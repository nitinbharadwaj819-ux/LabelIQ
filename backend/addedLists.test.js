// Ingredient lists added by visitors: the API, where they are kept, and the crop box. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
process.env.LABELIQ_OFFLINE = '1'; // never call Open Food Facts from tests, and keep lists in memory
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const app = require('./server');
const db = require('./db');
const { fileStore, memoryStore, hashKey, openStore } = require('./addedLists');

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
  return { status: res.status, body: await res.json() };
};
const add = async (id, body) => {
  const res = await fetch(`${base}/api/products/${id}/ingredients`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ editKey: 'a'.repeat(32), ...body })
  });
  return { status: res.status, body: await res.json() };
};

const LIST = 'Refined wheat flour (maida), palmolein oil, sugar, salt, flavour enhancers (627, 631)';
const ungraded = db.query("SELECT product_id, product_name FROM products WHERE ingredients_text = '' ORDER BY product_id");
const graded = db.query("SELECT product_id, ingredients_text FROM products WHERE ingredients_text != '' ORDER BY product_id")[0];

// frontend files are ES modules without a package.json saying so, so they are loaded from a copy
async function frontendModule(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeliq-'));
  const copy = path.join(dir, name.replace(/\.js$/, '.mjs'));
  fs.copyFileSync(path.join(__dirname, '..', 'frontend', 'src', name), copy);
  try {
    return await import(pathToFileURL(copy).href);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

test('a list added to a catalog product is graded, stored and shown to everyone', async () => {
  const { product_id, product_name } = ungraded[0];
  const before = (await get('/api/ingredients/palm-oil')).body.product_count;
  const saved = await add(product_id, { ingredientsText: `  ${LIST}\n`, productName: 'Something else' });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.product_name, product_name, 'a known name is not replaced');
  assert.equal(saved.body.ingredients_text, LIST);
  assert.ok(saved.body.additive_score >= 3);
  assert.deepEqual((await get(`/api/products/${product_id}`)).body, saved.body);
  assert.equal(saved.body.list_added, '1');
  assert.equal(saved.body.product_added, '');
  assert.equal((await get('/api/ingredients/palm-oil')).body.product_count, before + 1);
  assert.ok(!(await (await fetch(`${base}/sitemap.xml`)).text()).includes(`/product/${product_id}<`));
});

test('an unknown barcode becomes a product, once it has a name', async () => {
  const id = '4006381333931';
  assert.equal((await get(`/api/products/${id}`)).status, 404);
  const noName = await add(id, { ingredientsText: LIST });
  assert.equal(noName.status, 400);
  assert.match(noName.body.error, /name/);
  assert.equal((await add(id, { ingredientsText: LIST, productName: 'see www.example.com' })).status, 400);
  const saved = await add(id, { ingredientsText: LIST, productName: 'Zebra <b>crackers' });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.product_name, 'Zebra b crackers');
  assert.equal(saved.body.product_added, '1');
  assert.equal((await get('/api/search?q=zebra')).body[0].product_id, id);
  assert.equal((await get('/api/search?q=zebra&avoid=milk')).body.length, 0, 'never promised to fit a food profile');
});

test('only the device that added a list can correct it', async () => {
  const id = ungraded[1].product_id;
  assert.equal((await add(id, { ingredientsText: LIST })).status, 201);
  assert.equal((await add(id, { ingredientsText: 'Sugar, water, salt', editKey: 'b'.repeat(32) })).status, 409);
  const corrected = await add(id, { ingredientsText: 'Wheat flour, water, salt' });
  assert.equal(corrected.status, 201);
  assert.equal(corrected.body.additive_score, 0);
  assert.equal(db.query('SELECT COUNT(*) AS n FROM products WHERE product_id = ?', [id])[0].n, 1);
});

test('lists that can’t be right are refused', async () => {
  const id = ungraded[2].product_id;
  assert.equal((await add(graded.product_id, { ingredientsText: LIST })).status, 409, 'it already has a list');
  assert.equal((await get(`/api/products/${graded.product_id}`)).body.ingredients_text, graded.ingredients_text);
  assert.equal((await add(id, { ingredientsText: 'Hello there my friend how are you' })).status, 422);
  assert.equal((await add(id, { ingredientsText: `${LIST}, `.repeat(100) })).status, 400, 'too long');
  assert.equal((await add(id, { ingredientsText: LIST, editKey: 'short' })).status, 400);
  assert.equal((await add(id, { ingredientsText: { $ne: 1 } })).status, 400);
  assert.equal((await add('4006381333932', { ingredientsText: LIST, productName: 'Crackers' })).status, 400, 'bad checksum');
  assert.equal((await get(`/api/products/${id}`)).body.ingredients_text, '');
});

test('lists in a file survive a restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeliq-'));
  const file = path.join(dir, 'data', 'added-lists.json');
  const list = { product_id: '1', product_name: 'A', ingredients_text: LIST, details: null, edit_key: hashKey('x'), added_at: '2026-12-29' };
  assert.equal(await fileStore(file).save(list), true);
  const reopened = fileStore(file);
  assert.deepEqual(await reopened.all(), [list]);
  assert.equal(await reopened.save({ ...list, edit_key: hashKey('y') }), false);
  assert.deepEqual(await fileStore(file).all(), [list]);
  fs.rmSync(dir, { recursive: true });
});

test('a list that could not be written is not kept', async () => {
  const store = memoryStore([], () => { throw new Error('disk full'); });
  await assert.rejects(store.save({ product_id: '1', edit_key: 'x' }));
  assert.deepEqual(await store.all(), []);
  assert.deepEqual(await openStore({ LABELIQ_OFFLINE: '1', DATABASE_URL: 'postgres://nowhere' }).all(), []);
});

test('the crop box stays inside the photo and never closes up', async () => {
  const { START_BOX, CORNERS, MIN_SIZE, moveBox, resizeBox, cropArea } = await frontendModule('crop.js');
  const valid = (box) => box.left >= 0 && box.top >= 0 && box.right <= 1 && box.bottom <= 1
    && box.right - box.left >= MIN_SIZE - 1e-9 && box.bottom - box.top >= MIN_SIZE - 1e-9;
  for (const d of [-2, -0.1, 0, 0.1, 2]) {
    for (const e of [-2, 0.1, 2]) {
      const moved = moveBox(START_BOX, d, e);
      assert.ok(valid(moved));
      assert.ok(Math.abs((moved.right - moved.left) - (START_BOX.right - START_BOX.left)) < 1e-9, 'moving keeps the size');
      for (const corner of CORNERS) assert.ok(valid(resizeBox(START_BOX, corner, d, e)));
    }
  }
  const bigger = resizeBox(START_BOX, CORNERS[0], -0.05, -0.1);
  assert.deepEqual([bigger.right, bigger.bottom], [START_BOX.right, START_BOX.bottom]);
  assert.deepEqual(cropArea({ left: 0.1, top: 0.25, right: 0.9, bottom: 0.75 }, 1000, 800), { x: 100, y: 200, width: 800, height: 400 });
});

test('the heading and what comes after the list are cut from a photo’s text', async () => {
  const { trimToList } = await frontendModule('labelText.js');
  assert.equal(trimToList(`Tasty! INGREDIENTS: ${LIST}. Nutritional Information per 100 g Energy 500 kcal`), `${LIST}.`);
  assert.equal(trimToList(LIST), LIST);
  assert.equal(trimToList(''), '');
});

test('letters the photo reader mixes up are put right, and nothing else is changed', async () => {
  const { fixMisreads } = await frontendModule('labelText.js');
  assert.equal(fixMisreads('Edible 0il (Paimolein), lodised Sait, MALT0DEXTRIN, miIk so1ids'),
    'Edible oil (Palmolein), Iodised Salt, MALTODEXTRIN, milk solids');
  // In real lists, only words are changed, never numbers or codes
  const lists = db.query("SELECT ingredients_text AS t FROM products WHERE ingredients_text != '' AND list_added = ''").map((p) => p.t);
  const changed = lists.filter((t) => fixMisreads(t) !== t).map((t) => {
    const [before, after] = [t, fixMisreads(t)].map((v) => v.split(/\s+/));
    return before.map((w, i) => (w === after[i] ? null : `${w} -> ${after[i]}`)).filter(Boolean).join('; ');
  });
  for (const change of changed.join('; ').split('; ')) {
    const [before, after] = change.split(' -> ').map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''));
    assert.ok(/[a-z]{2}/.test(before) && /^[a-z]+$/.test(after), change);
  }
});

test('what Open Food Facts knows about a barcode is kept when its list is added', async () => {
  const { fromApiResponse } = require('./liveLookup');
  const details = fromApiResponse('8909999990014', { status: 1, product: {
    product_name: 'Quokka Bites', brands: 'Acme', categories_tags: ['en:biscuits'], quantity: '100 g', lang: 'en',
    nutriscore_grade: 'd', allergens_tags: ['en:nuts'], nutriments: { sugars_100g: 30 }
  } });
  const stored = JSON.parse(JSON.stringify({ product_id: '8909999990014', product_name: 'x', ingredients_text: LIST, details }));
  db.applyAddedList(stored);
  db.applyAddedList(stored); // loading the same list twice changes nothing
  const { body } = await get('/api/products/8909999990014');
  assert.equal(body.product_name, 'Quokka Bites');
  assert.equal(body.brand, 'Acme');
  assert.equal(body.product_added, '');
  assert.match(body.allergens, /Tree nuts/);
  assert.deepEqual(body.nutrition.high, ['sugar']);
  assert.ok(body.additive_score >= 3);
});
