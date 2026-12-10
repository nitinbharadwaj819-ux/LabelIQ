// Read-only product data: the pipeline's CSV files, loaded into in-memory SQLite at startup.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data-pipeline');

// CSV parser that handles quoted fields containing commas, quotes and newlines
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"' && text[i + 1] === '"') {
                field += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (ch !== '\r') {
            field += ch;
        }
    }
    if (field || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows.slice(1); // drop the header row
}

const readRows = (file) => parseCsv(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));

const database = new DatabaseSync(':memory:');
const products = readRows('mysql_products.csv');
const ingredients = readRows('mysql_product_ingredients.csv');

database.exec(`
    CREATE TABLE products (product_id TEXT PRIMARY KEY, product_name TEXT, brand TEXT, category TEXT);
    CREATE TABLE product_ingredients (product_id TEXT, risk_category TEXT, exact_ingredient TEXT);
    CREATE INDEX idx_pi_product ON product_ingredients (product_id);
    BEGIN;
`);
const addProduct = database.prepare('INSERT INTO products VALUES (?, ?, ?, ?)');
const addIngredient = database.prepare('INSERT INTO product_ingredients VALUES (?, ?, ?)');
products.forEach((r) => addProduct.run(...r));
ingredients.forEach((r) => addIngredient.run(...r));
database.exec('COMMIT');
console.log(`Loaded ${products.length} products and ${ingredients.length} flagged ingredients.`);

function query(sql, params = []) {
    return database.prepare(sql).all(...params);
}

module.exports = { query };
