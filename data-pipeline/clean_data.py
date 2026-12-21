# LEGACY: BigBasket pipeline. The website now uses off_import.py (Open Food Facts).
import pandas as pd
import re

def clean_ingredient_text(text):
    # 1. Safely convert ANYTHING to a string
    text_str = str(text).lower()
    
    if text_str in ['nan', 'none', '']:
        return ""
    
    # 2. Strip HTML tags (like <br> or <p>) often found in BigBasket descriptions
    text_str = re.sub(r'<[^>]+>', ' ', text_str)
    
    # Remove percentages (e.g., "12%", "1.5 %")
    text_str = re.sub(r'\b\d+(\.\d+)?\s*%', '', text_str)
    
    # Remove everything inside parentheses ONLY
    text_str = re.sub(r'\(.*?\)', '', text_str)
    
    # Remove special characters but keep letters, numbers, commas, and spaces
    text_str = re.sub(r'[^a-z0-9,\s]', '', text_str)
    
    # Split by comma, strip extra whitespace, and remove empty strings
    ingredients = [i.strip() for i in text_str.split(',')]
    clean_ingredients = [i for i in ingredients if i]
    
    return ", ".join(clean_ingredients)

def main():
    print("Loading BigBasket Indian Supermarket dataset...")
    
    # 1. Read the newly downloaded Kaggle CSV instead of the Parquet file
    try:
        df = pd.read_csv('BigBasket Products.csv')
    except FileNotFoundError:
        print("Error: 'BigBasket Products.csv' not found. Ensure it is in the data-pipeline folder.")
        return
    
    # 2. Rename BigBasket columns to match your Label Q MySQL schema perfectly
   # 2. Force original columns to lowercase, then rename to match Label Q's schema
    df.columns = df.columns.str.strip().str.lower()
    
    df = df.rename(columns={
        'product': 'product_name',
        'brand': 'brands',
        'category': 'categories',
        'description': 'ingredients_text'
    })
    # 3. Generate a mock product_id (code) since BigBasket doesn't use barcodes in this file
    df['code'] = df.index + 100000 
    
    # 4. Filter for snacks and drop empty rows
    df = df.dropna(subset=['product_name', 'brands', 'ingredients_text', 'categories'])
    df = df[df['categories'].str.contains('snacks|sweets|biscuits|namkeen', case=False, na=False)]
    
    # Print the brands to the terminal to verify the local filter worked
    print("\n--- Verified Local Brands Found ---")
    print(df['brands'].unique()[:15].tolist())
    print("-----------------------------------\n")
    
    # Process up to 5,000 rows to keep your database fast
    df = df.head(5000).copy()
    print(f"Indian products ready for processing: {len(df)}")
    
    print("Applying NLP regex cleaning to ingredient lists...")
    df['clean_ingredients'] = df['ingredients_text'].apply(clean_ingredient_text)
    
    output_filename = 'cleaned_snacks_mvp.csv'
    df.to_csv(output_filename, index=False)
    print(f"Success! Data saved to {output_filename}.")

if __name__ == "__main__":
    main()