// Sugar in teaspoons and high / medium / low levels. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { nutritionLevels, packSize } = require('./nutrition');
const { fromApiResponse } = require('./liveLookup');

const food = (fields) => nutritionLevels({ product_name: 'Biscuit', category: 'Biscuits', quantity: '', ...fields });
const drink = (fields) => nutritionLevels({ product_name: 'Cola', category: 'Colas', quantity: '', ...fields });
const level = (result, nutrient) => result[nutrient].level;

test('sugar is given in teaspoons per 100 g, and for the whole pack', () => {
  const { sugar } = food({ sugars_100g: '37.5', quantity: '60 g' });
  assert.strictEqual(sugar.teaspoons, 9.4);
  assert.deepStrictEqual(sugar.pack, { size: 60, unit: 'g', teaspoons: 5.6 });
});

test('drinks are measured by the 250 ml glass', () => {
  const result = drink({ sugars_100g: '10.6', quantity: '330 ml' });
  assert.strictEqual(result.drink, true);
  assert.strictEqual(result.sugar.teaspoons, 6.6);
  assert.strictEqual(result.sugar.pack.teaspoons, 8.7);
  assert.deepStrictEqual(result.high, ['sugar']); // 26.5 g in a glass, though under 11.25 g in 100 ml
});

test('a level is high only above its limit', () => {
  assert.strictEqual(level(food({ sugars_100g: '22.5' }), 'sugar'), 'medium');
  assert.strictEqual(level(food({ sugars_100g: '22.6' }), 'sugar'), 'high');
  assert.strictEqual(level(food({ sugars_100g: '5' }), 'sugar'), 'low');
  assert.strictEqual(level(food({ saturated_fat_100g: '5' }), 'saturated_fat'), 'medium');
  assert.strictEqual(level(food({ saturated_fat_100g: '5.1' }), 'saturated_fat'), 'high');
  assert.strictEqual(level(food({ salt_100g: '1.5' }), 'salt'), 'medium');
  assert.strictEqual(level(food({ salt_100g: '1.51' }), 'salt'), 'high');
  assert.strictEqual(level(drink({ sugars_100g: '5.4' }), 'sugar'), 'medium'); // 13.5 g in a glass
  assert.strictEqual(level(drink({ sugars_100g: '5.5' }), 'sugar'), 'high');
});

test('"high" lists everything the product is high in', () => {
  assert.deepStrictEqual(food({ sugars_100g: '40', saturated_fat_100g: '12', salt_100g: '2' }).high, ['sugar', 'saturated fat', 'salt']);
  assert.deepStrictEqual(food({ sugars_100g: '4' }).high, []);
});

test('missing figures are left out, never shown as low', () => {
  assert.strictEqual(food({}), null);
  const result = food({ sugars_100g: '', saturated_fat_100g: '6', salt_100g: undefined });
  assert.deepStrictEqual(Object.keys(result).sort(), ['drink', 'high', 'saturated_fat']);
});

test('figures that cannot be right are left out', () => {
  assert.strictEqual(food({ sugars_100g: '50', energy_kcal_100g: '4' }), null, 'more energy in the sugar than in the food');
  assert.strictEqual(food({ sugars_100g: '60', proteins_100g: '50' }), null, 'more than 100 g in 100 g');
  assert.strictEqual(food({ sugars_100g: '0', saturated_fat_100g: '0', energy_kcal_100g: '0' }), null, 'zero in everything');
  assert.strictEqual(food({ salt_100g: '76.2' }), null, 'a chocolate that is mostly salt');
  assert.strictEqual(level(nutritionLevels({ product_name: 'Chaat Masala', category: 'Groceries', quantity: '', salt_100g: '50' }), 'salt'), 'high');
  assert.strictEqual(drink({ sugars_100g: '13', salt_100g: '1' }).salt, undefined, 'a salty mango drink');
});

test('a figure of 0 is not believed when the ingredient list says otherwise', () => {
  const listed = [{ risk_category: 'Hidden Sugar', exact_ingredient: 'Refined Sugar / Sucrose' }];
  assert.strictEqual(food({ sugars_100g: '0', salt_100g: '0.4', hidden_ingredients: listed }).sugar, undefined);
  assert.strictEqual(food({ sugars_100g: '10', salt_100g: '0', ingredients_text: 'Wheat flour, sugar, salt' }).salt, undefined);
  assert.strictEqual(level(food({ sugars_100g: '10', salt_100g: '0', ingredients_text: 'Dates' }), 'salt'), 'low');
});

test('water and diet drinks can be zero in everything', () => {
  for (const [product_name, category] of [['Bisleri', 'Waters'], ['Diet Coke', 'Diet cola soft drink']]) {
    const result = nutritionLevels({ product_name, category, quantity: '1 l', sugars_100g: '0', energy_kcal_100g: '0' });
    assert.strictEqual(result.sugar.amount, 0, product_name);
  }
});

test('powders, syrups, oils and ice cream are not drinks', () => {
  const isDrink = (product_name, category, quantity = '') => nutritionLevels({ product_name, category, quantity, sugars_100g: '10' }).drink;
  for (const [name, category, quantity] of [
    ['Boost', 'Instant chocolate powders'], ['Badam drink mix', 'Almond based drinks'], ['Hershey’s', 'Chocolate syrup'],
    ['Coconut oil', 'Coconut oils', '500 ml'], ['Kulfi', 'Ice cream', '60 ml'], ['Dairy Milk', 'Milk chocolates']
  ]) assert.strictEqual(isDrink(name, category, quantity), false, name);
  for (const [name, category, quantity] of [
    ['Frooti', 'Sweetened beverages', '150ml'], ['Santra', 'Orange juices from concentrate', '1L'], ['Taaza', 'Whole milks', '1L'], ['Life', '', '250ml']
  ]) assert.strictEqual(isDrink(name, category, quantity), true, name);
});

test('pack sizes are read as printed', () => {
  assert.deepStrictEqual(packSize('4 x 50 g'), { size: 200, unit: 'g' });
  assert.deepStrictEqual(packSize('1.5L'), { size: 1500, unit: 'ml' });
  assert.deepStrictEqual(packSize('33 cl'), { size: 330, unit: 'ml' });
  for (const text of ['', '5', 'Amul', '6 pcs', 'constructor', undefined]) assert.strictEqual(packSize(text), null, String(text));
});

test('live lookups get the same levels', () => {
  const product = fromApiResponse('8900000000001', {
    status: 1,
    product: { product_name: 'Cream Biscuit', categories_tags: ['en:biscuits'], nutriments: { sugars_100g: 38, 'saturated-fat_100g': 9, salt_100g: 0.55, 'energy-kcal_100g': 490 } }
  });
  assert.deepStrictEqual(product.nutrition.high, ['sugar', 'saturated fat']);
  assert.strictEqual(product.nutrition.salt.amount, 0.55);
});

test('"How we grade" states the limits the code uses', () => {
  const page = fs.readFileSync(path.join(__dirname, '../frontend/src/HowWeGrade.js'), 'utf8').replace(/\s+/g, ' ');
  for (const text of ['more than 22.5 g of sugar, 5 g of saturated fat or 1.5 g of salt in 100 g',
    'more than 11.25 g of sugar, 2.5 g of saturated fat or 0.75 g of salt in 100 ml',
    'more than 13.5 g, 3 g or 0.9 g in a 250 ml glass', '4 g each']) assert.ok(page.includes(text), text);
});
