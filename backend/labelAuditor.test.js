// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { auditIngredientText } = require('./labelAuditor');

const cases = [
  ['No added colours contains MSG', ['MSG']],
  ['No added MSG', []],
  ['No MSG Palm Oil', ['Palm']],
  ['No added sugar, palm oil, salt', ['Palm']],
  ['No added colours, sugar or MSG', []],
  ['No sugar, MSG or tartrazine', []],
  ['Without preservatives and MSG', []],
  ['Does not contain any added sugar', []],
  ['Sugar-free gum, Aspartame', ['Aspartame']],
  ['Sugar free, Palm oil', ['Palm']],
  ['Wheat flour, invert sugar syrup', ['Invert']],
  ['Invert sugar syrup, sugar', ['Invert', 'Refined']],
  ['High fructose corn syrup', ['Liquid']],
  ['Flavour enhancers (627, 631)', ['Disodium G', 'Disodium I']],
  ['Flavour enhancers INS 627, 631 & 621', ['MSG', 'Disodium G', 'Disodium I']],
  ['Colour INS 102, 110 g wheat', ['Tartrazine']],
  ['No sugar. Contains sugar', ['Refined']],
  ['Edible vegetable oil (palm, sunflower)', ['Palm']],
  ['Wheat, salt, water', []],

  // Palm oil written in other ways
  ['Wheat flour, vegetable oil (palm), salt', ['Palm']],
  ['Sugar, palm fat, salt', ['Refined', 'Palm']],
  ['Sugar, Palm Kernel Oil, cocoa', ['Refined', 'Palm']],
  ['Vegetable fats (palm, shea), hazelnuts', ['Palm']],
  ['Hydrogenated vegetable fat (palm), cocoa', ['Palm', 'Hydrogenated']],
  ['REFINED PALM OIL, EDIBLE VEGETABLE OILS (PALMI', ['Palm']],
  ['Hydrogenated vegetable oil & palm lein oil', ['Palm', 'Hydrogenated']],
  ['Vitamin A (palmitate), retinyl palmitate', []],
  ['Palm sugar, rice flour', ['Refined']],
  ['Palm oil free', []],
  ['No palm oil, wheat flour', []],
  ['Edible vegetable oil (Palmol, cotton seed)', ['Palm']],

  // Quantities in brackets are not additive codes
  ['Milk (211 kcal per serve)', []],
  ['Sugar (102 g), wheat', ['Refined']],
  ['Toned milk (102%), colour (102)', ['Tartrazine']],
  ['Preservative (211), acidity regulator (330)', ['Sodium Benzoate']],

  // Newly tracked additives
  ['Flavour enhancer (INS 635)', ['Disodium Ribonucleotides']],
  ['Colours (INS 122, 124, 133)', ['Carmoisine', 'Ponceau', 'Brilliant Blue']],
  ['Preservative (223), sodium nitrite, calcium propionate', ['Sodium Metabisulphite', 'Sodium Nitrite', 'Calcium Propionate']],
  ['Sweetener (saccharin)', ['Saccharin']],
  ['Contains sulphite', []],

  // Spelling variants
  ['Emulsifier (mono & diglycerides)', ['Mono']],
  ['MONO AND DI-GLYCERIDES', ['Mono']],
  ['Mono - and di-glycerides of fatty acids', ['Mono']],
  ['Esters of mono and diglycerides', []],
  ['Partially hydrogenated edible vegetable oils', ['Hydrogenated']],
  ['HYDROGENATED OILS, hydrogenated soya oil', ['Hydrogenated']],
  ['Hydrogented edible vegetable fat', ['Hydrogenated']],
  ['Interesterified vegetable fat', ['Hydrogenated']],
  ['Non-hydrogenated vegetable oil (palm)', ['Palm']],
  ['No hydrogenated fats', []]
];

for (const [text, expected] of cases) {
  test(text, () => {
    const names = auditIngredientText(text).flagged_additives.map((f) => f.exact_ingredient);
    assert.strictEqual(names.length, expected.length, `got: ${names.join(' | ')}`);
    expected.forEach((e) => assert.ok(names.some((n) => n.startsWith(e)), `missing ${e}, got: ${names.join(' | ')}`));
  });
}

test('added sugars count once towards the grade', () => {
  const report = auditIngredientText('Sugar, liquid glucose, invert sugar syrup, dextrose, maltodextrin, wheat flour');
  assert.strictEqual(report.total_flagged, 5);
  assert.strictEqual(report.additive_score, 1);
  assert.strictEqual(report.grade, 'B');
  assert.strictEqual(report.label, '5 flagged ingredients');
});

test('sugar plus other additives', () => {
  const report = auditIngredientText('Sugar, glucose syrup, palm oil, INS 621, INS 102');
  assert.strictEqual(report.additive_score, 4);
  assert.strictEqual(report.grade, 'D');
});
