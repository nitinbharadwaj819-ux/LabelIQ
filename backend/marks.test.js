// Run with: npm test
// Where the flagged ingredients are marked in the text people see on the site.
const test = require('node:test');
const assert = require('node:assert');
const db = require('./db');
const { auditIngredientText, markFlagged } = require('./labelAuditor');
const { fromApiResponse } = require('./liveLookup');
const fs = require('node:fs');
const path = require('node:path');
const heroExamples = require('../frontend/src/heroExamples.json');

const marksIn = (text) => markFlagged(text, auditIngredientText(text).flagged_additives);
const wordsIn = (text) => marksIn(text).map((m) => text.slice(m.start, m.end));

const cases = [
  ['Wheat flour, sugar, palm oil, salt', ['sugar', 'palm oil']],
  ['Flavour enhancers (627, 631)', ['627', '631']],
  ['Flavour enhancers INS 627, 631 & 621', ['INS 627', '631', '621']],
  ['Preservatives (E211, E-202)', ['E211', 'E-202']],
  ['Invert sugar syrup, sugar', ['Invert sugar syrup', 'sugar']],
  ['Sugar, wheat flour, sugar', ['Sugar', 'sugar']],
  ['No added sugar, palm oil', ['palm oil']],
  ['Sugar-free gum, aspartame', ['aspartame']],
  ['Colour (102), rice (102 g)', ['102']],
  ['Water, salt, lemon', []]
];
for (const [text, expected] of cases) {
  test(`marks: ${text}`, () => assert.deepStrictEqual(wordsIn(text), expected));
}

test('every mark in the catalog is a flagged ingredient, in order and never overlapping', () => {
  const flagsOf = (id) => db.query('SELECT exact_ingredient, risk_category FROM product_ingredients WHERE product_id = ?', [id]);
  let flagged = 0;
  let marked = 0;
  for (const { product_id: id, ingredients_text: text } of db.query("SELECT product_id, ingredients_text FROM products WHERE ingredients_text != ''", [])) {
    const flags = flagsOf(id);
    const names = new Set(flags.map((f) => f.exact_ingredient));
    const marks = markFlagged(text, flags);
    let at = 0;
    for (const mark of marks) {
      assert.ok(mark.start >= at && mark.end > mark.start && mark.end <= text.length, id);
      assert.ok(names.has(mark.name), `${id}: ${mark.name}`);
      at = mark.end;
    }
    flagged += names.size;
    marked += new Set(marks.map((m) => m.name)).size;
  }
  // The rest come from Open Food Facts' additive codes and aren't written in the list in words we know
  assert.ok(marked / flagged > 0.98, `${marked} of ${flagged}`);
});

test('live lookups are marked too', () => {
  const product = fromApiResponse('8900000000000', { status: 1, product: { product_name: 'Test', lang: 'en', ingredients_text: 'Wheat flour, palm oil, sugar, salt' } });
  assert.deepStrictEqual(product.marks.map((m) => m.category), ['Refined Oil / Fat', 'Hidden Sugar']);
});

for (const example of heroExamples) {
  test(`home page packet matches the catalog: ${example.name}`, () => {
    const product = db.query('SELECT * FROM products WHERE product_id = ?', [example.product_id])[0];
    assert.ok(product, 'this product is no longer in the catalog');
    const report = auditIngredientText(product.ingredients_text);
    assert.strictEqual(example.text, product.ingredients_text);
    assert.strictEqual(example.grade, report.grade);
    assert.strictEqual(example.flag_count, report.total_flagged);
    assert.deepStrictEqual(example.marks, markFlagged(product.ingredients_text, report.flagged_additives));
    assert.ok(fs.existsSync(path.join(__dirname, `../frontend/public/cutouts/${example.product_id}.webp`)));
  });
}
