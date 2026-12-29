// Sugar in teaspoons, and whether a product is high in sugar, saturated fat or salt.
// The additive grade doesn't look at amounts, so this is shown next to it.
//
// High / medium / low use the UK front-of-pack ("traffic light") limits. FSSAI is preparing India's
// own warning label (as of December 2026); once its limits are published, they belong here.
// https://www.gov.scot/publications/supporting-healthy-choices-framework-voluntary-action/pages/13/
const TEASPOON_G = 4;
const GLASS_ML = 250; // drinks are judged by the glass, as nobody drinks 100 ml

// [medium above, high above]
const FOOD_LIMITS = { sugar: [5, 22.5], saturated_fat: [1.5, 5], salt: [0.3, 1.5] }; // per 100 g
const DRINK_LIMITS = { sugar: [2.5, 11.25], saturated_fat: [0.75, 2.5], salt: [0.3, 0.75] }; // per 100 ml
const GLASS_HIGH = { sugar: 13.5, saturated_fat: 3, salt: 0.9 }; // a serving over 150 ml

const NUTRIENT_NAMES = { sugar: 'sugar', saturated_fat: 'saturated fat', salt: 'salt' };

const number = (value) => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

// "100 g", "1.5L", "4 x 50 g" -> { size, unit: 'g' | 'ml' }. null when it isn't a plain weight or volume.
const UNITS = { g: ['g', 1], gm: ['g', 1], gms: ['g', 1], gram: ['g', 1], grams: ['g', 1], kg: ['g', 1000],
    ml: ['ml', 1], cl: ['ml', 10], l: ['ml', 1000], ltr: ['ml', 1000], litre: ['ml', 1000], litres: ['ml', 1000], liter: ['ml', 1000] };
function packSize(quantity) {
    const match = String(quantity || '').trim().toLowerCase().match(/^(?:(\d{1,2})\s*[x*]\s*)?(\d+(?:\.\d+)?)\s*([a-z]+)\.?$/);
    if (!match || !Object.hasOwn(UNITS, match[3])) return null;
    const [unit, factor] = UNITS[match[3]];
    const size = Number(match[1] || 1) * Number(match[2]) * factor;
    return size > 0 ? { size, unit } : null;
}

// Ready to drink, going by the category, or sold by volume and not an oil, sauce or similar.
// Powders and squashes are judged as food, since their figures are for the undiluted product.
const DRINK = /\b(?:drinks?|beverages?|juices?|sodas?|colas?|nectars?|waters?|lassi|milkshakes?|smoothies|buttermilks?|milks?|beers?|ales?)\b/i;
const NOT_A_DRINK = /\b(?:chocolates?|cocoa|biscuits?|cookies?|cakes?|confectioner\w*|cand(?:y|ies)|powders?|mix(?:es)?|preparations?|dehydrated|instant|syrups?|(?<!from )concentrates?|squash(?:es)?|creams?|cremes?|ice ?creams?|cheeses?|yogurts?|teas?|coffees?|oils?|ghee|butters?|fats?|vinegars?|vinagres?|sauces?|mayonnaises?|supplements?|honeys?|pickles?)\b/i;
function isDrink(product, pack) {
    const { category = '', product_name: name = '' } = product;
    if (/\b(?:yogurt|yoghurt) drinks?\b|\bdrinkable yogurts?\b/i.test(category)) return true;
    if (NOT_A_DRINK.test(`${category} ${name}`)) return false;
    if ((number(product.sugars_100g) || 0) > 25 || (number(product.energy_kcal_100g) || 0) > 150) return false;
    return DRINK.test(category) || pack?.unit === 'ml';
}

const HAS_SALT = /\b(?:salt|sodium|raising agents?|baking (?:soda|powder)|msg)\b/i;
const SALTY = /\b(?:salts?|masala|spices?|seasonings?|sauces?|pickles?|chutneys?|pastes?|soups?|stocks?|papads?|mustards?|ketchups?)\b/i;

const ZERO_DRINK = /\b(?:waters?|sodas?|diet|zero|sugar[- ]?free)\b/i;
const DAIRY_MILK = /^(?!.*\b(?:almond|soy|oat|coconut|nut|plant)).*\bmilks?$/i; // always has some milk sugar

// The figures are typed in by the public, so ones that can't be right are left out
function believable(product, drink) {
    const kcal = number(product.energy_kcal_100g);
    const sugar = number(product.sugars_100g);
    const protein = number(product.proteins_100g);
    const saturated_fat = number(product.saturated_fat_100g);
    let salt = number(product.salt_100g);

    const kinds = [sugar, protein, saturated_fat];
    const grams = kinds.reduce((sum, value) => sum + (value || 0), 0);
    const energy = (sugar || 0) * 4 + (protein || 0) * 4 + (saturated_fat || 0) * 9;
    if (grams > 101 || (kcal !== null && energy > kcal * 1.15 + 15)) return {};
    const text = `${product.category} ${product.product_name}`;
    // Zero in everything means the figures were never filled in, unless it is water or a diet drink
    if (kcal === 0 && grams === 0 && !(drink && ZERO_DRINK.test(text))) return {};
    const mostSalt = !drink ? 5 : sugar > 5 ? 0.6 : 2; // a mango drink isn't salty, buttermilk can be
    if (salt !== null && salt > mostSalt && !SALTY.test(text)) salt = null;
    if (salt === 0 && HAS_SALT.test(product.ingredients_text || '')) salt = null;
    const listsSugar = (product.hidden_ingredients || []).some((flag) => flag.risk_category === 'Hidden Sugar');
    const wrongZero = sugar === 0 && (listsSugar || DAIRY_MILK.test(product.category || ''));
    return { sugar: wrongZero ? null : sugar, saturated_fat, salt };
}

function levelOf(nutrient, amount, drink) {
    const [medium, high] = (drink ? DRINK_LIMITS : FOOD_LIMITS)[nutrient];
    if (amount > high || (drink && (amount * GLASS_ML) / 100 > GLASS_HIGH[nutrient])) return 'high';
    return amount > medium ? 'medium' : 'low';
}

const round = (value, digits = 1) => Number(value.toFixed(digits));

// null when there are no usable figures. The product's ingredient list and `hidden_ingredients`
// catch a figure of 0 for something that lists salt or sugar.
function nutritionLevels(product) {
    const pack = packSize(product.quantity);
    const drink = isDrink(product, pack);
    const amounts = believable(product, drink);
    const levels = {};
    for (const nutrient of Object.keys(NUTRIENT_NAMES)) {
        const amount = amounts[nutrient];
        if (amount !== null && amount !== undefined) {
            levels[nutrient] = { amount: round(amount, nutrient === 'salt' ? 2 : 1), level: levelOf(nutrient, amount, drink) };
        }
    }
    if (Object.keys(levels).length === 0) return null;

    if (levels.sugar) {
        const { amount } = levels.sugar;
        levels.sugar.teaspoons = round((amount * (drink ? GLASS_ML : 100)) / 100 / TEASPOON_G);
        // The whole pack only when the units agree and it is small enough to finish in a day or two
        if (pack && pack.size <= 600 && pack.unit === (drink ? 'ml' : 'g')) {
            levels.sugar.pack = { size: round(pack.size), unit: pack.unit, teaspoons: round((amount * pack.size) / 100 / TEASPOON_G) };
        }
    }
    return {
        ...levels,
        drink,
        high: Object.keys(NUTRIENT_NAMES).filter((nutrient) => levels[nutrient]?.level === 'high').map((nutrient) => NUTRIENT_NAMES[nutrient])
    };
}

module.exports = { nutritionLevels, packSize, TEASPOON_G, GLASS_ML };
