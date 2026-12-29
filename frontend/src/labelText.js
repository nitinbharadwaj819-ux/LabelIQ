// Tidies the text read from a photo of a packet

// Ingredient words that photo readers get wrong by mixing up i, l and 1, or o and 0:
// "Paimolein", "lodised", "0il". A misread "palmolein" would hide the palm oil.
const WORDS = `palm palmolein palmoil oil oils olein stearin vegetable edible hydrogenated salt iodised iodized milk solids
  lactose maltodextrin malt glucose dextrose fructose sucrose invert syrup liquid sucralose saccharin acesulfame xylitol
  sorbitol mannitol flour cocoa soluble soya lecithin emulsifier emulsifiers stabiliser stabilisers stabilizer stabilizers
  gelatin vanilla vanillin flavour flavours flavouring artificial natural nature identical colour colours colouring
  synthetic tartrazine carmoisine brilliant blue yellow allura caramel antioxidant antioxidants acidity regulator regulators
  disodium inosinate guanylate ribonucleotides monosodium glutamate sodium benzoate potassium sorbate metabisulphite
  nitrite propionate calcium silicate silicon dioxide citric lactic malic chilli garlic onion coriander gluten`.split(/\s+/);

const fold = (word) => word.toLowerCase().replace(/[l1|]/g, 'i').replace(/0/g, 'o');
const BY_SHAPE = new Map(WORDS.map((word) => [fold(word), word]));

const likeOriginal = (word, original) => {
  const rest = original.slice(1);
  if (/[A-Z]/.test(rest) && !/[a-z]/.test(rest.replace(/l/g, ''))) return word.toUpperCase();
  // "lodised" is a capital I read as a small L
  return /^[A-Z]/.test(original) || (/^l/.test(original) && word[0] === 'i') ? word[0].toUpperCase() + word.slice(1) : word;
};

export function fixMisreads(text) {
  return text.replace(/[A-Za-z0-9|]{3,}/g, (found) => {
    if (!/[A-Za-z]{2}/.test(found)) return found; // a number, such as a year or an INS code
    const word = BY_SHAPE.get(fold(found));
    return !word || word === found.toLowerCase() ? found : likeOriginal(word, found);
  });
}

// The list itself: without the heading before it, or the nutrition table or address after it
export function trimToList(text) {
  const heading = text.match(/\bingredients?\b(?:\s+list)?\s*[:;.\-–]\s*/i);
  const list = heading ? text.slice(heading.index + heading[0].length) : text;
  const after = list.slice(20).search(/\b(?:nutrition(?:al)?\s+(?:information|facts|values?)|(?:mfd|manufactured|marketed|packed)\s+by|best\s+before|customer\s+care)\b/i);
  return (after === -1 ? list : list.slice(0, after + 20)).trim();
}
