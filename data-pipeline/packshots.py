"""Make clean product photos: each Open Food Facts front photo with its background
removed, centred on a white square (like a shop's packshot).

Uses Apple Vision's subject lifting through packshot.swift, so it runs on macOS 14+ only.
The app works without these photos: products without one show the Open Food Facts photo.

Input:  products.csv (image_url column)
Output: photos/<product_id>.avif (600 x 600, served by the app at /photos/)
        photos/report.csv (what the cut-out found, for reviewing results)
Review: photo-rejects.txt lists products whose cut-out came out worse than the
        original photo (usually a picture printed on the pack was cut out instead
        of the pack). They keep the original photo.

Run from this folder:  python3 packshots.py [--force]
Photos: Open Food Facts contributors, CC BY-SA 3.0. The edited versions are shared
under the same licence.
"""
import concurrent.futures
import csv
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ORIGINALS = os.path.join(HERE, 'photo-originals')  # full-size downloads, not in Git
PHOTOS = os.path.join(HERE, 'photos')
TOOL = os.path.join(HERE, 'packshot')
USER_AGENT = 'LabelIQ/1.0 (+https://labeliq-lucs.onrender.com)'
SIZE, QUALITY = '600', '0.55'

# Cut-outs that are probably wrong keep the original photo instead
MIN_COVER = 0.12  # the subject found is a small part of the photo (a hand, a sticker)
REJECTS_FILE = os.path.join(HERE, 'photo-rejects.txt')
REPORT = os.path.join(PHOTOS, 'report.csv')


def read_rejects():
    if not os.path.exists(REJECTS_FILE):
        return set()
    with open(REJECTS_FILE, encoding='utf-8') as f:
        return {line.split('#')[0].strip() for line in f} - {''}


def read_report():
    """The last run's rows, so photos kept from it keep their numbers in the report."""
    if not os.path.exists(REPORT):
        return {}
    with open(REPORT, newline='', encoding='utf-8') as f:
        return {row['product_id']: row for row in csv.DictReader(f)}


def build_tool():
    if not os.path.exists(TOOL) or os.path.getmtime(TOOL) < os.path.getmtime(TOOL + '.swift'):
        subprocess.run(['swiftc', '-O', '-o', TOOL, TOOL + '.swift'], check=True)


def download(url, path):
    """curl rather than urllib: it uses the system's certificates on every Python install."""
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location', '--max-time', '90',
                    '--retry', '2', '-A', USER_AGENT, '-o', path + '.part', url], check=True)
    os.replace(path + '.part', path)


def parse(stdout):
    """'OK instances=1 cover=0.885 box=1.00x0.96 edge=yes upscale=1.29' -> dict"""
    parts = stdout.split()
    info = {'status': parts[0] if parts else 'ERR'}
    for part in parts[1:]:
        if '=' in part:
            key, value = part.split('=', 1)
            info[key] = value
    return info


def process(product, force, rejects, previous):
    pid = product['product_id']
    out = os.path.join(PHOTOS, f'{pid}.avif')
    original = os.path.join(ORIGINALS, f'{pid}.jpg')
    if pid in rejects:
        if os.path.exists(out):
            os.remove(out)
        return {'product_id': pid, 'name': product['product_name'], 'status': 'REJECTED in review'}
    if os.path.exists(out) and not force:
        return previous.get(pid) or {'product_id': pid, 'name': product['product_name'], 'status': 'OK'}
    try:
        download(product['image_url'].replace('.400.jpg', '.full.jpg'), original)
        result = subprocess.run([TOOL, original, out, SIZE, QUALITY], capture_output=True, text=True, timeout=120)
        info = parse(result.stdout.strip())
    except Exception as error:  # network or tool failure: this product keeps its original photo
        info = {'status': f'ERR {type(error).__name__}'}
    if info['status'] == 'OK' and float(info.get('cover', 0)) < MIN_COVER:
        info['status'] = 'REJECTED small subject'
    if info['status'] != 'OK' and os.path.exists(out):
        os.remove(out)
    return {'product_id': pid, 'name': product['product_name'], **info}


def main():
    force = '--force' in sys.argv
    os.makedirs(ORIGINALS, exist_ok=True)
    os.makedirs(PHOTOS, exist_ok=True)
    build_tool()
    rejects, previous = read_rejects(), read_report()
    with open(os.path.join(HERE, 'products.csv'), newline='', encoding='utf-8') as f:
        products = [p for p in csv.DictReader(f) if p['image_url']]

    rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for i, row in enumerate(pool.map(lambda p: process(p, force, rejects, previous), products), 1):
            rows.append(row)
            if i % 100 == 0:
                print(f'{i}/{len(products)}', flush=True)

    fields = ['product_id', 'name', 'status', 'instances', 'cover', 'box', 'edge', 'upscale']
    with open(REPORT, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(sorted(rows, key=lambda r: r['product_id']))
    made = sum(r['status'] == 'OK' for r in rows)
    print(f'{made} of {len(products)} products have a clean photo in photos/.')


if __name__ == '__main__':
    main()
