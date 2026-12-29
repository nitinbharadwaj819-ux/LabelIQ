import axios from 'axios';

// Render's free plan sleeps when idle; the first request can take up to ~50 s.
export const REQUEST_TIMEOUT_MS = 70000;

export const SORTS = [
  { key: 'flagged', label: 'Most flagged first' },
  { key: 'fewest', label: 'Fewest additives first' },
  { key: 'nutri', label: 'Best Nutri-Score first' },
  { key: 'name', label: 'Name, A to Z' }
];

// One page of products from /api/search, starting at `offset`
export async function fetchProducts(params, offset = 0, signal) {
  const res = await axios.get('/api/search', {
    params: { ...params, ...(offset ? { offset } : {}) },
    timeout: REQUEST_TIMEOUT_MS,
    signal
  });
  const items = Array.isArray(res.data) ? res.data : [];
  return { items, total: Number(res.headers['x-total-count']) || offset + items.length };
}
