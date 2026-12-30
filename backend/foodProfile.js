// "My food profile": works out which allergens and avoidable ingredients a product has, so
// the site can warn people about the ones they picked.
//
// A missed allergen is worse than a false alarm, so when the wording is unclear these rules
// flag it, and a product without an ingredient list is "can't check", never "fits".
const { findNegation, expandCodeLists, code, PALM_OIL, SUGAR_GROUP } = require('./labelAuditor');
const { SUGAR_WORDS } = require('./claimCheck');

const words = (source) => new RegExp(String.raw`\b(?:${source})\b`, 'gi');
// The same words, unless one of `before` comes directly in front ("coconut" milk, "cocoa" butter)
const wordsNotAfter = (before, source) => new RegExp(String.raw`(?<!\b(?:${before})[\s-]*)\b(?:${source})\b`, 'gi');

const PLANT = 'coconut|soy|soya|soyabean|soybean|almond|oat|oats|rice|cashew|hemp|nut|plant|plant[\\s-]based|vegetable|vegan';

// `name` matches the display names used for Open Food Facts allergen tags (db.js)
const ALLERGENS = [
    { key: 'milk', name: 'Milk', patterns: [
        wordsNotAfter(PLANT, String.raw`milk\w*|curds?|dahi|yogh?o?urts?|cheeses?|cream`),
        wordsNotAfter(String.raw`cocoa|cacao|coco|shea|kokum|mango|peanut|ground\s?nut|${PLANT}`, 'butter'),
        wordsNotAfter('vegetable|vanaspati|vegan', 'ghee'),
        wordsNotAfter('non|vegan', 'dairy'),
        words(String.raw`butter\s?(?:milk|fat|oil)|whey|caseins?|caseinates?|lact(?:ose|albumin)|paneer|khoya|khoa|mawa|malai|chh?ena|rabri|lassi`)
    ] },
    { key: 'gluten', name: 'Gluten', patterns: [
        wordsNotAfter('buck', String.raw`wheat\w*`),
        wordsNotAfter('rice|jowar|ragi|bajra|makki|maize|corn|singhara|rajgira|besan', 'atta'),
        wordsNotAfter('rice|idli|ragi|corn|maize|jowar|bajra', String.raw`ra[vw]a|semolina`),
        words(String.raw`gluten|maida|refined\s+flour|white\s+flour|s(?:oo|u)ji|barley|rye|malt|malted|spelt|oats?|oatmeal|durum|triticale|bul[gh]+ur|couscous|dalia|seitan|bread\s*crumbs?|rusks?`)
    ] },
    { key: 'soy', name: 'Soy', patterns: [words(String.raw`soy\w*|soja|tofu|edamame|tempeh|miso`)] },
    { key: 'nuts', name: 'Tree nuts', patterns: [
        words(String.raw`almonds?|badams?|cashews?|cashew\s?nuts?|kaju|walnuts?|akhrot|pista|pistachios?|hazel\s?nuts?|pecans?|macadamias?|tree\s?nuts?|praline|marzipan`),
        wordsNotAfter('pea|ground|coco|shea|cola|kola|betel|areca|tiger|soy|soya|corn|dough|water\\s?chest', 'nuts?')
    ] },
    { key: 'peanuts', name: 'Peanuts', patterns: [words(String.raw`pea\s?nuts?|ground\s?nuts?|moong\s?phali|mungfali|arachis`)] },
    { key: 'sesame', name: 'Sesame', patterns: [words('sesam(?:e|um)?|gingelly|tahini|til')] },
    { key: 'mustard', name: 'Mustard', patterns: [words('mustard|sarson|rai')] },
    { key: 'sulphites', name: 'Sulphites', patterns: [
        /\b\w*sul(?:ph|f)ites?\b|\bsul(?:ph|f)ur\s+dioxide\b/gi,
        new RegExp(code('22[0-8]'), 'gi')
    ] },
    { key: 'eggs', name: 'Eggs', patterns: [words(String.raw`eggs?|egg\s*(?:white|yolk)s?|albumen|ovalbumin`)] },
    { key: 'fish', name: 'Fish', patterns: [words(String.raw`fish|anchov(?:y|ies)|tuna|salmon|sardines?|mackerel|cod`)] },
    { key: 'crustaceans', name: 'Crustaceans', patterns: [words('prawns?|shrimps?|crabs?|lobsters?|krill|crayfish|crustaceans?|shellfish')] },
    { key: 'molluscs', name: 'Molluscs', patterns: [words('molluscs?|mollusks?|squids?|oysters?|clams?|mussels?|octopus|scallops?')] },
    { key: 'celery', name: 'Celery', patterns: [words('celery|celeriac')] },
    { key: 'lupin', name: 'Lupin', patterns: [words('lupins?|lupine')] }
];

// Ingredients the grader already tracks, picked out by its categories
const INGREDIENTS = [
    { key: 'added-sugar', name: 'Added sugar', has: (f) => f.risk_category === SUGAR_GROUP },
    { key: 'palm-oil', name: 'Palm oil', has: (f) => f.exact_ingredient === PALM_OIL },
    { key: 'sweeteners', name: 'Artificial sweeteners', has: (f) => f.risk_category === 'Artificial Sweetener' },
    { key: 'colours', name: 'Synthetic colours', has: (f) => f.risk_category === 'Synthetic Color' },
    { key: 'preservatives', name: 'Preservatives', has: (f) => f.risk_category === 'Preservative' },
    { key: 'flavour-enhancers', name: 'Flavour enhancers', has: (f) => f.risk_category === 'Flavor Enhancer' }
];

const PROFILE_KEYS = new Set([...ALLERGENS, ...INGREDIENTS].map((o) => o.key));

// "May contain nuts", "Traces of milk", "Made in a facility that also processes soya": the
// statement runs to the end of its sentence, or to a "Contains ..." that starts a new one.
const MAY_CONTAIN = new RegExp(
    String.raw`(?:\b(?:may|might|can)\s+(?:also\s+)?contains?\b|\btraces?\b(?:\s+(?:of|amounts?)\b|\s*:)`
    + String.raw`|\b(?:in|on)\s+(?:an?\s+|the\s+|shared\s+)?(?:facility|plant|equipment|machinery)\s+(?:that|which|where)\b`
    + String.raw`|\b(?:manufactured|processed|produced|made|packed|packaged|prepared)\s+(?:in|on|at)\s+(?:an?\s+|the\s+|our\s+)?(?:same\s+|shared\s+|common\s+)?(?:facility|plant|factory|unit|premises|equipment|machinery|line)\b)`
    + String.raw`(?:(?!\.\s|\.$|\n|(?<!\b(?:products?|that|which|also|items?)\s)\bcontains?\b|\bingredients?\s*:)[\s\S])*`,
    'gi'
);

// "Artificial (cream)" or "cashew flavouring" names a taste, so it is only a "may contain".
// "Flavouring (milk)" is how real allergens are declared, so that still counts.
const FLAVOUR_BEFORE = /\bartificial[\s\-–(:]*$/i;
const FLAVOUR_AFTER = /^\s*(?:(?!(?:and|with|added|natural|nature|artificial|contains?)\b)[a-z]+\s+)?flavou?r/i;
// "(Vanilla, milky cocoa) flavouring substances": one of the flavours listed in a bracket. It
// still counts as "contains", but a real ingredient is a better reason to show.
const IN_FLAVOUR_LIST = /^[^()[\]{}]*[)\]}]\s*(?:[a-z]+\s+)?flavou?r/i;

// Every wording that names this allergen. "Gluten-free" and "no milk" don't count.
function findWords(text, patterns) {
    const found = [];
    for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) {
            const end = match.index + match[0].length;
            const before = text.slice(Math.max(0, match.index - 200), match.index);
            const after = text.slice(end, end + 200);
            if (findNegation(before, match[0], after)) continue;
            const number = match[0].match(/\b22[0-8]\b/); // a sulphite code, maybe inside a long bracket
            found.push({
                word: number ? `INS ${number[0]}` : match[0].replace(/\s+/g, ' ').trim().toLowerCase(),
                flavour: FLAVOUR_BEFORE.test(before) || FLAVOUR_AFTER.test(after),
                flavourList: IN_FLAVOUR_LIST.test(after)
            });
        }
    }
    return found;
}

// Ingredients that are usually made from an allergen when the label doesn't say what they are
// made from: a "may contain", so nobody is told the product fits.
const USUALLY = [
    {
        key: 'soy',
        pattern: new RegExp(String.raw`\blecithins?\b|${code('322')}`, 'i'),
        unless: /\bsunflower\s+lecithin/i,
        found: 'lecithin (INS 322), often made from soya'
    },
    {
        key: 'gluten',
        pattern: /(?<!\b(?:rice|millet|corn|gram|besan)\s+)\b(?:noodles?|macaroni|spaghetti|vermicelli|semoule|biscuits?|cookies?|bread(?!\s+spread)|pasta(?!\s+sauces?))\b/i,
        unless: /\b(?:gluten[\s-]+free|no[\s-]+gluten)\b/i,
        found: 'noodles, pasta, bread or biscuit, usually made from wheat'
    }
];

// text: the ingredient list. flags: from auditIngredientText. The product adds:
//   allergens: names already listed on Open Food Facts ("Milk, Soy")
//   product_name, category, labels: a safety net for lists that are missing or cut short, so
//   "Garlic peanut chutney" still warns about peanuts when its list doesn't mention them.
// Returns { contains: { milk: 'milk solids' }, may_contain: { nuts: 'nuts' } }: option key ->
// the wording it was found in ('' when only Open Food Facts lists it).
function profileFacts(text, flags = [], product = {}) {
    const contains = {};
    const mayContain = {};
    // Scanned text often has stray accents ("Älmond", "glutén")
    const full = expandCodeLists(String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));
    const advice = (full.match(MAY_CONTAIN) || []).join('\n');
    const list = full.replace(MAY_CONTAIN, ' . ');
    const taggedNames = new Set(String(product.allergens || '').split(', '));
    const productName = String(product.product_name || '');

    for (const { key, name, patterns } of ALLERGENS) {
        const found = findWords(list, patterns);
        const named = found.filter((f) => !f.flavour);
        const real = named.find((f) => !f.flavourList) || named[0];
        const maybe = findWords(advice, patterns)[0];
        if (real) contains[key] = real.word;
        else if (maybe) mayContain[key] = maybe.word;
        else if (taggedNames.has(name)) contains[key] = '';
        else if (found.length) mayContain[key] = `${found[0].word} flavouring`;
        else {
            const inName = findWords(productName, patterns)[0];
            if (inName) mayContain[key] = `${inName.word} in the product name`;
        }
    }
    const everything = [list, productName, product.category].join(' . ');
    const exceptions = `${everything} . ${product.labels || ''}`;
    for (const { key, pattern, unless, found } of USUALLY) {
        if (!Object.hasOwn(contains, key) && !Object.hasOwn(mayContain, key) && pattern.test(everything) && !unless.test(exceptions)) {
            mayContain[key] = found;
        }
    }
    for (const { key, has } of INGREDIENTS) {
        const found = [...new Set(flags.filter(has).map((f) => f.exact_ingredient))];
        if (found.length) contains[key] = found.join(', ');
    }
    // Jaggery, honey and syrups are added sugar too, though the grade doesn't track them
    if (!contains['added-sugar']) {
        const sugar = findWords(list, [new RegExp(SUGAR_WORDS.source, 'gi')])[0];
        if (sugar) contains['added-sugar'] = sugar.word;
    }
    return { contains, may_contain: mayContain };
}

const allergenNames = (found) => ALLERGENS.filter((a) => Object.hasOwn(found, a.key)).map((a) => a.name).join(', ');

// True only when the product could be checked and has nothing on the avoid list
function fitsProfile(facts, hasIngredients, avoid) {
    return Boolean(hasIngredients)
        && avoid.every((key) => !Object.hasOwn(facts.contains, key) && !Object.hasOwn(facts.may_contain, key));
}

module.exports = { profileFacts, fitsProfile, allergenNames, PROFILE_KEYS, ALLERGENS, INGREDIENTS };
