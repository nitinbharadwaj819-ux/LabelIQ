// Used by the search filter "No palm oil" (server.js)
const PALM_OIL = 'Palm / Palmolein Oil';

// A number in an ingredient list is only an additive code when it isn't a quantity:
// "(211 kcal per serve)" and "sugar (102 g)" are not INS 211 / INS 102.
const NOT_A_QUANTITY = String.raw`(?!\s*(?:(?:k?cal|kj|k?g|mg|mcg|µg|ml|l)\b|%))`;

// Matches "INS 211", "E211", "E-211" and a code inside brackets: "Preservative (211)", "(627, 631)"
function code(number) {
  const n = `${number}\\b${NOT_A_QUANTITY}`;
  return String.raw`(?:\bins|\be)[\s-]*` + n + String.raw`|\([^)]*\b` + n + String.raw`[^)]*\)`;
}

function rule(name, category, names, number, note) {
  const parts = [names, number && code(number)].filter(Boolean);
  return { name, category, pattern: new RegExp(parts.join('|'), 'i'), note, names, number };
}

const ADDITIVE_RULES = [
  // Hidden Sugars
  { name: 'Maltodextrin', category: 'Hidden Sugar', pattern: /\bmaltodextrin\b/i, note: 'High-glycemic starch derivative that spikes blood sugar rapidly.' },
  { name: 'Liquid Glucose / Glucose Syrup', category: 'Hidden Sugar', pattern: /\b(?:liquid\s+glucose|glucose\s+syrup|corn\s+syrup|high\s+fructose\s+corn\s+syrup|hfcs)\b/i, note: 'Concentrated refined sweetener.' },
  { name: 'Invert Sugar Syrup', category: 'Hidden Sugar', pattern: /\binvert(?:ed)?\s+(?:sugar(?:\s+syrup)?|syrup)\b/i, note: 'Processed liquid sweetener used to retain moisture and sweetness.' },
  { name: 'Dextrose', category: 'Hidden Sugar', pattern: /\bdextrose\b/i, note: 'Simple sugar chemically identical to glucose.' },
  { name: 'Refined Sugar / Sucrose', category: 'Hidden Sugar', pattern: /\b(?:refined\s+sugar|sugar|sucrose|fructose)\b/i, note: 'Added simple sugar.' },

  // Refined & Palm Oils
  // "palm" as an oil or fat: "palm oil", "palmolein", "palm kernel oil", "vegetable fat (palm)",
  // "(sunflower, palm)", plus common label misspellings ("palm lein", "palmolien", "palmol", "(PALMI").
  // Not "palmitate" (a vitamin form) and not palm sugar or jaggery. The sugar rules run first
  // and blank out the words they match, so "palm sugar" arrives here as "palm _____".
  { name: PALM_OIL, category: 'Refined Oil / Fat', pattern: /\bpalm(?:o?lein|olien|ol|i)?\b(?!\s+(?:sugar|jaggery|nectar|candy|_))(?:\s+kernel)?(?:\s+(?:oil|fat|olein|lein|stearin|fruit)s?\b)?/i, note: 'High in saturated fat; widely used in Indian packaged snacks.' },
  // Any hydrogenated or interesterified oil or fat, however it is spelled out, but not "non-hydrogenated"
  // and not the sweetener "hydrogenated starch hydrolysate".
  { name: 'Hydrogenated / Interesterified Fat', category: 'Refined Oil / Fat', pattern: /(?<!\bnon[\s-]?)\b(?:partially\s+)?(?:hydrogen(?:at|t)?ed|interesterified)\b(?!\s+(?:starch|glucose|maltose))/i, note: 'Chemically modified fat associated with cardiovascular risk.' },

  // Preservatives & Synthetic Antioxidants (FSSAI INS Codes)
  rule('Sodium Benzoate (INS 211)', 'Preservative', String.raw`\bsodium\s+benzoate\b`, '211', 'Synthetic preservative common in sauces, juices, and pickles.'),
  rule('Potassium Sorbate (INS 202)', 'Preservative', String.raw`\bpotassium\s+sorbate\b`, '202', 'Chemical mold inhibitor used in baked goods and spreads.'),
  rule('Sodium Metabisulphite (INS 223)', 'Preservative', String.raw`\bsodium\s+meta[\s-]?bisul(?:ph|f)ite\b`, '223', 'Sulphite preservative used in biscuit dough and dried fruit; can trigger asthma in sensitive people.'),
  rule('Sodium Nitrite (INS 250)', 'Preservative', String.raw`\bsodium\s+nitrite\b`, '250', 'Curing preservative in processed meats; forms nitrosamines when cooked at high heat.'),
  rule('Calcium Propionate (INS 282)', 'Preservative', String.raw`\bcalcium\s+propionate\b`, '282', 'Mould inhibitor used in packaged bread and cakes.'),
  rule('BHA (INS 320)', 'Preservative', String.raw`\b(?:bha|butylated\s+hydroxy\s*anisole)\b`, '320', 'Synthetic antioxidant used to stop snack oils from going rancid.'),
  rule('BHT (INS 321)', 'Preservative', String.raw`\b(?:bht|butylated\s+hydroxy\s*toluene)\b`, '321', 'Synthetic antioxidant preservative.'),
  rule('TBHQ (INS 319)', 'Preservative', String.raw`\b(?:tbhq|tertiary\s+butyl\s+hydroquinone)\b`, '319', 'Synthetic preservative frequently used in fried snacks and instant noodles.'),

  // Synthetic Colors
  rule('Tartrazine (INS 102)', 'Synthetic Color', String.raw`\btartrazine\b`, '102', 'Synthetic yellow dye used in namkeen, drinks, and sweets.'),
  rule('Sunset Yellow (INS 110)', 'Synthetic Color', String.raw`\bsunset\s+yellow\b`, '110', 'Synthetic orange-yellow food dye.'),
  rule('Carmoisine (INS 122)', 'Synthetic Color', String.raw`\b(?:carmoisine|azorubine)\b`, '122', 'Synthetic red dye common in Indian sweets, jams, and biscuit creams.'),
  rule('Ponceau 4R (INS 124)', 'Synthetic Color', String.raw`\bponceau(?:\s+4r)?\b`, '124', 'Synthetic red dye; one of the colours linked to hyperactivity in children.'),
  rule('Allura Red (INS 129)', 'Synthetic Color', String.raw`\ballura\s+red\b`, '129', 'Synthetic red food coloring.'),
  rule('Brilliant Blue (INS 133)', 'Synthetic Color', String.raw`\bbrilliant\s+blue\b`, '133', 'Synthetic blue dye used in sweets, drinks, and icings.'),
  rule('Caramel Color (INS 150d)', 'Synthetic Color', String.raw`\bcaramel\s+colou?r\b`, '150[a-d]?', 'Artificial brown coloring used in colas and baked goods.'),

  // Flavor Enhancers
  rule('MSG (INS 621)', 'Flavor Enhancer', String.raw`\b(?:monosodium\s+glutamate|msg)\b`, '621', 'Savory flavor enhancer common in masala seasonings.'),
  rule('Disodium Guanylate (INS 627)', 'Flavor Enhancer', String.raw`\bdisodium\s+guanylate\b`, '627', 'Umami flavor booster often paired with INS 631 in chips and noodles.'),
  rule('Disodium Inosinate (INS 631)', 'Flavor Enhancer', String.raw`\bdisodium\s+inosinate\b`, '631', 'Savory flavor enhancer frequently used in Indian snack seasonings.'),
  rule('Disodium Ribonucleotides (INS 635)', 'Flavor Enhancer', String.raw`\b(?:disodium\s+5['’]?[\s-]*)?ribonucleotides?\b`, '635', 'Blend of INS 627 and 631 used to boost savoury flavour in chips, noodles, and soups.'),

  // Artificial Sweeteners
  rule('Acesulfame K (INS 950)', 'Artificial Sweetener', String.raw`\bacesulfame\b`, '950', 'Synthetic zero-calorie sweetener.'),
  rule('Aspartame (INS 951)', 'Artificial Sweetener', String.raw`\baspartame\b`, '951', 'Artificial sweetener common in sugar-free gums and drinks.'),
  rule('Saccharin (INS 954)', 'Artificial Sweetener', String.raw`\bsaccharin(?:e)?\b`, '954', 'The oldest artificial sweetener; common in sugar-free drinks and table-top sweeteners.'),
  rule('Sucralose (INS 955)', 'Artificial Sweetener', String.raw`\bsucralose\b`, '955', 'Chlorinated artificial sweetener.'),

  // Emulsifiers
  // "mono and diglycerides", "mono & di-glycerides", "mono- and diglycerides", "MONO D DI GLYCERIDES",
  // but not "esters of mono and diglycerides", which is a different emulsifier (INS 472).
  rule('Mono & Diglycerides (INS 471)', 'Emulsifier / Additive', String.raw`(?<!\besters\s+of\s+)\bmono[\s-]*(?:(?:and|&|d)[\s-]*)?di[\s-]*glycerides?\b`, '471', 'Ultra-processed emulsifier used in biscuits, bread, and ice cream.'),
  rule('Polyglycerol Polyricinoleate (INS 476)', 'Emulsifier / Additive', String.raw`\bpgpr\b`, '476', 'Synthetic chocolate emulsifier used to cut cocoa butter costs.')
];

// Absence claims: "no added sugar", "without preservatives", "does not contain MSG"
const NEG = String.raw`\b(?:no|zero|without|free\s+(?:of|from)|devoid\s+of|(?:does|do)(?:\s+not|n['’]?t)\s+(?:contain|have|use)|0\s*%)\s+`;
const ADJ = String.raw`(?:(?:any|added|artificial|synthetic|chemical|refined|extra|other)\s+)*`;
// 1-3 words that are not the start of a new statement
const WORD = String.raw`(?!(?:contains?|containing|with|made|has|have|is|are|but|and|or)\b)[\w-]+`;
const ITEM = `${WORD}(?:\\s+${WORD}){0,2}`;

// Text leading up to an ingredient. A comma only continues the claim when the
// list ends in "or": "no added sugar, palm oil, salt" lists palm oil and salt
// as real ingredients, but "no colours, sugar or MSG" negates all three.
const NEGATED = new RegExp(`${NEG}${ADJ}(?:${ITEM}\\s+(?:and|or)\\s+${ADJ})*$`, 'i');
const NEGATED_LIST = new RegExp(`${NEG}${ADJ}(?:${ITEM}\\s*(?:,\\s*(?:or\\s+)?|\\s(?:and|or)\\s+)${ADJ})+$`, 'i');
const OR_FOLLOWS = new RegExp(`^(?:\\s*,\\s*${ITEM})*\\s*,?\\s+or\\b`, 'i');

// Returns the claim text (e.g. "no added sugar") if this ingredient is declared absent
function findNegation(before, matched, after) {
  const suffix = after.match(/^[\s-]*(?:free|less)\b/i);
  if (suffix) return matched + suffix[0];

  const simple = before.match(NEGATED);
  if (simple) return simple[0] + matched;

  const list = before.match(NEGATED_LIST);
  if (list && (/\bor\b/i.test(list[0]) || OR_FOLLOWS.test(after))) return list[0] + matched;
  return null;
}

// "INS 627, 631 & 319" -> "INS 627, INS 631, INS 319"
function expandCodeLists(text) {
  return text.replace(/\b(?:ins|e)[\s-]*\d{3,4}[a-z]?(?:(?:\s*[,&/]\s*|\s+and\s+)\d{3,4}[a-z]?\b(?!\s*(?:g|mg|ml|kcal|%)))+/gi, (list) =>
    list.match(/\d{3,4}[a-z]?/gi).map((code) => `INS ${code}`).join(', ')
  );
}

// All added sugars together count once towards the grade: "sugar, glucose syrup, dextrose"
// is one thing to know (it has added sugar), not three additives. Each is still listed.
const SUGAR_GROUP = 'Hidden Sugar';
function additiveScore(flags) {
  return new Set(flags.map((f) => (f.risk_category === SUGAR_GROUP ? SUGAR_GROUP : f.exact_ingredient))).size;
}

// score: from additiveScore. flagCount: how many flagged ingredients to mention in the label.
function getSafetyGrade(score, flagCount = score) {
  const label = flagCount === 0
    ? 'No tracked additives found'
    : `${flagCount} flagged ingredient${flagCount === 1 ? '' : 's'}`;
  if (score === 0) return { grade: 'A', label };
  if (score === 1) return { grade: 'B', label };
  if (score === 2) return { grade: 'C', label };
  if (score <= 4) return { grade: 'D', label };
  return { grade: 'F', label };
}

function auditIngredientText(rawText) {
  let text = expandCodeLists(rawText);
  const flagged = [];
  const ignoredClaims = new Set();

  for (const rule of ADDITIVE_RULES) {
    let found = false;
    for (const match of text.matchAll(new RegExp(rule.pattern.source, 'gi'))) {
      const end = match.index + match[0].length;
      const claim = findNegation(text.slice(Math.max(0, match.index - 200), match.index), match[0], text.slice(end, end + 200));
      if (claim) ignoredClaims.add(claim.replace(/\s+/g, ' ').trim());
      else found = true;

      // Blank out matched words so "invert sugar syrup" is not also counted as "sugar".
      // Bracketed matches stay: "(627, 631)" holds several additives.
      if (!match[0].includes('(')) {
        text = text.slice(0, match.index) + '_'.repeat(match[0].length) + text.slice(end);
      }
    }
    if (found) {
      flagged.push({ exact_ingredient: rule.name, risk_category: rule.category, note: rule.note });
    }
  }

  const score = additiveScore(flagged);
  const gradeInfo = getSafetyGrade(score, flagged.length);
  return {
    grade: gradeInfo.grade,
    label: gradeInfo.label,
    additive_score: score,
    total_flagged: flagged.length,
    risk_categories_count: new Set(flagged.map((item) => item.risk_category)).size,
    flagged_additives: flagged,
    ignored_negation_claims: [...ignoredClaims]
  };
}

// Where the flagged ingredients are in the text as printed, so the app can mark them in place:
// [{ start, end, name, category }], in reading order. `flags` is what the audit found.
// The audit rewrites "INS 627, 631" and matches whole brackets like "(627, 631)"; here each
// code is found on its own ("INS 627", then "631") so only that code is marked.
function markFlagged(rawText, flags) {
  const flagged = new Set(flags.map((f) => f.exact_ingredient));
  let text = String(rawText || '');
  const marks = [];
  for (const rule of ADDITIVE_RULES) {
    const source = rule.number
      ? String.raw`${rule.names}|\b(?:(?:ins|e)[\s-]*)?${rule.number}\b${NOT_A_QUANTITY}`
      : rule.pattern.source;
    for (const match of text.matchAll(new RegExp(source, 'gi'))) {
      const start = match.index;
      const end = start + match[0].length;
      const negated = findNegation(text.slice(Math.max(0, start - 200), start), match[0], text.slice(end, end + 200));
      if (!negated && flagged.has(rule.name)) {
        marks.push({ start, end, name: rule.name, category: rule.category });
      }
      // As in the audit: "invert sugar syrup" is not also "sugar"
      text = text.slice(0, start) + '_'.repeat(match[0].length) + text.slice(end);
    }
  }
  return marks.sort((a, b) => a.start - b.start);
}

module.exports = {
  auditIngredientText, markFlagged, getSafetyGrade, additiveScore, ADDITIVE_RULES, PALM_OIL, SUGAR_GROUP,
  findNegation, expandCodeLists, code // also used by foodProfile.js
};
