// Used by the search filter "No palm oil" (server.js)
const PALM_OIL = 'Palm / Palmolein Oil';

const ADDITIVE_RULES = [
  // Hidden Sugars
  { name: 'Maltodextrin', category: 'Hidden Sugar', pattern: /\bmaltodextrin\b/i, note: 'High-glycemic starch derivative that spikes blood sugar rapidly.' },
  { name: 'Liquid Glucose / Glucose Syrup', category: 'Hidden Sugar', pattern: /\b(?:liquid\s+glucose|glucose\s+syrup|corn\s+syrup|high\s+fructose\s+corn\s+syrup|hfcs)\b/i, note: 'Concentrated refined sweetener.' },
  { name: 'Invert Sugar Syrup', category: 'Hidden Sugar', pattern: /\binvert(?:ed)?\s+(?:sugar(?:\s+syrup)?|syrup)\b/i, note: 'Processed liquid sweetener used to retain moisture and sweetness.' },
  { name: 'Dextrose', category: 'Hidden Sugar', pattern: /\bdextrose\b/i, note: 'Simple sugar chemically identical to glucose.' },
  { name: 'Refined Sugar / Sucrose', category: 'Hidden Sugar', pattern: /\b(?:refined\s+sugar|sugar|sucrose|fructose)\b/i, note: 'Added simple sugar.' },

  // Refined & Palm Oils
  { name: PALM_OIL, category: 'Refined Oil / Fat', pattern: /\b(?:palm\s+oil|palmolein|edible\s+vegetable\s+oil\s*\(palm)/i, note: 'High in saturated fat; widely used in Indian packaged snacks.' },
  { name: 'Hydrogenated / Interesterified Fat', category: 'Refined Oil / Fat', pattern: /\b(?:hydrogenated|interesterified)\s+(?:vegetable\s+)?(?:oil|fat)\b/i, note: 'Chemically modified fat associated with cardiovascular risk.' },

  // Preservatives & Synthetic Antioxidants (FSSAI INS Codes)
  { name: 'Sodium Benzoate (INS 211)', category: 'Preservative', pattern: /\bsodium\s+benzoate\b|(?:\bins|\be)[\s-]*211\b|\([^)]*\b211\b[^)]*\)/i, note: 'Synthetic preservative common in sauces, juices, and pickles.' },
  { name: 'Potassium Sorbate (INS 202)', category: 'Preservative', pattern: /\bpotassium\s+sorbate\b|(?:\bins|\be)[\s-]*202\b|\([^)]*\b202\b[^)]*\)/i, note: 'Chemical mold inhibitor used in baked goods and spreads.' },
  { name: 'BHA (INS 320)', category: 'Preservative', pattern: /\b(?:bha|butylated\s+hydroxy\s*anisole)\b|(?:\bins|\be)[\s-]*320\b|\([^)]*\b320\b[^)]*\)/i, note: 'Synthetic antioxidant used to stop snack oils from going rancid.' },
  { name: 'BHT (INS 321)', category: 'Preservative', pattern: /\b(?:bht|butylated\s+hydroxy\s*toluene)\b|(?:\bins|\be)[\s-]*321\b|\([^)]*\b321\b[^)]*\)/i, note: 'Synthetic antioxidant preservative.' },
  { name: 'TBHQ (INS 319)', category: 'Preservative', pattern: /\b(?:tbhq|tertiary\s+butyl\s+hydroquinone)\b|(?:\bins|\be)[\s-]*319\b|\([^)]*\b319\b[^)]*\)/i, note: 'Synthetic preservative frequently used in fried snacks and instant noodles.' },

  // Synthetic Colors
  { name: 'Tartrazine (INS 102)', category: 'Synthetic Color', pattern: /\btartrazine\b|(?:\bins|\be)[\s-]*102\b|\([^)]*\b102\b[^)]*\)/i, note: 'Synthetic yellow dye used in namkeen, drinks, and sweets.' },
  { name: 'Sunset Yellow (INS 110)', category: 'Synthetic Color', pattern: /\bsunset\s+yellow\b|(?:\bins|\be)[\s-]*110\b|\([^)]*\b110\b[^)]*\)/i, note: 'Synthetic orange-yellow food dye.' },
  { name: 'Allura Red (INS 129)', category: 'Synthetic Color', pattern: /\ballura\s+red\b|(?:\bins|\be)[\s-]*129\b|\([^)]*\b129\b[^)]*\)/i, note: 'Synthetic red food coloring.' },
  { name: 'Caramel Color (INS 150d)', category: 'Synthetic Color', pattern: /\bcaramel\s+colou?r\b|(?:\bins|\be)[\s-]*150[a-d]?\b|\([^)]*\b150[a-d]?\b[^)]*\)/i, note: 'Artificial brown coloring used in colas and baked goods.' },

  // Flavor Enhancers
  { name: 'MSG (INS 621)', category: 'Flavor Enhancer', pattern: /\b(?:monosodium\s+glutamate|msg)\b|(?:\bins|\be)[\s-]*621\b|\([^)]*\b621\b[^)]*\)/i, note: 'Savory flavor enhancer common in masala seasonings.' },
  { name: 'Disodium Guanylate (INS 627)', category: 'Flavor Enhancer', pattern: /\bdisodium\s+guanylate\b|(?:\bins|\be)[\s-]*627\b|\([^)]*\b627\b[^)]*\)/i, note: 'Umami flavor booster often paired with INS 631 in chips and noodles.' },
  { name: 'Disodium Inosinate (INS 631)', category: 'Flavor Enhancer', pattern: /\bdisodium\s+inosinate\b|(?:\bins|\be)[\s-]*631\b|\([^)]*\b631\b[^)]*\)/i, note: 'Savory flavor enhancer frequently used in Indian snack seasonings.' },

  // Artificial Sweeteners
  { name: 'Acesulfame K (INS 950)', category: 'Artificial Sweetener', pattern: /\bacesulfame\b|(?:\bins|\be)[\s-]*950\b|\([^)]*\b950\b[^)]*\)/i, note: 'Synthetic zero-calorie sweetener.' },
  { name: 'Aspartame (INS 951)', category: 'Artificial Sweetener', pattern: /\baspartame\b|(?:\bins|\be)[\s-]*951\b|\([^)]*\b951\b[^)]*\)/i, note: 'Artificial sweetener common in sugar-free gums and drinks.' },
  { name: 'Sucralose (INS 955)', category: 'Artificial Sweetener', pattern: /\bsucralose\b|(?:\bins|\be)[\s-]*955\b|\([^)]*\b955\b[^)]*\)/i, note: 'Chlorinated artificial sweetener.' },

  // Emulsifiers
  { name: 'Mono & Diglycerides (INS 471)', category: 'Emulsifier / Additive', pattern: /\bmono[\s-]*and[\s-]*diglycerides\b|(?:\bins|\be)[\s-]*471\b|\([^)]*\b471\b[^)]*\)/i, note: 'Ultra-processed emulsifier used in biscuits, bread, and ice cream.' },
  { name: 'Polyglycerol Polyricinoleate (INS 476)', category: 'Emulsifier / Additive', pattern: /\bpgpr\b|(?:\bins|\be)[\s-]*476\b|\([^)]*\b476\b[^)]*\)/i, note: 'Synthetic chocolate emulsifier used to cut cocoa butter costs.' }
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

function getSafetyGrade(count) {
  if (count === 0) return { grade: 'A', label: 'No tracked additives found' };
  const label = `${count} additive${count === 1 ? '' : 's'} found`;
  if (count === 1) return { grade: 'B', label };
  if (count === 2) return { grade: 'C', label };
  if (count <= 4) return { grade: 'D', label };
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

  const gradeInfo = getSafetyGrade(flagged.length);
  return {
    grade: gradeInfo.grade,
    label: gradeInfo.label,
    total_flagged: flagged.length,
    risk_categories_count: new Set(flagged.map((item) => item.risk_category)).size,
    flagged_additives: flagged,
    ignored_negation_claims: [...ignoredClaims]
  };
}

module.exports = { auditIngredientText, getSafetyGrade, ADDITIVE_RULES, PALM_OIL };
