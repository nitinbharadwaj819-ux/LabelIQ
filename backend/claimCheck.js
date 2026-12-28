// "Claim vs. Reality": checks front-of-pack promises ("No added sugar", "Multigrain",
// "High protein") against the ingredient list and the nutrition table.
//
// Claims are read only from the product name, its Open Food Facts labels and any
// front-of-pack text the user scans. The evidence is read only from the ingredient
// list and per-100 g nutrition, with "no added X" statements removed first, so
// "No palm oil" printed in an ingredient list is never taken as palm oil.
//
// Each check returns a card, or null when the evidence doesn't settle it either way:
//   { id, claim, source, status: 'misleading' | 'half-truth' | 'verified', reality: [{ name, detail }], verdict }
const { ADDITIVE_RULES, PALM_OIL } = require('./labelAuditor');

const HYDROGENATED = 'Hydrogenated / Interesterified Fat';
const CARAMEL = 'Caramel Color (INS 150d)';
const ANTIOXIDANTS = ['BHA (INS 320)', 'BHT (INS 321)', 'TBHQ (INS 319)'];
const STATUS_ORDER = { misleading: 0, 'half-truth': 1, verified: 2 };

// ---------- Ingredient list -> top-level items with position and percentage ----------

// "No added preservative", "free from palm oil", "sugar-free": statements, not ingredients
const NEGATION = /\b(?:no|not|without|free\s+from|zero|0\s*%)[\s-]+(?:added\s+|artificial\s+|synthetic\s+)?[a-z]+(?:[\s-]+(?:oil|sugars?|colou?rs?|flavou?rs?|preservatives?|fats?|syrup))?|\b[a-z]+[\s-]+free\b/gi;

// "Oats (40%)", "Oats 40%", "Mango Pulp (10,7 %)" -> 40 / 10.7. Percentages inside a
// sub-list ("Seasoning (Salt, Sugar 2%)") belong to the sub-ingredient, so they are skipped.
function topLevelPercent(text) {
    const m = text.match(/^[^([]*?(\d+(?:[.,]\d+)?)\s*%/) || text.match(/\(\s*(\d+(?:[.,]\d+)?)\s*%\s*\)/);
    return m ? Number(m[1].replace(',', '.')) : null;
}

// "Ingredients: Oats (40%), Sugar, Emulsifier (INS 322)." ->
// [{ text: 'Oats (40%)', clean: 'Oats (40%)', position: 1, percent: 40 }, ...]
function splitIngredients(text) {
    const body = String(text || '')
        .replace(/^[\s\S]{0,300}?\bingredients?\s*[:\-–]\s*/i, '') // "Tastes best toasted. Ingredients - ..."
        // Allergen statements are not ingredients: "Contains: milk", "Allergen advice: may contain wheat"
        .replace(/\b(?:contains?\s*:|allergen\s+(?:advice|information|declaration|info)\b|may\s+contains?\b)[\s\S]*$/i, '');
    const items = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
        // A full stop ends an item unless it is a decimal point ("1.5%")
        const isStop = ch === '.' && !(/\d/.test(body[i - 1] || '') && /\d/.test(body[i + 1] || ''));
        if (depth === 0 && (ch === ',' || ch === ';' || isStop)) {
            items.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    items.push(current);
    return items
        .map((t) => t.replace(/\s+/g, ' ').trim())
        .filter((t) => /[a-z]/i.test(t))
        .map((t, i) => ({ text: t, clean: t.replace(NEGATION, ' '), position: i + 1, percent: topLevelPercent(t) }))
        .filter((it) => /[a-z]{3}/i.test(it.clean));
}

const first = (items) => items[0];
const find = (items, re) => items.find((it) => re.test(it.clean)) || null;
const findAll = (items, re) => items.filter((it) => re.test(it.clean));

function short(text, max = 60) {
    const t = text.replace(/\s*[:-]\s*$/, '');
    return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

function where(item) {
    return `Ingredient #${item.position}${item.percent != null ? ` · ${item.percent}%` : ''}`;
}

// "Concentrated Orange Juice (6.45%)" -> name "Concentrated Orange Juice", detail "Ingredient #3 · 6.45%"
const evidence = (item) => ({
    name: short(item.percent != null ? item.text.replace(/\s*\(\s*\d+(?:[.,]\d+)?\s*%\s*\)/, '') : item.text),
    detail: where(item)
});

// Evidence in the order it appears on the label
const position = (r) => Number((r.detail.match(/#(\d+)/) || [])[1] || Infinity);
const byPosition = (list) => list.map((r, i) => [r, i]).sort((a, b) => position(a[0]) - position(b[0]) || a[1] - b[1]).map(([r]) => r);

// Plain names for verdict sentences
const plainName = (flagName) => ({ [PALM_OIL]: 'palm oil', [HYDROGENATED]: 'hydrogenated fat' })[flagName] || flagName;

// Evidence for a word found inside an ingredient: "Maltitol — inside ingredient #2 (Dark compound)"
function matchEvidence(item, re) {
    const word = item.clean.match(re)[0].trim();
    const startsWith = item.clean.trim().toLowerCase().startsWith(word.toLowerCase());
    return {
        name: capital(word),
        detail: startsWith ? where(item) : `Inside ingredient #${item.position} (${short(item.text.split(/[([]/)[0].trim(), 30)})`
    };
}

const ruleFor = (flag) => ADDITIVE_RULES.find((r) => r.name === flag.exact_ingredient);

// Where in the list did the auditor find each flag? ("Listed as an INS code" if it came from an additive tag)
function flagEvidence(flags, items) {
    return byPosition(flags.map((flag) => {
        const rule = ruleFor(flag);
        const item = rule ? find(items, rule.pattern) : null;
        return { name: flag.exact_ingredient, detail: item ? where(item) : 'Listed as an INS code' };
    }));
}

// Flags plus extra words the auditor doesn't track (jaggery, maltitol...), without repeating
// an ingredient that a flag already covers
function flagsAndMatches(flags, items, re) {
    const reality = flagEvidence(flags, items);
    if (!re) return reality;
    const patterns = flags.map(ruleFor).filter(Boolean).map((r) => r.pattern);
    for (const it of findAll(items, re)) {
        if (patterns.some((p) => p.test(it.clean))) continue;
        const ev = matchEvidence(it, re);
        if (!reality.some((r) => r.name.toLowerCase() === ev.name.toLowerCase())) reality.push(ev);
    }
    return byPosition(reality);
}

function names(list) {
    const unique = [...new Set(list)];
    return unique.length <= 1 ? unique.join('') : `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
}

// ---------- Nutrition ----------

function nutrition(product) {
    const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
    return {
        sugars: num(product.sugars_100g),
        proteins: num(product.proteins_100g),
        saturatedFat: num(product.saturated_fat_100g),
        kcal: num(product.energy_kcal_100g)
    };
}

// ---------- Claim rules ----------

const SUGAR_WORDS = /\b(?:jaggery|gur|khandsari|honey|molasses|treacle|agave|(?:date|maple|rice|malt|fruit|golden|cane)\s+syrup|malt\s+extract|(?:fruit\s+)?juice\s+concentrate|concentrated\s+(?:[a-z]+\s+)?juice|brown\s+sugar|cane\s+sugar|coconut\s+sugar|palm\s+sugar|maltose|glucose)\b/i;
// "Sweeteners" on its own counts too: some labels don't say which ones
const SWEETENERS = /\b(?:maltitol|sorbitol|isomalt|xylitol|erythritol|lactitol|mannitol|stevia|steviol(?:\s+glycosides?)?|neotame|sweeteners?)\b/i;

const FINGER_MILLET = String.raw`ragi|finger\s+millet|puffed\s+finger|nachni|nachani|mandua`;
const GRAINS = {
    oats: { label: 'Oats', plural: true, re: /\boat(?:s|meal|\s+flakes|\s+flour|\s+bran)?\b/i },
    ragi: { label: 'Ragi', plural: false, re: new RegExp(String.raw`\b(?:${FINGER_MILLET})\b`, 'i') },
    millet: { label: 'Millets', plural: true, re: new RegExp(String.raw`\b(?:millets?|${FINGER_MILLET}|jowar|bajra|sorghum|foxtail|kodo|kutki|barnyard|proso|samai)\b`, 'i') },
    wholeWheat: { label: 'Whole wheat', plural: false, re: /\b(?:whole\s*wheat|wholemeal|whole\s+grain\s+wheat|atta)\b/i },
    multigrain: {
        label: 'Whole grains',
        plural: true,
        re: new RegExp(String.raw`\b(?:oats?|${FINGER_MILLET}|millets?|jowar|bajra|sorghum|barley|whole\s*wheat|wholemeal|atta|quinoa|buckwheat|brown\s+rice|maize|corn|soy(?:a|bean)?|flax|chana|gram|besan|multi[\s-]?grain\s+(?:mix|flour|atta))\b`, 'i')
    }
};
const REFINED_FLOUR = /\b(?:maida|refined\s+(?:wheat\s+)?flour|refined\s+wheat|white\s+flour)\b/i;

function grainCheck(grainKey) {
    return ({ items }) => {
        if (!items.length) return null;
        const grain = GRAINS[grainKey];
        const lower = grain.label.toLowerCase();
        const grainItem = find(items, grain.re);
        const refined = items.find((it) => REFINED_FLOUR.test(it.clean) && !GRAINS.wholeWheat.re.test(it.clean));

        if (!grainItem) {
            return {
                status: 'misleading',
                reality: [evidence(refined || first(items))],
                verdict: `${grain.label} ${grain.plural ? 'don’t' : 'doesn’t'} appear anywhere in the ingredient list.`
            };
        }
        if (refined && refined.position < grainItem.position) {
            return {
                status: 'half-truth',
                reality: [evidence(refined), evidence(grainItem)],
                verdict: `Ingredients are listed by weight, so there is more refined flour (#${refined.position}) than ${lower} (#${grainItem.position}).`
            };
        }
        if (grainItem.percent != null && grainItem.percent < 15 && grainItem.position !== 1) {
            return {
                status: 'half-truth',
                reality: [evidence(first(items)), evidence(grainItem)],
                verdict: `${grain.label} ${grain.plural ? 'make' : 'makes'} up only ${grainItem.percent}% of the product.`
            };
        }
        if (grainItem.position === 1 || (grainItem.percent != null && grainItem.percent >= 50)) {
            return {
                status: 'verified',
                reality: [evidence(grainItem)],
                verdict: `${grain.label} ${grain.plural ? 'are' : 'is'} the main ingredient.`
            };
        }
        if (!GRAINS.multigrain.re.test(first(items).clean)) {
            return {
                status: 'half-truth',
                reality: [evidence(first(items)), evidence(grainItem)],
                verdict: `Ingredients are listed by weight, so there is more ${short(first(items).text, 30).toLowerCase()} (#1) than ${lower} (#${grainItem.position}).`
            };
        }
        return null;
    };
}

// "No preservatives", "No artificial sweeteners"...: misleading if the list has any of them
function noFlagCheck({ categories = [], ruleNames = [], itemPattern = null, kind, cleanVerdict }) {
    return ({ items, flags }) => {
        if (!items.length) return null;
        const hits = flags.filter((f) => categories.includes(f.risk_category) || ruleNames.includes(f.exact_ingredient));
        const reality = flagsAndMatches(hits, items, itemPattern);
        if (!reality.length) return { status: 'verified', reality: [], verdict: cleanVerdict };
        const [one, many] = kind || [];
        return {
            status: 'misleading',
            reality,
            verdict: `The ingredient list has ${names(reality.map((r) => r.name))}${one ? `, ${reality.length > 1 ? `which are ${many}` : `which is ${one}`}` : ''}.`
        };
    };
}

const FRUIT = /\b(?:fruits?|pulp|puree|purée|juice|concentrate|apples?|mangoe?s?|oranges?|guavas?|pineapples?|grapes?|litchis?|lychees?|pomegranates?|anar|strawberr(?:y|ies)|bananas?|berr(?:y|ies)|cranberr(?:y|ies)|blueberr(?:y|ies)|peach(?:es)?|pears?|apricots?|cherr(?:y|ies)|kiwis?|papayas?|amla|jamun|raisins?|dates?|figs?)\b/i;
const FLAVOUR = /\bflavou?r(?:ing|s)?\b/i;

const CLAIMS = [
    {
        id: 'no_added_sugar',
        text: /\b(?:no\s+added\s+sugars?|sugar[\s-]*free|zero\s+(?:added\s+)?sugar|no\s+sugar|without\s+(?:added\s+)?sugar|diet)\b/i,
        labels: ['no-added-sugar', 'sugar-free', 'no-sugar', 'without-added-sugar', 'zero-sugar'],
        check({ items, flags }) {
            if (!items.length) return null;
            const sugars = flagsAndMatches(flags.filter((f) => f.risk_category === 'Hidden Sugar'), items, SUGAR_WORDS);
            if (sugars.length) {
                return {
                    status: 'misleading',
                    reality: sugars,
                    verdict: `The list still has ${names(sugars.map((r) => r.name))}: sugar under another name.`
                };
            }
            const sweeteners = flagsAndMatches(flags.filter((f) => f.risk_category === 'Artificial Sweetener'), items, SWEETENERS)
                .map((r) => (/^sweeteners?$/i.test(r.name) ? { ...r, name: 'unnamed sweeteners' } : r));
            if (sweeteners.length) {
                return {
                    status: 'half-truth',
                    reality: sweeteners,
                    verdict: `No sugar is added, but it is sweetened with ${names(sweeteners.map((r) => r.name))} instead.`
                };
            }
            return { status: 'verified', reality: [], verdict: 'No sugar, syrup or sweetener of any kind in the ingredient list.' };
        }
    },
    { id: 'multigrain', text: /\bmulti[\s-]?grains?\b|\bwhole[\s-]?grains?\b/i, labels: ['whole-grain', 'wholegrain', 'multigrain'], check: grainCheck('multigrain') },
    { id: 'oats', text: /\boats?\b/i, labels: [], check: grainCheck('oats') },
    { id: 'ragi', text: /\bragi\b/i, labels: [], check: grainCheck('ragi') },
    { id: 'millet', text: /\bmillets?\b|\bjowar\b|\bbajra\b/i, labels: [], check: grainCheck('millet') },
    { id: 'whole_wheat', text: /\bwhole[\s-]?wheat\b|\batta\b|\bwholemeal\b/i, labels: ['whole-wheat'], check: grainCheck('wholeWheat') },
    {
        id: 'real_fruit',
        text: /\breal\s+fruits?\b|\bmade\s+with\s+(?:real\s+)?fruits?\b|\bfruit\s+(?:juice|drink|bar|yo(?:g(?:h)?urt)?)\b|\bmixed\s+fruits?\b(?!\s+jam)/i,
        labels: ['made-with-real-fruit'],
        check({ items }) {
            if (!items.length) return null;
            // "This contains 60% mixed fruit juice content": the label's own declaration settles it
            const DECLARED = /\bcontains?\s+(\d+(?:[.,]\d+)?)\s*%\s+(?:[a-z]+\s+){0,3}?(?:fruit|juice)/i;
            const declaration = items.find((it) => DECLARED.test(it.text));
            if (declaration) {
                const declared = Number(declaration.text.match(DECLARED)[1].replace(',', '.'));
                const reality = [{ name: short(declaration.text), detail: 'Declared on the label' }];
                if (declared >= 50) return { status: 'verified', reality, verdict: `The label declares ${declared}% fruit content.` };
                return { status: declared < 10 ? 'misleading' : 'half-truth', reality, verdict: `The label declares only ${declared}% fruit content.` };
            }
            const fruit = items.filter((it) => FRUIT.test(it.clean) && !FLAVOUR.test(it.clean));
            if (!fruit.length) {
                const flavour = findAll(items, FLAVOUR);
                return flavour.length
                    ? { status: 'misleading', reality: flavour.map(evidence), verdict: 'There is no fruit in the ingredient list; the taste comes from flavouring.' }
                    : null;
            }
            const sugarBefore = items.find((it) => /\bsugar\b|\bsyrup\b/i.test(it.clean) && it.position < fruit[0].position);
            const hasSugar = items.some((it) => /\bsugar\b|\bsyrup\b/i.test(it.clean));
            const reality = [...(sugarBefore ? [evidence(sugarBefore)] : []), ...fruit.slice(0, 3).map(evidence)];

            // A concentrate's percentage is before water is added back, so it understates the fruit:
            // judge those only by whether sugar outweighs them.
            if (fruit.every((it) => /concentrat/i.test(it.clean))) {
                if (sugarBefore) {
                    return { status: 'half-truth', reality, verdict: `There is more sugar (#${sugarBefore.position}) than fruit concentrate (#${fruit[0].position}).` };
                }
                return hasSugar ? null : { status: 'verified', reality, verdict: 'Made from fruit concentrate and water, with no added sugar.' };
            }

            // Percentages: the item's own, or the sum of the fruits listed inside it ("Fruits (Cranberry 3.7%, Blueberry 3.7%)")
            const pct = (it) => it.percent ?? (it.text.match(/\d+(?:[.,]\d+)?(?=\s*%)/g) || []).reduce((s, n) => s + Number(n.replace(',', '.')), 0);
            const known = fruit.filter((it) => pct(it) > 0);
            const total = known.length ? Math.round(known.reduce((s, it) => s + pct(it), 0) * 10) / 10 : null;

            if (fruit[0].position === 1 || (total != null && total >= 50)) {
                return { status: 'verified', reality: fruit.slice(0, 3).map(evidence), verdict: `Fruit is the main ingredient${total != null ? ` (${total}%)` : ''}.` };
            }
            if (total != null && total < 10) {
                return { status: 'misleading', reality, verdict: `Only ${total}% of it is fruit.` };
            }
            if (total != null && total < 25) {
                return { status: 'half-truth', reality, verdict: `Fruit makes up only ${total}% of the product${sugarBefore ? `, and sugar is ingredient #${sugarBefore.position}` : ''}.` };
            }
            if (sugarBefore && total == null) {
                return { status: 'half-truth', reality, verdict: `There is more sugar (#${sugarBefore.position}) than fruit (#${fruit[0].position}), and no fruit percentage is given.` };
            }
            return null;
        }
    },
    {
        id: 'baked',
        text: /\bbaked\b(?!\s+beans)|\bnot\s+fried\b/i,
        labels: ['baked', 'not-fried'],
        check({ items, flags, nutrition: n }) {
            const fats = flags.filter((f) => f.exact_ingredient === PALM_OIL || f.exact_ingredient === HYDROGENATED);
            const satFat = n.saturatedFat != null ? [{ name: 'Saturated fat', detail: `${n.saturatedFat} g per 100 g` }] : [];
            if (fats.length || (n.saturatedFat != null && n.saturatedFat >= 5)) {
                return {
                    status: 'half-truth',
                    reality: [...flagEvidence(fats, items), ...satFat],
                    verdict: fats.length
                        ? `Baking skips the fryer, but it still uses ${names(fats.map((f) => plainName(f.exact_ingredient)))}.`
                        : `Baking skips the fryer, but saturated fat is still ${n.saturatedFat} g per 100 g.`
                };
            }
            if (items.length && satFat.length) {
                return { status: 'verified', reality: satFat, verdict: 'No palm oil or hydrogenated fat, and saturated fat is low.' };
            }
            return null;
        }
    },
    {
        id: 'protein',
        text: /\b(?:source\s+of\s+proteins?|(?:high[\s-]+|rich\s+in\s+|packed\s+with\s+)?proteins?)\b/i,
        labels: ['high-proteins', 'high-protein', 'source-of-proteins'],
        check({ nutrition: n }, claim) {
            if (n.proteins == null) return null;
            const protein = { name: 'Protein', detail: `${n.proteins} g per 100 g` };
            if (n.sugars != null && n.sugars >= n.proteins) {
                return {
                    status: 'misleading',
                    reality: [protein, { name: 'Sugars', detail: `${n.sugars} g per 100 g` }],
                    verdict: `It has at least as much sugar as protein (${n.sugars} g sugar vs ${n.proteins} g protein per 100 g).`
                };
            }
            if (n.kcal == null || n.kcal < 20) return null;
            const share = Math.min(100, Math.round(((n.proteins * 4) / n.kcal) * 100));
            const reality = [protein, { name: 'Calories from protein', detail: `${share}%` }];
            // FSSAI: a "source of protein" gets 10% of its energy from protein; "high protein" 20%
            const sourceOnly = /source/i.test(claim);
            if (share >= 20 || (sourceOnly && share >= 10)) {
                return { status: 'verified', reality, verdict: `${share}% of its calories come from protein, enough to count as ${share >= 20 ? 'high protein' : 'a source of protein'}.` };
            }
            if (share >= 10) {
                return { status: 'half-truth', reality, verdict: `${share}% of its calories come from protein. That makes it a “source of protein”; Indian rules need 20% to call it high protein.` };
            }
            return { status: 'misleading', reality, verdict: `Only ${share}% of its calories come from protein, below the 10% needed even to call it a source of protein.` };
        }
    },
    {
        id: 'no_cholesterol',
        text: /\b(?:cholesterol[\s-]*free|zero\s+cholesterol|no\s+cholesterol|0\s*(?:%|mg)?\s*cholesterol)\b/i,
        labels: ['no-cholesterol', 'cholesterol-free'],
        check({ items, flags }) {
            if (!items.length) return null;
            const ANIMAL = /\b(?:ghee|(?<!(?:peanut|cocoa|nut|shea|almond|cashew)\s)butter(?!milk)|milk\s+fat|cream|eggs?|cheese|lard|tallow)\b/i;
            const animal = findAll(items, ANIMAL).map((it) => matchEvidence(it, ANIMAL));
            if (animal.length) {
                return { status: 'misleading', reality: animal, verdict: `${names(animal.map((r) => r.name))} ${animal.length > 1 ? 'come from animals, so they contain' : 'comes from animals, so it contains'} cholesterol.` };
            }
            const fats = flags.filter((f) => f.exact_ingredient === PALM_OIL || f.exact_ingredient === HYDROGENATED);
            if (fats.length) {
                return {
                    status: 'half-truth',
                    reality: flagEvidence(fats, items),
                    verdict: `Plant fats never contain cholesterol, so the claim says little. This uses ${names(fats.map((f) => plainName(f.exact_ingredient)))}, which is high in saturated fat.`
                };
            }
            return { status: 'verified', reality: [], verdict: 'No animal fat, palm oil or hydrogenated fat in the ingredient list.' };
        }
    },
    {
        id: 'no_trans_fat',
        text: /\b(?:(?:zero|no|0\s*g?)\s+trans[\s-]*fats?|trans[\s-]*fat[\s-]*free)\b/i,
        labels: ['no-trans-fat', 'zero-trans-fat'],
        check({ items, flags }) {
            if (!items.length) return null;
            const hydro = flags.filter((f) => f.exact_ingredient === HYDROGENATED);
            if (hydro.length) {
                return {
                    status: 'half-truth',
                    reality: flagEvidence(hydro, items),
                    verdict: 'It contains hydrogenated or interesterified fat, and labels may round trans fat under 0.2 g a serving down to zero.'
                };
            }
            return { status: 'verified', reality: [], verdict: 'No hydrogenated or interesterified fat in the ingredient list.' };
        }
    },
    {
        id: 'no_preservatives',
        text: /\b(?:no\s+(?:added\s+|artificial\s+)?preservatives?|preservative[\s-]*free|without\s+preservatives?)\b/i,
        labels: ['no-preservatives', 'preservative-free'],
        check({ items, flags }) {
            if (!items.length) return null;
            const hits = flags.filter((f) => f.risk_category === 'Preservative');
            const reality = flagsAndMatches(hits.filter((f) => !ANTIOXIDANTS.includes(f.exact_ingredient)), items,
                /\bpreservatives?\b|\b(?:ins|e)\s*-?2[0-8]\d\b/i);
            if (reality.length) {
                return { status: 'misleading', reality, verdict: `The ingredient list has ${names(reality.map((r) => r.name))}, ${reality.length > 1 ? 'which are preservatives' : 'which is a preservative'}.` };
            }
            const antioxidants = hits.filter((f) => ANTIOXIDANTS.includes(f.exact_ingredient));
            if (antioxidants.length) {
                return {
                    status: 'half-truth',
                    reality: flagEvidence(antioxidants, items),
                    verdict: `${names(antioxidants.map((f) => f.exact_ingredient))} ${antioxidants.length > 1 ? 'are' : 'is'} labelled as an antioxidant, not a preservative, but does the same job: stopping the oil going stale.`
                };
            }
            return { status: 'verified', reality: [], verdict: 'No preservatives in the ingredient list.' };
        }
    },
    {
        id: 'no_artificial_colours',
        text: /\b(?:no\s+(?:added\s+|artificial\s+|synthetic\s+)?colou?r(?:s|ing|ings)?(?:\s+added)?|colou?r[\s-]*free)\b/i,
        labels: ['no-colorings', 'no-artificial-colors', 'no-artificial-colours', 'no-artificial-colours-or-flavours'],
        check({ items, flags }) {
            if (!items.length) return null;
            const colours = flags.filter((f) => f.risk_category === 'Synthetic Color');
            const synthetic = flagsAndMatches(colours.filter((f) => f.exact_ingredient !== CARAMEL), items,
                /\b(?:synthetic|artificial)\s+(?:food\s+)?colou?rs?\b/i);
            if (synthetic.length) {
                return { status: 'misleading', reality: synthetic, verdict: `The ingredient list has ${names(synthetic.map((r) => r.name))}, ${synthetic.length > 1 ? 'which are synthetic colours' : 'which is a synthetic colour'}.` };
            }
            if (colours.length) {
                return {
                    status: 'half-truth',
                    reality: flagEvidence(colours, items),
                    verdict: 'Caramel colour counts as a “natural” colour on Indian labels, but INS 150c/150d is made by heating sugar with ammonia or sulphites.'
                };
            }
            return { status: 'verified', reality: [], verdict: 'No synthetic colours in the ingredient list.' };
        }
    },
    {
        id: 'no_artificial_flavours',
        text: /\bno\s+(?:artificial|added|synthetic)\s+flavou?r(?:s|ings?)?\b/i,
        labels: ['no-artificial-flavors', 'no-artificial-flavours', 'no-artificial-flavourings-or-sweeteners', 'no-artificial-colours-or-flavours'],
        check({ items }) {
            if (!items.length) return null;
            const ARTIFICIAL = /\b(?:artificial|synthetic)\s+flavou?r(?:ing)?s?(?:\s+substances?)?/i;
            const artificial = findAll(items, ARTIFICIAL);
            if (artificial.length) {
                return { status: 'misleading', reality: artificial.map((it) => matchEvidence(it, ARTIFICIAL)), verdict: 'The ingredient list has artificial flavouring.' };
            }
            const IDENTICAL = /\bnature[\s-]+identical(?:\s+flavou?r(?:ing)?s?(?:\s+substances?)?)?/i;
            const identical = findAll(items, IDENTICAL);
            if (identical.length) {
                return {
                    status: 'half-truth',
                    reality: identical.map((it) => matchEvidence(it, IDENTICAL)),
                    verdict: '“Nature-identical” flavours are made in a lab to copy natural ones, so they are not artificial only on paper.'
                };
            }
            return { status: 'verified', reality: [], verdict: 'No artificial or nature-identical flavouring in the ingredient list.' };
        }
    },
    {
        id: 'no_artificial_sweeteners',
        text: /\bno\s+artificial\s+sweeteners?\b/i,
        labels: ['no-artificial-sweeteners', 'no-artificial-flavourings-or-sweeteners'],
        check: noFlagCheck({ categories: ['Artificial Sweetener'], kind: ['an artificial sweetener', 'artificial sweeteners'], cleanVerdict: 'No artificial sweeteners in the ingredient list.' })
    },
    {
        id: 'no_palm_oil',
        text: /\b(?:no\s+palm(?:\s+oil)?|palm[\s-]*(?:oil[\s-]*)?free|without\s+palm\s+oil)\b/i,
        labels: ['no-palm-oil', 'palm-oil-free'],
        check: noFlagCheck({ ruleNames: [PALM_OIL], cleanVerdict: 'No palm oil or palmolein in the ingredient list.' })
    },
    {
        id: 'no_msg',
        text: /\b(?:no\s+(?:added\s+)?msg|msg[\s-]*free|no\s+(?:added\s+)?monosodium\s+glutamate)\b/i,
        labels: ['no-msg', 'no-added-msg', 'msg-free'],
        check({ items, flags }) {
            if (!items.length) return null;
            const msg = flags.filter((f) => f.exact_ingredient === 'MSG (INS 621)');
            if (msg.length) return { status: 'misleading', reality: flagEvidence(msg, items), verdict: 'The ingredient list has MSG.' };
            const others = flags.filter((f) => f.risk_category === 'Flavor Enhancer');
            if (others.length) {
                return {
                    status: 'half-truth',
                    reality: flagEvidence(others, items),
                    verdict: `No MSG, but it uses ${names(others.map((f) => f.exact_ingredient))}, flavour enhancers that do the same job.`
                };
            }
            return { status: 'verified', reality: [], verdict: 'No MSG or other flavour enhancers in the ingredient list.' };
        }
    },
    {
        id: 'no_additives',
        // Only from the name or the scanned front: Open Food Facts' "100% natural" tag is often added in error
        text: /\b(?:100\s*%\s*natural|all[\s-]natural|no\s+additives|no\s+chemicals|additive[\s-]*free)\b/i,
        labels: ['no-additives'],
        check: noFlagCheck({
            categories: ['Preservative', 'Synthetic Color', 'Flavor Enhancer', 'Artificial Sweetener', 'Emulsifier / Additive'],
            ruleNames: [HYDROGENATED],
            itemPattern: /\b(?:ins|e)\s*-?\d{3,4}[a-z]?\b|\b(?:emulsifiers?|stabili[sz]ers?|acidity\s+regulators?|thickeners?|raising\s+agents?|antioxidants?)\b/i,
            kind: ['an additive', 'additives'],
            cleanVerdict: 'No additives in the ingredient list.'
        })
    }
];

// "no-added-sugar" -> "No added sugar"
const labelText = (tag) => capital(tag.replace(/-/g, ' '));

// A phrase from the product name, title-cased: "multi grain" -> "Multi Grain"
const quote = (phrase) => phrase.replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());

// Some names on Open Food Facts are really a line of the nutrition table ("PROTEIN TOTAL FAT ...")
const NUTRITION_TABLE_NAME = /\b(?:total\s+fat|carbohydrates?|kcal|energy|per\s+100\s*g)\b/i;

function findClaims({ name = '', labels = '', frontText = '' }) {
    const tags = String(labels || '').split(',').map((t) => t.trim()).filter(Boolean);
    const usableName = NUTRITION_TABLE_NAME.test(name || '') ? '' : String(name || '');
    const found = [];
    for (const rule of CLAIMS) {
        const inFront = frontText && String(frontText).match(rule.text);
        const inName = usableName.match(rule.text);
        const tag = tags.find((t) => rule.labels.includes(t));
        if (inFront) found.push({ rule, claim: quote(inFront[0]), source: 'front' });
        else if (inName) found.push({ rule, claim: quote(inName[0]), source: 'name' });
        else if (tag) found.push({ rule, claim: labelText(tag), source: 'label' });
    }
    return found;
}

// product: catalog or live row (product_name, labels, ingredients_text, *_100g);
// flags: the auditor's flagged additives; frontText: front-of-pack text from the scanner
function checkClaims(product, flags = [], frontText = '') {
    const claims = findClaims({ name: product.product_name, labels: product.labels, frontText });
    if (!claims.length) return [];
    const ctx = { items: splitIngredients(product.ingredients_text), flags, nutrition: nutrition(product) };
    const cards = [];
    for (const { rule, claim, source } of claims) {
        const result = rule.check(ctx, claim);
        if (result) cards.push({ id: rule.id, claim, source, ...result });
    }
    return cards.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

module.exports = { checkClaims, findClaims, splitIngredients, CLAIMS, SUGAR_WORDS };
