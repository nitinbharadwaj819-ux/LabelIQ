import React, { useState } from 'react';

const ALLOWED_PREFIX = 'https://images.openfoodfacts.org/';
const OWN_PHOTO = /^\/photos\/\d+\.avif$/;

// Clean photos are square, with the packet in the middle of a white background. This is how much
// white is under the packet (0 to 1 of the height), so it can be lowered to stand on the shelf.
function blankBelow(img) {
  const n = 60;
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);
  for (let y = n - 1; y >= 0; y -= 1) {
    let packet = 0;
    for (let i = y * n * 4; i < (y + 1) * n * 4; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] < 660) packet += 1;
    }
    if (packet >= 3) return (n - 1 - y) / n;
  }
  return 0;
}

// Product photo. Tries LabelIQ's clean photo (`photo`: background removed, on white) first,
// then the Open Food Facts photo (`src`), then renders `fallback`, so a broken image icon
// never shows. Browsers that can't show AVIF fall through to the Open Food Facts photo.
// `size` picks one of the sizes Open Food Facts serves (100, 200 or 400 px on the longer side).
// Ask for about 2-3x the size it is shown at, so photos stay sharp on phone screens.
// `stand` lowers a clean photo so the packet stands on the bottom edge of its box.
export default function ProductImage({ photo, src, alt, className, size = 400, fallback = null, stand = false }) {
  const candidates = [
    typeof photo === 'string' && OWN_PHOTO.test(photo) ? photo : null,
    typeof src === 'string' && src.startsWith(ALLOWED_PREFIX) ? src.replace(/\.400\.jpg$/, `.${size}.jpg`) : null
  ].filter(Boolean);
  // Remember which addresses failed, so reusing this element for another product starts fresh
  const [failed, setFailed] = useState([]);
  const current = candidates.find((url) => !failed.includes(url));

  if (!current) return fallback;

  const lower = (e) => {
    try {
      e.currentTarget.style.transform = `translateY(${(blankBelow(e.currentTarget) * 100).toFixed(1)}%)`;
    } catch {
      // the browser doesn't allow reading pixels: the packet stays centred
    }
  };

  return (
    <img
      key={current}
      src={current}
      alt={alt}
      className={`${className || ''}${current === photo ? ' lq-photo-clean' : ''}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={stand && current === photo ? lower : undefined}
      onError={() => setFailed((list) => [...list, current])}
    />
  );
}
