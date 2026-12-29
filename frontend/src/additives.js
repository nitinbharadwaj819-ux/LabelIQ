// Plain words for the kinds of additive LabelIQ flags (risk_category from the API)
const KINDS = {
  'Hidden Sugar': { tag: 'added sugar', title: 'Added sugar' },
  'Refined Oil / Fat': { tag: 'refined fat', title: 'Refined oil or fat' },
  Preservative: { tag: 'preservative', title: 'Preservatives' },
  'Synthetic Color': { tag: 'synthetic colour', title: 'Synthetic colours' },
  'Flavor Enhancer': { tag: 'flavour enhancer', title: 'Flavour enhancers' },
  'Artificial Sweetener': { tag: 'sweetener', title: 'Artificial sweeteners' },
  'Emulsifier / Additive': { tag: 'emulsifier', title: 'Emulsifiers' }
};

export const kindOf = (category) => KINDS[category] || { tag: 'additive', title: category || 'Other additives' };
