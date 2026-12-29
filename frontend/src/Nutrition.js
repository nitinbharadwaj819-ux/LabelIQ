import React from 'react';
import { inWords } from './words';

// Sugar, saturated fat and salt levels, worked out by the API (backend/nutrition.js)
const NUTRIENTS = [
  { key: 'sugar', label: 'Sugar' },
  { key: 'saturated_fat', label: 'Saturated fat' },
  { key: 'salt', label: 'Salt' }
];
const LEVELS = { high: 'High', medium: 'Medium', low: 'Low' };

// "High in sugar and salt", for product cards and rows
export function HighIn({ high }) {
  if (!high || high.length === 0) return null;
  return <span className="lq-high">High in {inWords(high)}</span>;
}

// 9.4 -> "9½ teaspoons"
function spoonText(amount) {
  const halves = Math.round(amount * 2);
  if (halves === 0) return 'Hardly any';
  const number = `${Math.floor(halves / 2) || ''}${halves % 2 ? '½' : ''}`;
  return `${number} teaspoon${halves <= 2 ? '' : 's'}`;
}

function Spoon({ half }) {
  return (
    <svg className="lq-spoon" viewBox="0 0 20 46" aria-hidden="true">
      <path d="M10 19v24" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
      <ellipse cx="10" cy="11.5" rx="7.5" ry="9.5" fill={half ? '#ffffff' : 'currentColor'} stroke="currentColor" strokeWidth="2.4" />
      {half && <path d="M2.5 11.5a7.5 9.5 0 0 0 15 0z" fill="currentColor" />}
    </svg>
  );
}

function Spoons({ amount }) {
  const halves = Math.round(amount * 2);
  if (halves === 0) return null;
  return (
    <div className="lq-spoons">
      {Array.from({ length: Math.ceil(halves / 2) }, (_, i) => <Spoon key={i} half={i * 2 + 1 === halves} />)}
    </div>
  );
}

export function NutritionLevels({ nutrition }) {
  return (
    <dl className="lq-levels">
      {NUTRIENTS.filter(({ key }) => nutrition[key]).map(({ key, label }) => (
        <div key={key} className={`is-${nutrition[key].level}`}>
          <dt>{label}</dt>
          <dd><strong>{LEVELS[nutrition[key].level]}</strong> {nutrition[key].amount} g</dd>
        </div>
      ))}
    </dl>
  );
}

// The full version for a product pop-up
export function NutritionPanel({ nutrition }) {
  if (!nutrition) return null;
  const { sugar, drink } = nutrition;
  const pack = sugar?.pack && !(sugar.pack.unit === 'g' && sugar.pack.size === 100) ? sugar.pack : null;
  return (
    <section className="lq-nutrition" aria-labelledby="lq-levels-heading">
      <h3 id="lq-levels-heading">{sugar ? 'How much sugar, fat and salt' : 'How much fat and salt'}</h3>
      {sugar && (
        <>
          <p className="lq-nutrition-sugar">
            <strong>{sugar.amount === 0 ? 'No sugar' : `${spoonText(sugar.teaspoons)}${sugar.teaspoons < 0.25 ? ' sugar' : ' of sugar'}`}</strong>{' '}
            in {drink ? 'a 250 ml glass' : '100 g'}
          </p>
          <Spoons amount={sugar.teaspoons} />
          {pack && pack.teaspoons >= 0.25 && (
            <p>The whole {pack.size} {pack.unit} pack has {spoonText(pack.teaspoons)}.</p>
          )}
        </>
      )}
      <NutritionLevels nutrition={nutrition} />
      <p className="lq-muted">
        Amounts are per 100 {drink ? 'ml' : 'g'}.{sugar && sugar.amount > 0 ? ' Sugar includes what is naturally in milk and fruit.' : ''}{' '}
        The additive grade doesn’t count any of this.
      </p>
    </section>
  );
}
