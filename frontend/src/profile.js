// "My food profile": what the visitor avoids, kept only on this device.
// Keys must match backend/foodProfile.js (checked by backend/foodProfile.test.js).
export const PROFILE_GROUPS = [
  {
    title: 'Allergens',
    options: [
      { key: 'milk', label: 'Milk', hint: 'also ghee, butter, cheese, whey' },
      { key: 'gluten', label: 'Gluten', hint: 'wheat, maida, barley, oats' },
      { key: 'soy', label: 'Soy', hint: 'also lecithin' },
      { key: 'nuts', label: 'Tree nuts', hint: 'almond, cashew, walnut…' },
      { key: 'peanuts', label: 'Peanuts', hint: 'groundnut' },
      { key: 'sesame', label: 'Sesame', hint: 'til' },
      { key: 'mustard', label: 'Mustard' },
      { key: 'sulphites', label: 'Sulphites', hint: 'INS 220–228' },
      { key: 'eggs', label: 'Eggs' },
      { key: 'fish', label: 'Fish' },
      { key: 'crustaceans', label: 'Crustaceans', hint: 'prawn, crab' },
      { key: 'molluscs', label: 'Molluscs', hint: 'squid, oyster' },
      { key: 'celery', label: 'Celery' },
      { key: 'lupin', label: 'Lupin' }
    ]
  },
  {
    title: 'Ingredients I avoid',
    options: [
      { key: 'added-sugar', label: 'Added sugar', hint: 'also jaggery, honey, syrups' },
      { key: 'palm-oil', label: 'Palm oil' },
      { key: 'sweeteners', label: 'Artificial sweeteners' },
      { key: 'colours', label: 'Synthetic colours' },
      { key: 'preservatives', label: 'Preservatives' },
      { key: 'flavour-enhancers', label: 'Flavour enhancers', hint: 'MSG, INS 627, 631' }
    ]
  }
];

const OPTIONS = PROFILE_GROUPS.flatMap((group) => group.options);
const STORAGE_KEY = 'lq-profile';

export function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? OPTIONS.map((o) => o.key).filter((key) => saved.includes(key)) : [];
  } catch {
    return [];
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // private browsing: the profile still works for this visit
  }
}

// Compares a product (or a label scan) with the profile. null when the profile is empty.
// status: 'avoid' | 'may' | 'unknown' (nothing to check it against) | 'fits'
export function matchProfile(product, profile, hasIngredients) {
  if (!product || profile.length === 0) return null;
  const picked = OPTIONS.filter((o) => profile.includes(o.key));
  const foundIn = (found) => picked
    .filter((o) => found && Object.prototype.hasOwnProperty.call(found, o.key))
    .map((o) => ({ key: o.key, name: o.label.toLowerCase(), found: found[o.key] }));
  const contains = foundIn(product.contains);
  const may = foundIn(product.may_contain);
  const checked = Boolean(hasIngredients && product.contains);
  const status = contains.length ? 'avoid' : may.length ? 'may' : checked ? 'fits' : 'unknown';
  return { status, contains, may, checked };
}
