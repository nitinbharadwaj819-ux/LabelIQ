import React, { useState } from 'react';

const ALLOWED_PREFIX = 'https://images.openfoodfacts.org/';
const OWN_PHOTO = /^\/photos\/\d+\.avif$/;

// Product photo. Tries LabelIQ's clean photo (`photo`: background removed, on white) first,
// then the Open Food Facts photo (`src`), then renders `fallback`, so a broken image icon
// never shows. Browsers that can't show AVIF fall through to the Open Food Facts photo.
// `size` picks one of the sizes Open Food Facts serves (100, 200 or 400 px on the longer side).
// Ask for about 2-3x the size it is shown at, so photos stay sharp on phone screens.
export default function ProductImage({ photo, src, alt, className, size = 400, fallback = null }) {
  const candidates = [
    typeof photo === 'string' && OWN_PHOTO.test(photo) ? photo : null,
    typeof src === 'string' && src.startsWith(ALLOWED_PREFIX) ? src.replace(/\.400\.jpg$/, `.${size}.jpg`) : null
  ].filter(Boolean);
  // Remember which addresses failed, so reusing this element for another product starts fresh
  const [failed, setFailed] = useState([]);
  const current = candidates.find((url) => !failed.includes(url));

  if (!current) return fallback;

  return (
    <img
      key={current}
      src={current}
      alt={alt}
      className={`${className || ''}${current === photo ? ' lq-photo-clean' : ''}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed((list) => [...list, current])}
    />
  );
}
