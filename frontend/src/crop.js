// The crop box, as fractions of the photo (0 to 1), so the same box fits the live camera
// picture and the photo taken from it, whatever size they are shown at
export const START_BOX = { left: 0.08, top: 0.32, right: 0.92, bottom: 0.68 };
export const MIN_SIZE = 0.12;

export const CORNERS = [
  { x: 'left', y: 'top', label: 'Top left corner' },
  { x: 'right', y: 'top', label: 'Top right corner' },
  { x: 'left', y: 'bottom', label: 'Bottom left corner' },
  { x: 'right', y: 'bottom', label: 'Bottom right corner' }
];

const between = (value, min, max) => Math.min(max, Math.max(min, value));

// Slides the whole box, stopping at the edges of the photo
export function moveBox(box, dx, dy) {
  const x = between(dx, -box.left, 1 - box.right);
  const y = between(dy, -box.top, 1 - box.bottom);
  return { left: box.left + x, right: box.right + x, top: box.top + y, bottom: box.bottom + y };
}

// Drags one corner; the opposite one stays where it is
export function resizeBox(box, corner, dx, dy) {
  const next = { ...box };
  next[corner.x] = corner.x === 'left'
    ? between(box.left + dx, 0, box.right - MIN_SIZE)
    : between(box.right + dx, box.left + MIN_SIZE, 1);
  next[corner.y] = corner.y === 'top'
    ? between(box.top + dy, 0, box.bottom - MIN_SIZE)
    : between(box.bottom + dy, box.top + MIN_SIZE, 1);
  return next;
}

// The part of a photo inside the box, in pixels
export function cropArea(box, width, height) {
  const x = Math.round(box.left * width);
  const y = Math.round(box.top * height);
  return {
    x, y,
    width: Math.max(1, Math.round(box.right * width) - x),
    height: Math.max(1, Math.round(box.bottom * height) - y)
  };
}
