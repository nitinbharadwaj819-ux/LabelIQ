import React, { useEffect, useState } from 'react';
import axios from 'axios';
import ProductImage from './ProductImage';
import { ProfileBadge } from './ProfileMatch';
import { NutritionLevels } from './Nutrition';
import { matchProfile } from './profile';
import EmptyState from './EmptyState';
import { additiveGrade, flagText, GradeTile, NutriScoreStrip, NovaBadge } from './foodScores';

const flagNames = (product) => [...new Set((product.hidden_ingredients || []).map((f) => f.exact_ingredient))];
// The grade's score (all added sugars count once), as sent by the API
const scoreOf = (product) => product.additive_score ?? flagNames(product).length;

function Compare({ ids, onRemove, onOpen, onBack, cleanName, profile }) {
  const [products, setProducts] = useState({}); // id -> product | 'error'

  useEffect(() => {
    const controller = new AbortController();
    ids.forEach((id) => {
      axios
        .get(`/api/products/${id}`, { signal: controller.signal, timeout: 70000 })
        .then((res) => setProducts((prev) => ({ ...prev, [id]: res.data })))
        .catch((err) => {
          if (err.code !== 'ERR_CANCELED') setProducts((prev) => ({ ...prev, [id]: 'error' }));
        });
    });
    return () => controller.abort();
  }, [ids]);

  const loaded = ids.map((id) => products[id]).filter((p) => p && p !== 'error');
  const graded = loaded.filter((p) => p.ingredients_text);
  const fewest = graded.length >= 2 ? Math.min(...graded.map(scoreOf)) : null;
  const fewestCount = graded.filter((p) => scoreOf(p) === fewest).length;
  // Additives every compared product shares are less interesting than the differences
  const shared = loaded.length >= 2
    ? new Set(flagNames(loaded[0]).filter((name) => loaded.every((p) => flagNames(p).includes(name))))
    : new Set();

  return (
    <section className="lq-wrap lq-page">
      <button type="button" className="lq-link" onClick={onBack}>Back to catalog</button>
      <h1 className="lq-page-title">Compare products</h1>

      {ids.length < 2 ? (
        <EmptyState
          title={ids.length === 1 ? 'Pick one more product' : 'Pick 2 or 3 products'}
          actions={<button type="button" className="lq-btn-primary" onClick={onBack}>Browse the catalog</button>}
        >
          Open a product and choose “Add to compare”. Their additives, sugar, fat and salt will sit side by side here.
        </EmptyState>
      ) : (
        <div className="lq-compare-grid" style={{ '--cols': ids.length }}>
          {ids.map((id) => {
            const p = products[id];
            if (!p) return <div key={id} className="lq-compare-col lq-muted">Loading…</div>;
            if (p === 'error') {
              return (
                <div key={id} className="lq-compare-col">
                  <p>Could not load this product.</p>
                  <button type="button" className="lq-link" onClick={() => onRemove(id)}>Remove from compare</button>
                </div>
              );
            }
            const flags = flagNames(p);
            const g = additiveGrade(scoreOf(p), Boolean(p.ingredients_text), flags.length);
            const isBest = fewest !== null && p.ingredients_text && scoreOf(p) === fewest && fewestCount === 1;
            return (
              <article key={id} className="lq-compare-col">
                <div className="lq-item-photo">
                  <ProductImage photo={p.photo_url} src={p.image_url} alt="" size={400} className="lq-packet" stand
                    fallback={<span className="lq-no-photo">No photo yet</span>} />
                </div>
                <div className="lq-strip">
                  <GradeTile grade={g.grade} />
                  <span className="lq-strip-text">
                    <span className="lq-strip-label">{!p.ingredients_text ? 'Not graded' : isBest ? 'Fewest additives' : 'Additive grade'}</span>
                    <strong>{flagText(Boolean(p.ingredients_text), flags.length)}</strong>
                  </span>
                </div>
                <div className="lq-compare-text">
                  <h2>
                    <button type="button" className="lq-link" onClick={() => onOpen(id)}>{cleanName(p.product_name)}</button>
                  </h2>
                  <p className="lq-muted">{p.brand}</p>
                  <ProfileBadge match={matchProfile(p, profile, Boolean(p.ingredients_text))} />

                  <h3>Flagged</h3>
                  {!p.ingredients_text ? (
                    <p>{p.ingredients_unreadable ? 'Ingredient list can’t be read' : 'No ingredient list'}</p>
                  ) : flags.length === 0 ? (
                    <p>None</p>
                  ) : (
                    <ul className="lq-compare-flags">
                      {flags.map((name) => (
                        <li key={name} className={shared.has(name) ? 'is-shared' : ''}>{name}</li>
                      ))}
                    </ul>
                  )}

                  <h3>Sugar, fat and salt per 100 {p.nutrition?.drink ? 'ml' : 'g'}</h3>
                  {p.nutrition ? <NutritionLevels nutrition={p.nutrition} /> : <p>Not available</p>}

                  <h3>Nutri-Score</h3>
                  <NutriScoreStrip grade={p.nutriscore_grade} />

                  <h3>Processing</h3>
                  <NovaBadge group={p.nova_group} />

                  <h3>Allergens</h3>
                  <p>{p.allergens || 'None listed'}</p>
                  {p.traces && <p>May contain: {p.traces}</p>}

                  <button type="button" className="lq-link" onClick={() => onRemove(id)}>Remove from compare</button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {shared.size > 0 && (
        <p className="lq-muted">Lighter additives appear in every product being compared.</p>
      )}
    </section>
  );
}

export default Compare;
