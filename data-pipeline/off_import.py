"""Extract products sold in India from the Open Food Facts dump into products.csv.

The website grades each product at startup from its ingredient list, using the
same rules as the label scanner (backend/labelAuditor.js).

Input:  food.parquet  (Open Food Facts Parquet export, not in Git: ~4 GB)
Output: products.csv  (committed; read by backend/db.js)

Run from this folder:  venv/bin/python off_import.py
Data licence: Open Database License (ODbL), credit "Open Food Facts contributors".
"""
import collections
import csv
import html
import re
import unicodedata

import pyarrow.parquet as pq

COLUMNS = [
    'code', 'product_name', 'brands', 'categories_tags', 'ingredients_text',
    'additives_tags', 'countries_tags', 'images', 'nutriscore_grade',
    'nova_group', 'allergens_tags', 'quantity', 'labels_tags', 'nutriments',
]
OUTPUT_FIELDS = [
    'product_id', 'product_name', 'brand', 'category', 'quantity', 'ingredients_text',
    'additives', 'image_url', 'nutriscore_grade', 'nova_group', 'allergens',
    'labels', 'sugars_100g', 'proteins_100g', 'saturated_fat_100g', 'energy_kcal_100g',
    'salt_100g',
]


def text_in(entries, langs=('en', 'main')):
    """Open Food Facts stores text per language: [{'lang': 'en', 'text': ...}, ...]"""
    by_lang = {e['lang']: clean(e['text']) for e in (entries or [])}
    return next((by_lang[l] for l in langs if by_lang.get(l)), '')


def clean(value):
    value = html.unescape(value or '')
    value = re.sub(r'<[^>]+>', ' ', value)
    value = value.replace('_', '')  # allergens are marked like _milk_
    return re.sub(r'\s+', ' ', value).strip()


def english_tag(tags):
    """Most specific English category tag, e.g. 'en:salty-snacks' -> 'Salty snacks'."""
    english = [t[3:] for t in (tags or []) if t.startswith('en:')]
    return english[-1].replace('-', ' ').capitalize() if english else ''


def brand_key(brand):
    """Group spelling variants: "Haldiram's" / "Haldiram", "Nestlé" / "Nestle"."""
    plain = unicodedata.normalize('NFKD', brand).encode('ascii', 'ignore').decode().lower()
    plain = re.sub(r"['’]s\b", '', plain)
    return re.sub(r'[^a-z0-9]', '', plain)


def front_image_url(code, images):
    """Selected front photo, 400px, from images.openfoodfacts.org."""
    selected = {i['key']: i for i in (images or []) if not i['key'].isdigit()}
    image = selected.get('front_en') or next(
        (v for k, v in selected.items() if k.startswith('front_')), None)
    if not image or image.get('rev') is None:
        return ''
    folder = '/'.join([code[0:3], code[3:6], code[6:9], code[9:]]) if len(code) > 8 else code
    return f"https://images.openfoodfacts.org/images/products/{folder}/{image['key']}.{image['rev']}.400.jpg"


def nutrition(nutriments):
    """Per-100 g values (per 100 ml for drinks): sugar, fat and salt levels, and claims like "high protein"."""
    per_100g = {n['name']: n['100g'] for n in (nutriments or []) if n.get('100g') is not None}
    kcal = per_100g.get('energy-kcal')
    if kcal is None:
        kj = per_100g.get('energy-kj', per_100g.get('energy'))
        kcal = kj / 4.184 if kj is not None else None
    salt = per_100g.get('salt')
    if salt is None and per_100g.get('sodium') is not None:
        salt = per_100g['sodium'] * 2.5

    def amount(value, limit, digits=1):
        return f'{round(value, digits):g}' if value is not None and 0 <= value <= limit else ''

    return {
        'sugars_100g': amount(per_100g.get('sugars'), 100),
        'proteins_100g': amount(per_100g.get('proteins'), 100),
        'saturated_fat_100g': amount(per_100g.get('saturated-fat'), 100),
        'energy_kcal_100g': amount(kcal, 900),
        'salt_100g': amount(salt, 100, 2),
    }


def main():
    parquet = pq.ParquetFile('food.parquet')
    products = []
    for batch in parquet.iter_batches(columns=COLUMNS, batch_size=100_000):
        for row in batch.to_pylist():
            if 'en:india' not in (row['countries_tags'] or []):
                continue
            name = text_in(row['product_name'])
            code = (row['code'] or '').strip()
            if not name or not code.isdigit():
                continue
            products.append({
                'product_id': code,
                'product_name': name,
                'brand': clean((row['brands'] or '').split(',')[0]),
                'category': english_tag(row['categories_tags']),
                'quantity': clean(row['quantity']),
                # English only: the grading rules are written for English labels
                'ingredients_text': text_in(row['ingredients_text'], ('en',)),
                'additives': ','.join(t[3:] for t in (row['additives_tags'] or []) if t.startswith('en:')),
                'image_url': front_image_url(code, row['images']),
                'nutriscore_grade': row['nutriscore_grade'] if row['nutriscore_grade'] in tuple('abcde') else '',
                'nova_group': row['nova_group'] or '',
                'allergens': ','.join(t[3:] for t in (row['allergens_tags'] or []) if t.startswith('en:')),
                # Front-of-pack labels such as "no-added-sugar", checked against the ingredients
                'labels': ','.join(t[3:] for t in (row['labels_tags'] or []) if t.startswith('en:')),
                **nutrition(row['nutriments']),
            })

    # Show every brand variant under its most common spelling
    spellings = collections.defaultdict(collections.Counter)
    for p in products:
        if p['brand']:
            spellings[brand_key(p['brand'])][p['brand']] += 1
    for p in products:
        if p['brand']:
            p['brand'] = spellings[brand_key(p['brand'])].most_common(1)[0][0]

    products.sort(key=lambda p: p['product_id'])
    with open('products.csv', 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=OUTPUT_FIELDS)
        writer.writeheader()
        writer.writerows(products)

    graded = sum(bool(p['ingredients_text']) for p in products)
    print(f'Saved {len(products)} products to products.csv ({graded} with an English ingredient list).')


if __name__ == '__main__':
    main()
