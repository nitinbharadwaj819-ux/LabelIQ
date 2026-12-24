import React from 'react';

// Nutri-Score and NOVA values come from Open Food Facts, which calculates them.
export const NUTRI_GRADES = ['a', 'b', 'c', 'd', 'e'];

export const NOVA_GROUPS = {
  1: { label: 'Unprocessed or minimally processed', short: 'Minimally processed' },
  2: { label: 'Processed culinary ingredient', short: 'Culinary ingredient' },
  3: { label: 'Processed food', short: 'Processed' },
  4: { label: 'Ultra-processed food', short: 'Ultra-processed' }
};

export function nutriGrade(value) {
  const v = String(value || '').toLowerCase();
  return NUTRI_GRADES.includes(v) ? v : null;
}

export function novaGroup(value) {
  const n = Number(value);
  return NOVA_GROUPS[n] ? n : null;
}

// Five-letter strip with the product's letter raised, like on packets in Europe.
export function NutriScoreStrip({ grade }) {
  const g = nutriGrade(grade);
  if (!g) return <span className="lq-score-missing">Not available</span>;
  return (
    <div className="lq-ns-strip" role="img" aria-label={`Nutri-Score ${g.toUpperCase()}`}>
      {NUTRI_GRADES.map((letter) => (
        <span key={letter} className={`lq-ns-cell ns-${letter} ${letter === g ? 'is-active' : ''}`} aria-hidden="true">
          {letter.toUpperCase()}
        </span>
      ))}
    </div>
  );
}

export function NovaBadge({ group }) {
  const n = novaGroup(group);
  if (!n) return <span className="lq-score-missing">Not available</span>;
  return (
    <div className="lq-nova">
      <span className={`lq-nova-num nova-${n}`} aria-hidden="true">{n}</span>
      <span>
        <strong>NOVA {n}</strong>
        <span className="lq-nova-label">{NOVA_GROUPS[n].label}</span>
      </span>
    </div>
  );
}

// Same thresholds as the backend (labelAuditor.js getSafetyGrade). score counts all added
// sugars once; flagCount (every flagged ingredient) is only used for the label.
export function additiveGrade(score, hasIngredients, flagCount = score) {
  if (!hasIngredients) return { grade: '?', label: 'Not graded', className: 'grade-unknown' };
  if (score === 0) return { grade: 'A', label: 'No tracked additives found', className: 'grade-A' };
  const label = `${flagCount} flagged ingredient${flagCount === 1 ? '' : 's'}`;
  if (score === 1) return { grade: 'B', label, className: 'grade-B' };
  if (score === 2) return { grade: 'C', label, className: 'grade-C' };
  if (score <= 4) return { grade: 'D', label, className: 'grade-D' };
  return { grade: 'F', label, className: 'grade-F' };
}
