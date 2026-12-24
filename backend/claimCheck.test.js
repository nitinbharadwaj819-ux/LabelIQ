// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { checkClaims, splitIngredients } = require('./claimCheck');
const { auditIngredientText } = require('./labelAuditor');

// Grade a made-up product the way the site does, then check its claims
function cards(product, frontText = '') {
  const flags = product.ingredients_text ? auditIngredientText(product.ingredients_text).flagged_additives : [];
  return checkClaims(product, flags, frontText);
}
const card = (product, id, frontText) => cards(product, frontText).find((c) => c.id === id);

test('ingredient list splits into top-level items with position and percentage', () => {
  const items = splitIngredients('Ingredients: Oats (40%), Seasoning (Salt, Sugar 2%), Mango Pulp (10,7 %). Sugar; No added preservatives');
  assert.deepStrictEqual(items.map((i) => [i.position, i.percent]), [[1, 40], [2, null], [3, 10.7], [4, null]]);
  assert.strictEqual(items[1].text, 'Seasoning (Salt, Sugar 2%)');
});

test('allergen advice after the list is not an ingredient', () => {
  const items = splitIngredients('ROLLED OAT FLAKES ALLERGEN ADVICE: MAY CONTAIN WHEAT, BARLEY.');
  assert.deepStrictEqual(items.map((i) => i.text), ['ROLLED OAT FLAKES']);
  assert.deepStrictEqual(splitIngredients('Peanuts, salt. May contain traces of milk').map((i) => i.text), ['Peanuts', 'salt']);
});

test('text before "Ingredients:" and "no added X" statements are not ingredients', () => {
  const items = splitIngredients('Tastes best toasted, eat within 5 days. Ingredients - Whole Wheat, Water, Salt. NO ADDED PRESERVATIVE');
  assert.strictEqual(items[0].text, 'Whole Wheat');
  assert.ok(!items.some((i) => /preservative/i.test(i.clean)));
});

test('no added sugar: hidden sugars are misleading, sweeteners a half-truth, none verified', () => {
  const syrup = card({ product_name: 'No Added Sugar Cookies', ingredients_text: 'Oats, maltodextrin, jaggery, palm oil' }, 'no_added_sugar');
  assert.strictEqual(syrup.status, 'misleading');
  assert.deepStrictEqual(syrup.reality.map((r) => r.name), ['Maltodextrin', 'Jaggery']);

  const diet = card({ product_name: 'Diet Cola', ingredients_text: 'Carbonated water, acidity regulator (338), sweeteners (951, 950), caffeine' }, 'no_added_sugar');
  assert.strictEqual(diet.status, 'half-truth');
  assert.match(diet.verdict, /Aspartame/);

  const plain = card({ product_name: 'Peanut Butter', labels: 'no-added-sugar', ingredients_text: 'Roasted peanuts, salt' }, 'no_added_sugar');
  assert.strictEqual(plain.status, 'verified');
  assert.strictEqual(plain.source, 'label');
});

test('"No added sugar" printed in the ingredient list is not read as sugar', () => {
  const c = card({ product_name: 'Sugar Free Mints', ingredients_text: 'Sorbitol, peppermint oil. No added sugar.' }, 'no_added_sugar');
  assert.strictEqual(c.status, 'half-truth');
  assert.deepStrictEqual(c.reality.map((r) => r.name), ['Sorbitol']);
});

test('grain claims use ingredient order: refined flour first is a half-truth', () => {
  const c = card({ product_name: 'Oats & Honey Biscuits', ingredients_text: 'Refined wheat flour (maida), sugar, palm oil, rolled oats (5%), honey (1.2%)' }, 'oats');
  assert.strictEqual(c.status, 'half-truth');
  assert.deepStrictEqual(c.reality.map((r) => r.detail), ['Ingredient #1', 'Ingredient #4 · 5%']);

  assert.strictEqual(card({ product_name: 'Masala Oats', ingredients_text: 'Rolled oats (75%), spices, salt' }, 'oats').status, 'verified');
  assert.strictEqual(card({ product_name: 'Multigrain Chips', ingredients_text: 'Refined wheat flour, palmolein, salt' }, 'multigrain').status, 'misleading');
  assert.strictEqual(card({ product_name: 'Ragi Cookies', ingredients_text: 'Wheat flour, sugar, ragi flour (8%), butter' }, 'ragi').status, 'half-truth');
});

test('fruit claims: small fruit share, more sugar than concentrate, declared content', () => {
  const low = card({ product_name: 'Mixed Fruit Drink', ingredients_text: 'Water, sugar, mango pulp (6%), guava pulp (2%), flavour' }, 'real_fruit');
  assert.strictEqual(low.status, 'misleading');
  assert.match(low.verdict, /8%/);

  const concentrate = card({ product_name: 'Orange Fruit Juice', ingredients_text: 'Water, sugar, concentrated orange juice (6.45%)' }, 'real_fruit');
  assert.strictEqual(concentrate.status, 'half-truth');

  const declared = card({ product_name: 'Real Fruit Power', ingredients_text: 'Water, concentrated mixed fruit juice (12%), sugar. This contains 60% mixed fruit juice content.' }, 'real_fruit');
  assert.strictEqual(declared.status, 'verified');

  const flavoured = card({ product_name: 'Made With Real Fruit Candy', ingredients_text: 'Sugar, glucose syrup, mango flavour, colour (INS 110)' }, 'real_fruit');
  assert.strictEqual(flavoured.status, 'misleading');
});

test('protein claims use the nutrition table', () => {
  const sweet = card({ product_name: 'Protein Bar', sugars_100g: '27', proteins_100g: '12', energy_kcal_100g: '400' }, 'protein');
  assert.strictEqual(sweet.status, 'misleading');
  const half = card({ product_name: 'High Protein Peanut Butter', sugars_100g: '5', proteins_100g: '27', energy_kcal_100g: '580' }, 'protein');
  assert.strictEqual(half.status, 'half-truth');
  const source = card({ product_name: 'Moong Dal', labels: 'source-of-proteins', sugars_100g: '1', proteins_100g: '22', energy_kcal_100g: '470' }, 'protein');
  assert.strictEqual(source.status, 'verified');
  assert.strictEqual(cards({ product_name: 'Protein Shake' }).length, 0, 'no nutrition data: no card');
});

test('baked, cholesterol and trans fat claims', () => {
  const baked = card({ product_name: 'Baked Chips', ingredients_text: 'Potato, palmolein oil, salt', saturated_fat_100g: '9' }, 'baked');
  assert.strictEqual(baked.status, 'half-truth');
  assert.deepStrictEqual(baked.reality.map((r) => r.name), ['Palm / Palmolein Oil', 'Saturated fat']);

  const front = cards({ ingredients_text: 'Refined wheat flour, hydrogenated vegetable fat, sugar' }, 'Zero Trans Fat, Cholesterol Free');
  assert.deepStrictEqual(front.map((c) => [c.id, c.status, c.source]),
    [['no_cholesterol', 'half-truth', 'front'], ['no_trans_fat', 'half-truth', 'front']]);

  assert.strictEqual(card({ product_name: 'Cholesterol Free Cookies', ingredients_text: 'Wheat flour, butter, sugar' }, 'no_cholesterol').status, 'misleading');
  assert.strictEqual(card({ product_name: 'Peanut butter', labels: 'no-cholesterol', ingredients_text: 'Peanuts, salt' }, 'no_cholesterol').status, 'verified');
});

test('"no X" claims: preservatives, colours, flavours, palm oil, MSG', () => {
  const pres = card({ product_name: 'Ketchup', labels: 'no-preservatives', ingredients_text: 'Tomato paste, sugar, salt, preservative (INS 211)' }, 'no_preservatives');
  assert.strictEqual(pres.status, 'misleading');
  const bha = card({ product_name: 'Ragi Bites', labels: 'no-preservatives', ingredients_text: 'Ragi, sugar, palm oil, antioxidant (INS 320)' }, 'no_preservatives');
  assert.strictEqual(bha.status, 'half-truth', 'BHA is labelled an antioxidant');
  assert.strictEqual(card({ product_name: 'Rings', labels: 'no-artificial-colors', ingredients_text: 'Corn, palm oil, colour (150d)' }, 'no_artificial_colours').status, 'half-truth');
  assert.strictEqual(card({ product_name: 'Candy', labels: 'no-colorings', ingredients_text: 'Sugar, colour (INS 110)' }, 'no_artificial_colours').status, 'misleading');
  assert.strictEqual(card({ product_name: 'Bar', labels: 'no-artificial-flavors', ingredients_text: 'Sugar, nature identical flavouring substances' }, 'no_artificial_flavours').status, 'half-truth');
  assert.strictEqual(card({ product_name: 'No Palm Oil Cookies', ingredients_text: 'Wheat flour, palmolein, sugar' }, 'no_palm_oil').status, 'misleading');
  assert.strictEqual(card({ product_name: 'Noodles No Added MSG', ingredients_text: 'Wheat flour, salt, flavour enhancer (627, 631)' }, 'no_msg').status, 'half-truth');
});

test('no claims, no ingredients, or a nutrition-table name: no cards', () => {
  assert.deepStrictEqual(cards({ product_name: 'Potato Chips', ingredients_text: 'Potato, oil, salt' }), []);
  assert.deepStrictEqual(cards({ product_name: 'No Added Sugar Juice', ingredients_text: '' }), []);
  assert.deepStrictEqual(cards({ product_name: 'PROTEIN TOTAL FAT pany', proteins_100g: '0', sugars_100g: '12', energy_kcal_100g: '50' }), []);
  assert.deepStrictEqual(cards({ product_name: 'Thums Up', labels: '100-natural', ingredients_text: 'Carbonated water, sugar, caramel colour (150d)' }), []);
});

test('misleading cards come first, verified last', () => {
  const list = cards({ ingredients_text: 'Refined wheat flour, palmolein, sugar, invert syrup' }, 'Multigrain • No Added Sugar • Zero Trans Fat • Cholesterol Free');
  assert.deepStrictEqual(list.map((c) => c.status), ['misleading', 'misleading', 'half-truth', 'verified']);
});
