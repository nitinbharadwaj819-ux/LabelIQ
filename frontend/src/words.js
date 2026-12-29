// "Flavoured potato crisps" -> "flavoured potato crisps", but "UHT milk" stays as it is
export const lowerFirst = (text) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

// "Lay's, flavoured potato crisps"
export const byLine = ({ brand, category }) =>
  [brand, category && (brand ? lowerFirst(category) : category)].filter(Boolean).join(', ');

// ['sugar', 'saturated fat', 'salt'] -> "sugar, saturated fat and salt"
export const inWords = (items) =>
  (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
