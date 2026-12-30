// Food profile tests: reading allergens from labels, and the API that uses them. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
process.env.LABELIQ_OFFLINE = '1'; // never call Open Food Facts from tests
const fs = require('fs');
const path = require('path');
const { profileFacts, fitsProfile, PROFILE_KEYS } = require('./foodProfile');
const { auditIngredientText } = require('./labelAuditor');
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

const read = (text, product) => profileFacts(text, auditIngredientText(text).flagged_additives, product);

// [label text, contains, may contain]
const LABELS = [
  ['Sugar, milk solids, cocoa butter, emulsifier (442)', ['added-sugar', 'milk'], []],
  ['Refined wheat flour (maida), palm oil, salt', ['gluten', 'palm-oil'], []],
  ['Suji, ghee, almonds', ['gluten', 'milk', 'nuts'], []],
  ['Rice flour, salt. May contain traces of nuts, soya and sesame.', [], ['nuts', 'sesame', 'soy']],
  ['Dates. Made in a facility that also processes peanuts and milk. Store in a cool place.', [], ['milk', 'peanuts']],
  ['Rolled oats. May contain milk. Contains wheat.', ['gluten'], ['milk']],
  ['Salt, flour treatment agent (223)', ['preservatives', 'sulphites'], []],
  ['Älmond paste, glutén', ['gluten', 'nuts'], []], // stray accents from scans
  ['Corn, spices, natural flavouring (milk)', ['milk'], []],
  ['Rice, salt, cashew flavouring', [], ['nuts']],
  ['Rice, salt, emulsifier (INS 322)', [], ['soy']],
  ['Rice, salt, sunflower lecithin', [], []],
  ['Rice, honey', ['added-sugar'], []],
  // Not allergens, whatever they sound like
  ['Coconut milk, cocoa butter, coconut, nutmeg, buckwheat, maltodextrin-free rice', [], []],
  ['Peanut butter, soy milk', ['peanuts', 'soy'], []],
  ['Rice, salt. Gluten-free. Contains no milk, nuts or eggs', [], []]
];

for (const [text, contains, may] of LABELS) {
  test(`reads: ${text}`, () => {
    const facts = read(text);
    assert.deepStrictEqual(Object.keys(facts.contains).sort(), contains);
    assert.deepStrictEqual(Object.keys(facts.may_contain).sort(), may);
  });
}

test('keeps the wording it found, and allergens only Open Food Facts lists', () => {
  const facts = read('Sugar, casein', { allergens: 'Milk, Eggs' });
  assert.strictEqual(facts.contains.milk, 'casein');
  assert.strictEqual(facts.contains.eggs, '');
});

test('names a real ingredient rather than one of the flavours in a bracket', () => {
  // Bourbon biscuits
  const bourbon = read('Whey powder, nature identical & artificial (vanilla, milky cocoa & chocolate) flavouring substances, raising agents [500(ii)]');
  assert.strictEqual(bourbon.contains.milk, 'whey');
  // With nothing better to show it is still a warning: a missed allergen is worse than a false alarm
  assert.strictEqual(read('Rice, salt, (vanilla & milk) flavouring substances').contains.milk, 'milk');
  // A bracket after "flavouring" is how real allergens are declared
  assert.strictEqual(read('Rice, flavouring (milk), salt').contains.milk, 'milk');
});

test('the name and category catch what a cut-short list leaves out', () => {
  const chutney = read('Roasted chana, garlic, salt', { product_name: 'Garlic peanut chutney powder' });
  assert.deepStrictEqual(Object.keys(chutney.may_contain), ['peanuts']);
  assert.ok('gluten' in read('Water', { product_name: 'Sugar cookie' }).may_contain);
  assert.ok('gluten' in read('', { product_name: 'Marie', category: 'Biscuits' }).may_contain);
  assert.ok('milk' in read('', { product_name: 'Dairy Milk' }).may_contain);
  // ...but not when the name says otherwise
  assert.deepStrictEqual(read('Moong beans', { product_name: 'Moong spaghetti', category: 'Noodles', labels: 'no-gluten' }).may_contain, {});
  assert.deepStrictEqual(read('Tomato, salt', { product_name: 'Red sauce', category: 'Pasta sauces' }).may_contain, {});
});

test('a product without an ingredient list never fits', () => {
  const nothing = { contains: {}, may_contain: {} };
  assert.strictEqual(fitsProfile(nothing, false, ['milk']), false);
  assert.strictEqual(fitsProfile(nothing, true, ['milk']), true);
  assert.strictEqual(fitsProfile({ contains: {}, may_contain: { milk: 'milk' } }, true, ['milk']), false);
});

test('the profile page offers exactly the options the server knows', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'profile.js'), 'utf8');
  const keys = [...source.matchAll(/\bkey: '([a-z-]+)'/g)].map((m) => m[1]);
  assert.deepStrictEqual(keys.sort(), [...PROFILE_KEYS].sort());
});

test('search with avoid= only returns products that fit', async () => {
  const { body: all } = await get('/api/search?q=biscuits&sort=fewest');
  assert.ok(all.some((p) => 'milk' in p.contains));
  const { status, body } = await get('/api/search?q=chocolate&avoid=milk,palm-oil&sort=fewest');
  assert.strictEqual(status, 200);
  assert.ok(body.length > 0);
  for (const p of body) {
    assert.strictEqual(p.has_ingredients, 1);
    for (const key of ['milk', 'palm-oil']) assert.ok(!(key in p.contains) && !(key in p.may_contain), p.product_name);
  }
});

test('an unknown avoid option is refused, not skipped', async () => {
  assert.strictEqual((await get('/api/search?q=chips&avoid=milk,moonbeams')).status, 400);
  assert.strictEqual((await get('/api/search?q=chips&avoid=milk&avoid=soy')).status, 400);
  assert.strictEqual((await get('/api/products/123/alternatives?avoid=constructor')).status, 400);
});

test('alternatives fit the profile', async () => {
  const { body: biscuits } = await get('/api/search?q=biscuits&graded=1');
  let suggested = 0;
  for (const biscuit of biscuits.filter((p) => 'milk' in p.contains).slice(0, 8)) {
    const { body } = await get(`/api/products/${biscuit.product_id}/alternatives?avoid=milk`);
    suggested += body.length;
    for (const alt of body) {
      const { body: detail } = await get(`/api/products/${alt.product_id}`);
      assert.ok(!('milk' in detail.contains) && !('milk' in detail.may_contain), detail.product_name);
    }
  }
  assert.ok(suggested > 0);
});

test('label scans report allergens too', async () => {
  const res = await fetch(`${base}/api/audit-label`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ingredientsText: 'Refined wheat flour, sugar, palm oil, milk solids, salt. May contain nuts.' })
  });
  const body = await res.json();
  assert.deepStrictEqual(Object.keys(body.contains).sort(), ['added-sugar', 'gluten', 'milk', 'palm-oil']);
  assert.deepStrictEqual(Object.keys(body.may_contain), ['nuts']);
});
