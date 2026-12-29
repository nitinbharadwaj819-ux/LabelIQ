// Refreshes frontend/src/heroExamples.json, the packets on the home page, from products.csv.
// Run it after off_import.py:  node data-pipeline/hero-examples.js
// To add a packet, add { "product_id", "name" } to the JSON and its picture to
// frontend/public/cutouts/<barcode>.webp, then run this again.
const fs = require('node:fs');
const path = require('node:path');
const db = require('../backend/db');
const { auditIngredientText, markFlagged } = require('../backend/labelAuditor');

const FILE = path.join(__dirname, '../frontend/src/heroExamples.json');

const examples = JSON.parse(fs.readFileSync(FILE, 'utf8')).map(({ product_id, name }) => {
  const [product] = db.query('SELECT ingredients_text FROM products WHERE product_id = ?', [product_id]);
  if (!product) throw new Error(`${name} (${product_id}) is no longer in products.csv`);
  const text = product.ingredients_text;
  const report = auditIngredientText(text);
  return {
    product_id,
    name,
    grade: report.grade,
    flag_count: report.total_flagged,
    text,
    marks: markFlagged(text, report.flagged_additives)
  };
});

fs.writeFileSync(FILE, `${JSON.stringify(examples, null, 2)}\n`);
console.log(`Updated ${examples.length} home page packets`);
