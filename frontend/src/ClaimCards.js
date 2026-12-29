import React from 'react';

const STATUS = {
  misleading: { label: 'Misleading', icon: '✕' },
  'half-truth': { label: 'Half-truth', icon: '!' },
  verified: { label: 'Verified', icon: '✓' }
};

const SOURCE = {
  name: 'In the product name',
  label: 'Label on the pack (from Open Food Facts)',
  front: 'From the front of the pack'
};

// Each front-of-pack promise with the ingredient-list evidence for or against it
function ClaimCards({ claims, headingId = 'lq-claims-heading' }) {
  if (!Array.isArray(claims) || claims.length === 0) return null;
  return (
    <section className="lq-claims" aria-labelledby={headingId}>
      <h3 id={headingId}>Claim vs. Reality</h3>
      <div className="lq-claim-list">
        {claims.map((c) => {
          const status = STATUS[c.status] || STATUS['half-truth'];
          return (
            <article key={`${c.id}-${c.claim}`} className={`lq-claim is-${c.status}`}>
              <h4>“{c.claim}”</h4>
              <p className="lq-claim-status">
                <span aria-hidden="true">{status.icon}</span> {status.label}
              </p>
              <p>{c.verdict}</p>
              {c.reality.length > 0 && (
                <ul>
                  {c.reality.map((r) => (
                    <li key={`${r.name}-${r.detail}`}><strong>{r.name}</strong> {r.detail}</li>
                  ))}
                </ul>
              )}
              <p className="lq-muted">{SOURCE[c.source] || ''}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default ClaimCards;
