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
  ['Wheat, salt, water', []]
];

for (const [text, expected] of cases) {
  test(text, () => {
    const names = auditIngredientText(text).flagged_additives.map((f) => f.exact_ingredient);
    assert.strictEqual(names.length, expected.length, `got: ${names.join(' | ')}`);
    expected.forEach((e) => assert.ok(names.some((n) => n.startsWith(e)), `missing ${e}, got: ${names.join(' | ')}`));
  });
}
