// Ingredient lists that visitors photograph for products without one, kept between restarts.
// With DATABASE_URL set they go to Postgres. Without it they go to a file, which is fine on a
// computer but not on Render's free plan: its disk is wiped on every restart.
//
// A list: { product_id, product_name, ingredients_text, details, edit_key, added_at }
//   details   what Open Food Facts knew about a barcode outside the catalog (or null)
//   edit_key  hash of a random key kept on the device that added it, so only it can correct the list
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_FILE = path.join(__dirname, '..', 'data', 'added-lists.json');

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

// Both stores: all() returns every list; save(list) returns false, changing nothing, when
// another device has already added one for that barcode.
function memoryStore(lists = [], onChange = () => {}) {
    const byId = new Map(lists.map((list) => [list.product_id, list]));
    return {
        all: async () => [...byId.values()],
        save: async (list) => {
            const existing = byId.get(list.product_id);
            if (existing && existing.edit_key !== list.edit_key) return false;
            const next = new Map(byId).set(list.product_id, list);
            onChange([...next.values()]); // if this fails, the list isn't kept in memory either
            byId.set(list.product_id, list);
            return true;
        }
    };
}

function fileStore(file) {
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
    return memoryStore(saved, (lists) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(lists, null, 2));
        fs.renameSync(`${file}.tmp`, file); // never leaves a half-written file
    });
}

function postgresStore(connectionString) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 15000 });
    pool.on('error', (error) => console.error('Database connection lost:', error.message));
    let ready = null;
    const connect = () => {
        ready ||= pool.query(`CREATE TABLE IF NOT EXISTS added_lists (
            product_id TEXT PRIMARY KEY,
            product_name TEXT NOT NULL,
            ingredients_text TEXT NOT NULL,
            details JSONB,
            edit_key TEXT NOT NULL,
            added_at TIMESTAMPTZ NOT NULL
        )`).catch((error) => {
            ready = null; // try again next time
            throw error;
        });
        return ready;
    };
    return {
        all: async () => {
            await connect();
            return (await pool.query('SELECT * FROM added_lists ORDER BY added_at')).rows;
        },
        save: async (list) => {
            await connect();
            const { rowCount } = await pool.query(
                `INSERT INTO added_lists (product_id, product_name, ingredients_text, details, edit_key, added_at)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (product_id) DO UPDATE SET product_name = excluded.product_name,
                     ingredients_text = excluded.ingredients_text, details = excluded.details, added_at = excluded.added_at
                 WHERE added_lists.edit_key = excluded.edit_key`,
                [list.product_id, list.product_name, list.ingredients_text,
                    list.details && JSON.stringify(list.details), list.edit_key, list.added_at]
            );
            return rowCount === 1;
        },
        close: () => pool.end()
    };
}

function openStore(env = process.env) {
    if (env.LABELIQ_OFFLINE === '1') return memoryStore(); // tests
    if (env.DATABASE_URL) return postgresStore(env.DATABASE_URL);
    if (env.RENDER) console.warn('DATABASE_URL is not set: ingredient lists added by visitors are lost on every restart.');
    return fileStore(DEFAULT_FILE);
}

module.exports = { openStore, memoryStore, fileStore, postgresStore, hashKey };
