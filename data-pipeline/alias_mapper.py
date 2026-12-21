# LEGACY: BigBasket pipeline. The website now uses off_import.py (Open Food Facts).
import re

import pandas as pd

# 1. Define our Base Taxonomy (The Intelligence)
# We map hidden chemical names back to their true "Risk Category".
TAXONOMY = {
    "sugar": [
        "sugar", "cane sugar", "beet sugar", "dextrose", "maltodextrin", 
        "high fructose corn syrup", "glucose syrup", "invert syrup", 
        "fructose", "sucrose", "caramel", "molasses", "agave", "honey", "syrup"
    ],
    "artificial_sweetener": [
        "aspartame", "sucralose", "saccharin", "acesulfame", "erythritol", "xylitol", "stevia"
    ],
    "preservative": [
        "sodium benzoate", "potassium sorbate", "bha", "bht", "calcium propionate",
        "sodium nitrite", "sulfites", "e211", "e202", "ins 211", "ins 202", "preservative"
    ],
    "msg": [
        "monosodium glutamate", "msg", "yeast extract", "hydrolyzed soy protein"
    ]
}

# Whole-word matching, longest alias first, so "bha" does not match "bhaji" and
# "invert syrup" is not also counted as "syrup".
ALIAS_TO_CATEGORY = {alias: cat for cat, aliases in TAXONOMY.items() for alias in aliases}
ALIAS_PATTERN = re.compile(
    r"\b(" + "|".join(re.escape(a) for a in sorted(ALIAS_TO_CATEGORY, key=len, reverse=True)) + r")s?\b"
)

# Claims that an ingredient is absent ("no added sugar, colours or preservatives").
NEGATION = re.compile(
    r"\b(?:no|not|zero|without|never|nor|non|free (?:of|from)|devoid of|(?:does|do|is|are)n['’]?t|0\s*%)\b"
    r"(?!\s+(?:only|just|more|doubt|wonder))"
)
# Words that end the negated list ("no preservatives, made WITH honey").
SCOPE_END = re.compile(
    r"\b(?:but|with|made|contains|containing|has|have been|that|which|it|its|they|this|"
    r"sweetened|is|are|instead|only|comes|enriched|rich|just|because)\b"
)
NEGATION_REACH = 10  # max words between the negation and the ingredient

# Context that means "not an ingredient", right before / right after the match.
NOT_INGREDIENT_BEFORE = re.compile(
    r"(?:\bblood|\bless|\blow|\blower|\breduced|\bfruit|\bnatural|\bcalories from|\bthan|\bminus|\b(?:used|acts?) as an?|\bfull of|\bcontrol on the|\badd|\bspoons (?:\(\w+\) )?of|\bgms of|\bfermenting|\binstead of|\breplace|"
    r"\b(?:substitute|alternative|alternatives|substitutes) (?:to|for)|"
    r"\b(?:best|served|serve|enjoyed|drowned|top|pair) with(?: maple)?|"
    r"\b(?:balance|control|manage|regulate)(?: your)?)[\s-]*$"
)
NOT_INGREDIENT_AFTER = re.compile(
    r"^(?:[\s-]*(?:free|less)\b|[\s-]*(?:levels?|control|substitutes?|alternatives?|cravings?|spikes?)\b|"
    r"[\s-]+(?:syrup )?adulteration|\s*[:-]?\s*\d+(?:\.\d+)?\s*g\b|\s+(?:agent|from apples)\b)"
)


def is_negated(before):
    last = None
    for last in NEGATION.finditer(before):
        pass
    if last is None:
        return False
    gap = before[last.end():]
    return len(gap.split()) <= NEGATION_REACH and not SCOPE_END.search(gap)


def map_ingredients(text):
    """Return each risky ingredient the text says is present, once per product."""
    if not isinstance(text, str):
        return []

    text = re.sub(r"<[^>]+>", ". ", text.lower())
    # "doesn't contain" / "does not have" -> "not", so the verb does not end the negated list
    text = re.sub(r"\b(?:does|do|did)(?:\s+not|n['’]?t)\s+(?:contain|have|has|use|include)\b", "not", text)
    text = re.sub(r"\b(sugar|preservative)s?(free|less)\b", r"\1-\2", text)

    detected = {}
    # Negation never crosses a sentence, bullet or line break (decimals are not sentence ends)
    for clause in re.split(r"[!?;|•\n\r]|\.(?!\d)", text):
        for match in ALIAS_PATTERN.finditer(clause):
            before, after = clause[:match.start()], clause[match.end():]
            if (is_negated(before) or NOT_INGREDIENT_BEFORE.search(before)
                    or NOT_INGREDIENT_AFTER.match(after)):
                continue
            detected[match.group(1)] = ALIAS_TO_CATEGORY[match.group(1)]

    # "preservatives INS 211" is one preservative: keep the specific name
    if sum(cat == "preservative" for cat in detected.values()) > 1:
        detected.pop("preservative", None)

    return [{"risk_category": cat, "found_alias": alias} for alias, cat in detected.items()]

def main():
    print("Loading cleaned dataset...")
    df = pd.read_csv('cleaned_snacks_mvp.csv')
    print("Missing ingredient rows:", df['clean_ingredients'].isna().sum())
    print("First 3 valid ingredients:", df['clean_ingredients'].dropna().head(3).tolist())
    
    print("Mapping ingredients to risk taxonomy...")
    # Use the raw text: cleaning strips the punctuation that negation detection relies on
    df['detected_risks'] = df['ingredients_text'].apply(map_ingredients)
    
    # 2. Normalize the Data for MySQL (Relational Modeling)
    print("Converting flat data into relational tables...")
    products_table = []
    product_ingredients_table = []
    
    for index, row in df.iterrows():
        product_id = str(row['code']).strip()
        
        # Skip if barcode/product_id is missing
        if product_id == 'nan' or not product_id:
            continue
            
        # Create the Product record
        products_table.append({
            "product_id": product_id,
            "product_name": row['product_name'],
            "brand": row['brands'],
            "category": row['categories']
        })
        
        # Create the many-to-many Ingredient records
        for risk in row['detected_risks']:
            product_ingredients_table.append({
                "product_id": product_id,
                "risk_category": risk['risk_category'],
                "exact_ingredient": risk['found_alias']
            })
            
    # Save the normalized tables
    df_products = pd.DataFrame(products_table).drop_duplicates(subset=['product_id'])
    df_ingredients = pd.DataFrame(
        product_ingredients_table, columns=['product_id', 'risk_category', 'exact_ingredient']
    )
    
    df_products.to_csv('mysql_products.csv', index=False)
    df_ingredients.to_csv('mysql_product_ingredients.csv', index=False)
    
    print("\n--- Extraction Complete! ---")
    print(f"Total valid products saved: {len(df_products)}")
    print(f"Total hidden risk ingredients flagged: {len(df_ingredients)}")
    print("Saved 'mysql_products.csv' and 'mysql_product_ingredients.csv'.")
    print("Week 1 Pipeline is officially done! Ready for Database.")

if __name__ == "__main__":
    main()