import React, { useState } from 'react';

const ALLOWED_PREFIX = 'https://images.openfoodfacts.org/';

// Product photo from Open Food Facts. Renders `fallback` when there is no photo
// or the photo fails to load, so a broken image icon never shows.
// `size` picks one of the sizes Open Food Facts serves (100, 200 or 400 px on the longer side).
// Ask for about 2-3x the size it is shown at, so photos stay sharp on phone screens.
export default function ProductImage({ src, alt, className, size = 400, fallback = null }) {
  const [failed, setFailed] = useState(false);
  const usable = typeof src === 'string' && src.startsWith(ALLOWED_PREFIX) && !failed;

  if (!usable) return fallback;

  return (
    <img
      src={src.replace(/\.400\.jpg$/, `.${size}.jpg`)}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
