// Decides whether a block of text reads like an ingredient list, so that garbled OCR,
// licence numbers, marketing copy or a nutrition table is shown as "Not graded"
// instead of getting a clean grade because no additives were found in it.

// Words that appear in real ingredient lists. A word counts if it starts with one of these
// (so "oil" covers "oils", "emulsifier" covers "emulsifiers").
const INGREDIENT_STEMS = [
  // staples and grains
  'sugar', 'salt', 'flour', 'wheat', 'maida', 'atta', 'suji', 'sooji', 'rava', 'semolina', 'rice', 'corn', 'maize',
  'oat', 'barley', 'millet', 'ragi', 'jowar', 'bajra', 'bran', 'malt', 'starch', 'gram', 'besan', 'poha', 'grits',
  'flakes', 'crumb', 'bread', 'biscuit', 'noodle', 'pasta', 'dough', 'meal',
  // pulses, nuts, seeds
  'soy', 'soya', 'pea', 'lentil', 'dal', 'chana', 'chickpea', 'moong', 'urad', 'rajma', 'beans', 'peanut', 'groundnut',
  'cashew', 'almond', 'hazelnut', 'walnut', 'pistachio', 'nut', 'sesame', 'seed', 'mustard',
  // dairy, eggs, meat
  'milk', 'butter', 'ghee', 'cream', 'cheese', 'paneer', 'curd', 'dahi', 'whey', 'lactose', 'casein', 'egg',
  'chicken', 'meat', 'fish', 'prawn', 'shrimp', 'mutton',
  // oils and fats
  'oil', 'fat', 'vegetable', 'edible', 'refined', 'hydrogenated', 'interesterified', 'palm', 'sunflower', 'cottonseed',
  'rapeseed', 'canola', 'coconut', 'olive', 'rice bran',
  // fruit, vegetables, spices, herbs
  'fruit', 'juice', 'pulp', 'concentrate', 'puree', 'tomato', 'potato', 'onion', 'garlic', 'ginger', 'chilli', 'chili',
  'pepper', 'turmeric', 'cumin', 'jeera', 'coriander', 'cardamom', 'elaichi', 'cinnamon', 'clove', 'fennel', 'saunf',
  'ajwain', 'asafoetida', 'hing', 'spice', 'masala', 'herb', 'leaf', 'leaves', 'mint', 'basil', 'tulsi', 'amla',
  'lemon', 'lime', 'mango', 'orange', 'apple', 'banana', 'strawberry', 'pineapple', 'guava', 'raisin', 'dates', 'fig',
  'berry', 'vanilla', 'vanillin', 'cocoa', 'chocolate', 'coffee', 'tea', 'chicory', 'honey', 'jaggery', 'cane',
  // sugars and sweeteners
  'glucose', 'dextrose', 'fructose', 'sucrose', 'syrup', 'invert', 'maltodextrin', 'sorbitol', 'mannitol', 'isomalt',
  'sucralose', 'aspartame', 'acesulfame', 'saccharin', 'stevia', 'sweetener',
  // additives and processing words
  'water', 'acid', 'ins', 'emulsifier', 'stabiliser', 'stabilizer', 'thickener', 'preservative', 'antioxidant',
  'regulator', 'agent', 'raising', 'leavening', 'humectant', 'anticaking', 'glazing', 'conditioner', 'improver',
  'enzyme', 'yeast', 'culture', 'flavour', 'flavor', 'colour', 'color', 'natural', 'identical', 'artificial',
  'permitted', 'synthetic', 'added', 'extract', 'powder', 'solids', 'protein', 'gluten', 'fibre', 'fiber', 'vitamin',
  'mineral', 'iron', 'zinc', 'sodium', 'potassium', 'calcium', 'magnesium', 'iodate', 'iodised', 'iodized', 'lecithin',
  'gum', 'pectin', 'gelatin', 'agar', 'carrageenan', 'xanthan', 'guar', 'cellulose', 'glycerol', 'glycerin',
  'citric', 'lactic', 'malic', 'acetic', 'tartaric', 'vinegar', 'phosphate', 'carbonate', 'bicarbonate', 'benzoate',
  'sorbate', 'sulphite', 'metabisulphite', 'nitrite', 'propionate', 'glutamate', 'guanylate', 'inosinate',
  'ribonucleotide', 'msg', 'tbhq', 'caramel', 'seasoning', 'condiment', 'sauce', 'paste', 'ingredients', 'contains',
  'namak', 'rawa', 'cacao'
];

// Packaging, legal and nutrition-table words: rare inside an ingredient list.
const NOT_INGREDIENTS = /\b(?:mrp|manufactured|marketed|mfd|lic(?:ence|ense)?\.?\s*no|fssai|batch|net\s*w(?:t|eight)?|best\s+before|use\s+by|customer\s+care|camera|facebook|www|registered\s+trademark|store\s+in|keep\s+in|cool\s+and\s+dry|per\s+serv(?:e|ing)|serving\s+size|nutrition(?:al)?\s+(?:information|facts|value)|energy|k?cal(?:orie)?s?|carbohydrates?|total\s*fat|taxes|recipe)\b/gi;

// Additive codes written on their own: "E330", "INS 322", "e170(i)"
const ADDITIVE_CODE = /\b(?:ins|e)\s?-?\d{3,4}[a-z]?\b/gi;

// Amounts as written in a nutrition table: "18.9g", "140 mg", "523 kcal"
const NUTRITION_AMOUNT = /\d\s*(?:g|gm|gms|mg|mcg|k?cal|kj)\b/gi;

// The row names of a nutrition table, including some that are ingredient words elsewhere
const NUTRIENTS = /\b(?:carb[a-z]*|proteins?|fat[a-z]*|acids?|(?:(?:mono|poly)\s*-?\s*)?(?:un)?satur[a-z]*|sugars?|cholest[a-z]*|energy|k?cal[a-z]*|sodium|(?:dietary\s+)?fib(?:re|er)s?)\b/gi;

// Nothing but nutrient names: "Carbohydrates, protein, fat, energy, dietary fibre"
function onlyNutrients(text) {
  const names = new Set((text.match(NUTRIENTS) || []).map((word) => word.toLowerCase()));
  const rest = text.replace(NUTRIENTS, ' ').toLowerCase().match(/[a-z]{2,}/g) || [];
  return names.size >= 4 && !rest.some(isIngredientWord);
}

const isIngredientWord = (word) =>
  INGREDIENT_STEMS.some((stem) => word === stem || (stem.length >= 3 && word.startsWith(stem)));

function measure(text) {
  const words = text.toLowerCase().match(/[a-z]{2,}/g) || [];
  const hits = words.filter(isIngredientWord).length;
  return {
    words: words.length,
    hits,
    ratio: words.length ? hits / words.length : 0,
    separators: (text.match(/[,;]/g) || []).length,
    codes: (text.match(ADDITIVE_CODE) || []).length,
    amounts: (text.match(NUTRITION_AMOUNT) || []).length,
    notIngredients: (text.match(NOT_INGREDIENTS) || []).length
  };
}

function looksLikeIngredients(text) {
  if (!text || !text.trim()) return false;
  const m = measure(text);
  const density = m.words ? m.separators / m.words : 0;

  // A nutrition table: nutrition words plus more amounts than a list's occasional "(2 mg)".
  // Herbal lists that give each herb's weight ("Amalaki 86.0g, ...") have no nutrition words.
  if (m.notIngredients >= 1 && m.amounts >= 3 && m.amounts * 2 >= m.hits) return false;
  if (onlyNutrients(text)) return false;
  // A list of additive codes: "E170(i), E330, E551"
  if (m.codes >= 2 && m.separators >= 1) return true;
  // A normal comma-separated list, even with a few packaging words after it
  if (m.hits >= 2 && m.separators >= 3 && density >= 0.08 && m.ratio >= 0.08) return true;
  // A long, tightly separated list of names we don't know, such as Latin herb names
  if (m.hits >= 2 && m.separators >= 10 && density >= 0.25) return true;
  // No list structure and several packaging or nutrition words: label text, not ingredients
  if (m.notIngredients >= 2) return false;
  // One or two foods: "Quick cooking brown rice", "Purified water, carbon dioxide"
  if (m.words <= 8 && m.hits >= 1 && m.notIngredients === 0) return true;
  // Mostly ingredient words, few commas: "Edible common salt, potassium iodate and anticaking agent"
  return m.hits >= 2 && m.ratio >= 0.3;
}

module.exports = { looksLikeIngredients, measure };
