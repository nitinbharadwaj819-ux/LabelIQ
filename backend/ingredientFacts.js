// What the ingredient pages (/ingredient/...) say about each tracked ingredient, keyed by the
// rule's name in labelAuditor.js. `labels` are other names the rule matches on a packet (checked
// by ingredients.test.js). `title` is the page's heading where the rule's name reads badly. Health statements in `know` carry the source they come from.
const { ADDITIVE_RULES } = require('./labelAuditor');

const EU_COLOUR_WARNING = {
    know: 'In the EU and UK, food with this colour must carry the warning “may have an adverse effect on activity and attention in children”.',
    source: { title: 'UK government: food and drink warnings', url: 'https://www.gov.uk/food-labelling-and-packaging/food-and-drink-warnings' }
};
const SWEETENER_ADVICE = {
    know: 'WHO advises against using sweeteners like this one to control weight, because they don’t reduce body fat in the long term. The advice doesn’t apply to people who already have diabetes.',
    source: { title: 'WHO: guideline on non-sugar sweeteners, 2023', url: 'https://www.who.int/news/item/15-05-2023-who-advises-not-to-use-non-sugar-sweeteners-for-weight-control-in-newly-released-guideline' }
};

const FACTS = {
    'Maltodextrin': {
        slug: 'maltodextrin',
        labels: [],
        what: 'A white powder made by breaking down starch from corn, rice, potato or wheat. It barely tastes sweet, but the body quickly turns it into glucose.',
        why: 'It bulks out seasoning powders, helps flavours stick to snacks and thickens drinks.',
        know: 'It isn’t called sugar on the label, so it can appear in products that say “no added sugar”.'
    },
    'Liquid Glucose / Glucose Syrup': {
        slug: 'glucose-syrup',
        title: 'Glucose syrup',
        labels: ['Liquid glucose', 'Corn syrup', 'High fructose corn syrup', 'HFCS'],
        what: 'A thick, sweet syrup made from starch, usually corn.',
        why: 'It adds sweetness, keeps sweets and bars soft, and stops sugar from turning grainy.'
    },
    'Invert Sugar Syrup': {
        slug: 'invert-sugar-syrup',
        labels: ['Invert sugar', 'Invert syrup', 'Inverted sugar'],
        what: 'Sugar that has been split into its two halves, glucose and fructose, so it stays liquid and tastes a little sweeter.',
        why: 'It keeps biscuits and cakes moist and helps them brown in the oven.'
    },
    'Dextrose': {
        slug: 'dextrose',
        labels: [],
        what: 'Another name for glucose, the simplest sugar. It is made from starch.',
        why: 'It adds mild sweetness to seasonings, drinks and baked food, and helps them brown.'
    },
    'Refined Sugar / Sucrose': {
        slug: 'sugar',
        title: 'Refined sugar',
        labels: ['Sugar', 'Refined sugar', 'Sucrose', 'Fructose'],
        what: 'Ordinary table sugar, from sugar cane or beet. We count added fructose here too.',
        why: 'It sweetens, adds bulk and crunch, helps food brown and makes it last longer.',
        know: 'WHO advises keeping added and other free sugars below 10% of the day’s energy, and says less than about 25 g, or 6 teaspoons, is better still.',
        source: { title: 'WHO: guideline on sugars, 2015', url: 'https://www.who.int/news/item/04-03-2015-who-calls-on-countries-to-reduce-sugars-intake-among-adults-and-children' }
    },
    'Palm / Palmolein Oil': {
        slug: 'palm-oil',
        title: 'Palm oil',
        labels: ['Palmolein', 'Palm kernel oil', 'Edible vegetable fat (palm)'],
        what: 'Oil pressed from the fruit of the oil palm. Palmolein is its liquid part, and palm kernel oil comes from the seed.',
        why: 'It is cheap, has almost no taste, stands up well to frying, and is firm enough at room temperature for biscuits and creams.',
        know: 'About half of palm oil is saturated fat, far more than in mustard, sunflower or soybean oil.'
    },
    'Hydrogenated / Interesterified Fat': {
        slug: 'hydrogenated-fat',
        title: 'Hydrogenated fat',
        labels: ['Hydrogenated vegetable oil', 'Partially hydrogenated oil', 'Interesterified vegetable fat'],
        what: 'Oil that has been treated to make it solid, by adding hydrogen or by rearranging its fats.',
        why: 'It gives a firm, long-lasting fat for wafers, cream fillings and bakery food.',
        know: 'Partly hydrogenated oil can contain trans fat, which raises the risk of heart disease. Since January 2022, India limits industrial trans fat to 2% of the oils and fats in food.',
        source: { title: 'FSSAI: trans fat survey, 2021', url: 'https://www.fssai.gov.in/upload/press_release/2021/09/6149d70fca843Press_Release_Survey_TransFat_21_09_2021.pdf' }
    },
    'Sodium Benzoate (INS 211)': {
        labels: ['E211'],
        what: 'A salt of benzoic acid, which occurs naturally in some fruit, such as cranberries.',
        why: 'It stops yeast and mould growing in acidic food: soft drinks, sauces, pickles and jams.',
        know: 'Together with vitamin C, heat and light, it can form tiny amounts of benzene in drinks. The US regulator says the levels it has found are not a safety concern.',
        source: { title: 'FDA: benzene in soft drinks', url: 'https://www.fda.gov/food/process-contaminants-food/questions-and-answers-occurrence-benzene-soft-drinks-and-other-beverages' }
    },
    'Potassium Sorbate (INS 202)': {
        labels: ['E202'],
        what: 'A salt of sorbic acid, a preservative first found in rowan berries and now made in factories.',
        why: 'It stops mould and yeast in bread, cheese, sauces and drinks.'
    },
    'Sodium Metabisulphite (INS 223)': {
        labels: ['E223', 'Sodium metabisulfite'],
        what: 'A salt that releases sulphur dioxide, a preserving gas.',
        why: 'It softens biscuit dough so it can be rolled thin, and keeps dried fruit from turning brown.',
        know: 'Sulphites can set off wheezing and other symptoms in some people with asthma. If that’s you, pick “Sulphites” in your food profile.',
        source: { title: 'Food Standards Australia New Zealand: sulphites', url: 'https://www.foodstandards.gov.au/consumer/additives/sulphite' }
    },
    'Sodium Nitrite (INS 250)': {
        labels: ['E250'],
        what: 'A curing salt for meat.',
        why: 'It keeps ham, bacon and sausages pink and stops dangerous bacteria, including the one that causes botulism.',
        know: 'WHO’s cancer agency classes processed meat, which is often cured with nitrite, as a cause of cancer.',
        source: { title: 'WHO: red meat and processed meat', url: 'https://www.who.int/news-room/questions-and-answers/item/cancer-carcinogenicity-of-the-consumption-of-red-meat-and-processed-meat' }
    },
    'Calcium Propionate (INS 282)': {
        labels: ['E282'],
        what: 'The calcium salt of propionic acid, which also forms naturally in some cheeses.',
        why: 'It stops mould in packaged bread and cakes.'
    },
    'BHA (INS 320)': {
        labels: ['E320', 'Butylated hydroxyanisole'],
        what: 'A man-made antioxidant. Its full name is butylated hydroxyanisole.',
        why: 'It stops oils and fats from going rancid.',
        know: 'WHO’s cancer agency lists it as possibly causing cancer, based on rodents fed high doses. It later decided the way it did so doesn’t apply to people, but the listing stands.',
        source: { title: 'Review of BHA safety, PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/33556417/' }
    },
    'BHT (INS 321)': {
        labels: ['E321', 'Butylated hydroxytoluene'],
        what: 'A man-made antioxidant, closely related to BHA. Its full name is butylated hydroxytoluene.',
        why: 'It stops oils and fats from going rancid.'
    },
    'TBHQ (INS 319)': {
        labels: ['E319', 'Tertiary butyl hydroquinone'],
        what: 'A man-made antioxidant. Its full name is tertiary butylhydroquinone.',
        why: 'It keeps frying oil, instant noodles and fried snacks from going rancid.'
    },
    'Tartrazine (INS 102)': {
        labels: ['E102'],
        what: 'A man-made, lemon-yellow colour.',
        why: 'It gives namkeen, drinks and sweets a bright yellow that doesn’t fade.',
        ...EU_COLOUR_WARNING
    },
    'Sunset Yellow (INS 110)': {
        labels: ['E110'],
        what: 'A man-made, orange-yellow colour.',
        why: 'It colours orange drinks, sweets, jellies and snacks.',
        ...EU_COLOUR_WARNING
    },
    'Carmoisine (INS 122)': {
        labels: ['E122', 'Azorubine'],
        what: 'A man-made red colour, also called azorubine.',
        why: 'It colours sweets, jams and the cream in biscuits.',
        ...EU_COLOUR_WARNING
    },
    'Ponceau 4R (INS 124)': {
        labels: ['E124'],
        what: 'A man-made, strawberry-red colour.',
        why: 'It colours sweets, desserts and red drinks.',
        ...EU_COLOUR_WARNING
    },
    'Allura Red (INS 129)': {
        labels: ['E129'],
        what: 'A man-made red colour, sold in the US as Red 40.',
        why: 'It colours drinks, sweets and cereals.',
        ...EU_COLOUR_WARNING
    },
    'Brilliant Blue (INS 133)': {
        labels: ['E133'],
        what: 'A man-made blue colour, often mixed with a yellow to make green.',
        why: 'It colours sweets, icings and drinks.'
    },
    'Caramel Color (INS 150d)': {
        slug: 'caramel-colour-ins-150',
        title: 'Caramel colour (INS 150)',
        labels: ['Caramel colour', 'INS 150a', 'INS 150c', 'INS 150d'],
        what: 'A brown colour made by heating sugar. We count all four kinds here: INS 150a is plain burnt sugar, 150c and 150d are made with ammonia, and 150d is the one used in colas.',
        why: 'It gives colas, sauces, biscuits and bread an even brown.'
    },
    'MSG (INS 621)': {
        slug: 'msg-ins-621',
        labels: ['E621', 'Monosodium glutamate'],
        what: 'The sodium salt of glutamic acid, an amino acid found naturally in tomatoes, cheese and many other foods.',
        why: 'It gives soups, noodles and masala snacks a fuller, savoury taste.',
        know: 'The EU’s food safety agency set a daily limit for added glutamates in 2017, and found that some people may be eating more than that.',
        source: { title: 'EFSA: safety of glutamates added to food', url: 'https://www.efsa.europa.eu/en/press/news/170712' }
    },
    'Disodium Guanylate (INS 627)': {
        labels: ['E627'],
        what: 'A savoury salt made from yeast or by fermentation, and sometimes from fish.',
        why: 'It makes MSG and other savoury flavours taste stronger, so it usually appears next to INS 631.'
    },
    'Disodium Inosinate (INS 631)': {
        labels: ['E631'],
        what: 'A savoury salt made by fermentation, and sometimes from meat or fish. The green vegetarian mark on an Indian packet means it isn’t from an animal.',
        why: 'It makes MSG and other savoury flavours taste stronger, so it usually appears next to INS 627.'
    },
    'Disodium Ribonucleotides (INS 635)': {
        labels: ['E635', 'Disodium 5’-ribonucleotides'],
        what: 'A mix of INS 627 and INS 631.',
        why: 'It boosts the savoury taste of chips, noodles and soups.'
    },
    'Acesulfame K (INS 950)': {
        labels: ['E950', 'Acesulfame potassium'],
        what: 'A man-made sweetener about 200 times as sweet as sugar, with no calories.',
        why: 'It sweetens diet drinks and sugar-free food, often together with another sweetener to hide its aftertaste.',
        ...SWEETENER_ADVICE
    },
    'Aspartame (INS 951)': {
        labels: ['E951'],
        what: 'A man-made sweetener about 200 times as sweet as sugar.',
        why: 'It sweetens diet drinks, chewing gum and table-top sweeteners.',
        know: 'In 2023, WHO’s cancer agency listed it as possibly causing cancer, on limited evidence. WHO’s food additive experts kept the safe daily limit at 40 mg per kg of body weight. A 70 kg adult would need more than 9 to 14 cans of diet drink a day to pass it. People with phenylketonuria (PKU) must avoid it.',
        source: { title: 'WHO: aspartame assessment, 2023', url: 'https://www.who.int/news/item/14-07-2023-aspartame-hazard-and-risk-assessment-results-released' }
    },
    'Saccharin (INS 954)': {
        labels: ['E954'],
        what: 'The oldest man-made sweetener, at least 300 times as sweet as sugar.',
        why: 'It sweetens sugar-free drinks, table-top sweeteners and some mouth fresheners.',
        ...SWEETENER_ADVICE
    },
    'Sucralose (INS 955)': {
        labels: ['E955'],
        what: 'A sweetener made by changing the structure of sugar. It is about 600 times as sweet.',
        why: 'It stays sweet when heated, so it is used in sugar-free bakery food as well as drinks and protein powders.',
        ...SWEETENER_ADVICE
    },
    'Mono & Diglycerides (INS 471)': {
        slug: 'mono-and-diglycerides-ins-471',
        labels: ['E471', 'Mono and diglycerides'],
        what: 'An emulsifier made from glycerol and fats, usually from vegetable oil.',
        why: 'It keeps oil and water mixed, bread soft and ice cream smooth.'
    },
    'Polyglycerol Polyricinoleate (INS 476)': {
        slug: 'pgpr-ins-476',
        title: 'PGPR (INS 476)',
        labels: ['E476', 'PGPR'],
        what: 'An emulsifier made from castor oil and glycerol, called PGPR for short.',
        why: 'It helps melted chocolate flow, so makers can use less cocoa butter.'
    }
};

const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const INGREDIENTS = ADDITIVE_RULES.map(({ name, category, note, number }) => ({
    slug: slugify(name), title: name, name, category, note, number, ...FACTS[name]
}));
const slugOf = new Map(INGREDIENTS.map((item) => [item.name, item.slug]));
const bySlug = new Map(INGREDIENTS.map((item) => [item.slug, item]));

// Also finds /ingredient/ins-627, /ingredient/e627 and /ingredient/627
function findIngredient(slug) {
    const key = String(slug || '').toLowerCase();
    if (bySlug.has(key)) return bySlug.get(key);
    const code = key.match(/^(?:ins-?|e-?)?(\d{3}[a-d]?)$/)?.[1];
    return (code && INGREDIENTS.find(({ number }) => number && new RegExp(`^(?:${number})$`).test(code))) || null;
}

// Flagged ingredients with the address of their page, so the app can link to it
const withSlugs = (flags) => flags.map((flag) => ({ ...flag, slug: slugOf.get(flag.exact_ingredient) }));

module.exports = { INGREDIENTS, FACTS, findIngredient, withSlugs };
