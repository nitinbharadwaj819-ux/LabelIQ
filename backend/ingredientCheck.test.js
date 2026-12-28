// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { looksLikeIngredients } = require('./ingredientCheck');

const readable = [
  'Edible Common Salt, Potassium Iodate (2mg) and Anticaking Agent (INS 536)',
  'REFINED WHEAT FLOUR, SUGAR, EDIBLE VEGETABLE OIL (PALM), MILK SOLIDS (6%), LIQUID GLUCOSE, RAISING AGENTS [503(ii),500(ii)]',
  'WATER, TOMATO PASTE (28%), SUGAR, IODISED SALT, ACIDITY REGULATOR-E260. Store in a cool and dry place. MRP Rs 99',
  'E170(i),E330,E551,E414',
  'Quick Cooking Brown Rice',
  'Purified water, carbon dioxide.',
  'Paneer',
  'Whey protein, sugar, fat, dietary fibre, cocoa',
  'Kabuli Chana',
  'Glucose (09.49%), Minerals (Calcium Phosphates) and Vitamin D, Glucose based beverage mix. Energy'
];

const unreadable = [
  '',
  'UARE ALLE CAD be nutella FERRERO Da co 2252 336 KALE',
  'LIC.NOR10013022002245 NUFACTURED FOR end ICH NOS0013022002253 10:4047000,34',
  'REDMI NOTE 8 PRO AI QUAD CAMERA TATA SALT contains requisite nomo amount of iodine. is a registered trademark of Tata Sons. CEP IN A COOL AND DRY PLACE ON Nutritional Information per 100 g',
  'Calories 384.02Cal, Totalfat 18.90g, Sodium 140mg, TotalCarbohydrates 38.10g, Protein 15.3g',
  'Energy kcal 523 Protein g 8.1 Carbohydrate g 60.5 (of which sugar) g 57.4 Fat g 29.0',
  '72g Mono unsoturated tarty ads g 19.5g Carbahydrates Of which Sugars Protein Fat Saturated fatty acids Poly unsaturated fatty acids',
  'carbohydrates,protein,fat,energy,dietary fibre',
  'Test',
  'gjkkk',
  'TATATEA EMUN SSL 10 INGRE NET W: 500 g MRP Incl. of all taxes Manufactured'
];

for (const text of readable) test(`readable: ${text.slice(0, 50)}`, () => assert.ok(looksLikeIngredients(text)));
for (const text of unreadable) test(`unreadable: ${text.slice(0, 50) || '(empty)'}`, () => assert.ok(!looksLikeIngredients(text)));
