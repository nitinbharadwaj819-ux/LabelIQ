// "My basket": what the visitor scanned or added, kept only on this device. Products taken out
// of the basket stay in the list as "scanned before" until the history is cleared.
const STORAGE_KEY = 'lq-basket';
export const MAX_BASKET = 40; // the same limit as /api/basket
const MAX_KEPT = 100;

const isEntry = (entry) => Boolean(entry) && /^\d{1,20}$/.test(entry.product_id);

export function loadBasket() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(isEntry).slice(0, MAX_KEPT) : [];
  } catch {
    return [];
  }
}

export function saveBasket(entries) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // private browsing: the basket still works for this visit
  }
}

export const inBasket = (entries) => entries.filter((entry) => entry.in_basket);

// The parts of a product worth keeping. The page asks the API for the current ones, but a product
// looked up live on Open Food Facts may no longer be known there.
const keep = (product) => ({
  product_id: String(product.product_id),
  product_name: product.product_name,
  brand: product.brand,
  photo_url: product.photo_url,
  image_url: product.image_url,
  has_ingredients: product.has_ingredients ?? (product.ingredients_text ? 1 : 0),
  risk_count: Number(product.risk_count ?? product.additive_score) || 0,
  high: product.high || product.nutrition?.high || []
});

const move = (entries, id, in_basket) =>
  entries.map((entry) => (entry.product_id === String(id) ? { ...entry, in_basket } : entry));

// Newest first. When the basket is full, the product is only remembered as scanned.
export function addProduct(entries, product) {
  const entry = keep(product);
  const others = entries.filter((e) => e.product_id !== entry.product_id);
  return [{ ...entry, in_basket: inBasket(others).length < MAX_BASKET }, ...others].slice(0, MAX_KEPT);
}

export const takeOut = (entries, id) => move(entries, id, false);
export const putBack = (entries, id) => (inBasket(entries).length < MAX_BASKET ? move(entries, id, true) : entries);
export const emptyBasket = (entries) => entries.map((entry) => ({ ...entry, in_basket: false }));
export const forgetHistory = (entries) => inBasket(entries);

// The swap takes the old product's place in the list
export function swapProduct(entries, oldId, product) {
  const swap = { ...keep(product), in_basket: true };
  return takeOut(entries.filter((e) => e.product_id !== swap.product_id), oldId)
    .flatMap((entry) => (entry.product_id === String(oldId) ? [swap, entry] : [entry]));
}

// One grade for the lot: the average number of tracked additives, rounded, to look up on the
// product scale. Products without an ingredient list are left out. null when none has one.
export function basketScore(items) {
  const graded = items.filter((item) => Number(item.has_ingredients) === 1);
  if (graded.length === 0) return null;
  const average = graded.reduce((sum, item) => sum + (Number(item.risk_count) || 0), 0) / graded.length;
  return { score: Math.round(average), average, graded: graded.length };
}
