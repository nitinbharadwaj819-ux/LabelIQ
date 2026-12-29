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

// LabelIQ's own grade is a square tile and Nutri-Score is a round letter, so the two
// A-to-something scales are not mistaken for each other.
export function GradeTile({ grade, large = false }) {
  const known = grade && grade !== '?';
  return (
    <span
      className={`lq-grade grade-${known ? grade : 'unknown'} ${large ? 'is-large' : ''}`}
      role="img"
      aria-label={known ? `Additive grade ${grade}` : 'Not graded'}
    >
      {known ? grade : '?'}
    </span>
  );
}

export function NutriLetter({ grade }) {
  const g = nutriGrade(grade);
  if (!g) return null;
  return (
    <span className="lq-nutri">
      Nutri-Score <span className={`lq-nutri-letter ns-${g}`}>{g.toUpperCase()}</span>
    </span>
  );
}

// Five-letter strip with the product's letter raised, like on packets in Europe.
export function NutriScoreStrip({ grade }) {
  const g = nutriGrade(grade);
  if (!g) return <span className="lq-muted">Not available</span>;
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
  if (!n) return <span className="lq-muted">Not available</span>;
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

// The short version for a shelf edge, next to the grade
export const flagText = (graded, count) =>
  (!graded ? 'No ingredient list' : count > 0 ? `${count} flagged` : 'Nothing flagged');

// Same thresholds as the backend (labelAuditor.js getSafetyGrade). score counts all added
// sugars once; flagCount (every flagged ingredient) is only used for the label.
export function additiveGrade(score, hasIngredients, flagCount = score) {
  if (!hasIngredients) return { grade: '?', label: 'Not graded' };
  if (score === 0) return { grade: 'A', label: 'No tracked additives found' };
  const label = `${flagCount} flagged ingredient${flagCount === 1 ? '' : 's'}`;
  if (score === 1) return { grade: 'B', label };
  if (score === 2) return { grade: 'C', label };
  if (score <= 4) return { grade: 'D', label };
  return { grade: 'F', label };
}
