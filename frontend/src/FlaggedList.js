import React from 'react';
import { kindOf } from './additives';

// What was flagged and why, grouped by kind. An ingredient without a mark isn't in the printed
// text: Open Food Facts lists its code separately.
function FlaggedList({ items, marks }) {
  const marked = new Set((marks || []).map((m) => m.name));
  const groups = new Map();
  items.forEach((item) => {
    const { title } = kindOf(item.risk_category);
    groups.set(title, [...(groups.get(title) || []), item]);
  });
  return (
    <dl className="lq-flagged">
      {[...groups].map(([title, group]) => (
        <div key={title} className="lq-flagged-group">
          <dt>{title}</dt>
          {group.map((item) => (
            <dd key={item.exact_ingredient}>
              {item.slug
                ? <a href={`/ingredient/${item.slug}`}><strong>{item.exact_ingredient}</strong></a>
                : <strong>{item.exact_ingredient}</strong>}
              {item.note && <span>{item.note}</span>}
              {marks && !marked.has(item.exact_ingredient) && <span>Listed as an additive code on Open Food Facts.</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

export default FlaggedList;
