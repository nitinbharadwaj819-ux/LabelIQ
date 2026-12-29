import React from 'react';

// One set of line icons, drawn on a 24px grid with the same stroke. They always sit next to a
// word or inside a labelled button, so screen readers skip them.
const PATHS = {
  catalog: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
  insights: <path d="M4 20V11M10 20V4M16 20v-6M21 20H3" />,
  scan: <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5a1.5 1.5 0 0 1 1.5 1.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8.5v7M12 8.5v7M16 8.5v7" />,
  basket: <path d="M3 9.5h18l-2 10.5H5L3 9.5ZM7.5 9.5 11 3.5M16.5 9.5 13 3.5M9.5 13.5v3M14.5 13.5v3" />,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></>,
  search: <><circle cx="10.5" cy="10.5" r="7" /><path d="M21 21l-5.2-5.2" /></>,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  share: <path d="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8.5h14V12" />,
  packet: <path d="M6 3.5h12l-1 3 1.5 5.5L17 17.5l1 3H6l1-3L5.5 12 7 6.5l-1-3ZM7 6.5h10M7 17.5h10" />
};

export function Icon({ name, size = 22 }) {
  return (
    <svg className="lq-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

// Where a product in a list has no photo
export const NoRowPhoto = () => <span className="lq-row-photo"><Icon name="packet" size={26} /></span>;
