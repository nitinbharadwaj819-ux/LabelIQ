import React, { useEffect, useState } from 'react';
import axios from 'axios';
import ProductImage from './ProductImage';
import { ProfileBadge } from './ProfileMatch';
import { matchProfile } from './profile';
import { additiveGrade, NutriScoreStrip, NovaBadge } from './foodScores';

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
    <section className="lq-compare">
      <button type="button" className="lq-report-link lq-about-back" onClick={onBack}>
        ← Back to catalog
      </button>
      <h1 className="lq-compare-title">Compare products</h1>

      {ids.length < 2 ? (
        <div className="lq-empty-state">
          Open a product and choose <strong>Add to compare</strong>. You can compare up to 3 products side by side.
        </div>
      ) : (
        <div className="lq-compare-grid" style={{ '--cols': ids.length }}>
          {ids.map((id) => {
            const p = products[id];
            if (!p) return <div key={id} className="lq-compare-col lq-compare-loading">Loading…</div>;
            if (p === 'error') {
              return (
                <div key={id} className="lq-compare-col">
                  <p>Could not load this product.</p>
                  <button type="button" className="lq-btn-secondary" onClick={() => onRemove(id)}>Remove</button>
                </div>
              );
            }
            const flags = flagNames(p);
            const g = additiveGrade(scoreOf(p), Boolean(p.ingredients_text), flags.length);
            const isBest = fewest !== null && p.ingredients_text && scoreOf(p) === fewest && fewestCount === 1;
            return (
              <article key={id} className={`lq-compare-col ${isBest ? 'is-best' : ''}`}>
                {isBest && <span className="lq-compare-best">Fewest additives</span>}
                <div className="lq-compare-photo">
                  <ProductImage photo={p.photo_url} src={p.image_url} alt="" size={400} className="lq-card-photo" />
                </div>
                <div className="lq-card-brand">{p.brand}</div>
                <button type="button" className="lq-compare-name" onClick={() => onOpen(id)}>
                  {cleanName(p.product_name)}
                </button>

                <div className="lq-compare-row">
                  <span className={`lq-about-grade ${g.className}`} aria-label={`Additive grade ${g.grade}`}>{g.grade}</span>
                  <span>{g.label}</span>
                </div>

                <ProfileBadge match={matchProfile(p, profile, Boolean(p.ingredients_text))} />

                <div className="lq-score-label">Flagged additives</div>
                {!p.ingredients_text ? (
                  <p className="lq-compare-muted">{p.ingredients_unreadable ? 'Ingredient list can’t be read' : 'No ingredient list'}</p>
                ) : flags.length === 0 ? (
                  <p className="lq-compare-muted">None</p>
                ) : (
                  <ul className="lq-compare-flags">
                    {flags.map((name) => (
                      <li key={name} className={shared.has(name) ? 'is-shared' : ''}>{name}</li>
                    ))}
                  </ul>
                )}

                <div className="lq-score-label">Nutri-Score</div>
                <NutriScoreStrip grade={p.nutriscore_grade} />

                <div className="lq-score-label">Processing</div>
                <NovaBadge group={p.nova_group} />

                <div className="lq-score-label">Allergens</div>
                <p className="lq-compare-muted">{p.allergens || 'None listed'}</p>
                {p.traces && <p className="lq-compare-muted">May contain: {p.traces}</p>}

                <button type="button" className="lq-report-link" onClick={() => onRemove(id)}>
                  Remove from compare
                </button>
              </article>
            );
          })}
        </div>
      )}
      {shared.size > 0 && (
        <p className="lq-score-note">Greyed-out additives appear in every product being compared.</p>
      )}
    </section>
  );
}

export default Compare;
