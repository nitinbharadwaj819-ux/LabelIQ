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

// Claim vs. Reality: each front-of-pack promise next to the ingredient-list evidence
function ClaimCards({ claims, headingId = 'lq-claims-heading' }) {
  if (!Array.isArray(claims) || claims.length === 0) return null;
  return (
    <section className="lq-claims" aria-labelledby={headingId}>
      <h3 id={headingId} className="lq-modal-h3">Claim vs. Reality</h3>
      <div className="lq-claim-list">
        {claims.map((c) => {
          const status = STATUS[c.status] || STATUS['half-truth'];
          return (
            <article key={`${c.id}-${c.claim}`} className={`lq-claim lq-claim-${c.status}`}>
              <div className="lq-claim-side">
                <div className="lq-claim-kicker">The claim</div>
                <div className="lq-claim-quote">“{c.claim}”</div>
                <span className="lq-claim-pill">
                  <span aria-hidden="true">{status.icon}</span> {status.label}
                </span>
                <div className="lq-claim-source">{SOURCE[c.source] || ''}</div>
              </div>
              <div className="lq-claim-side lq-claim-reality">
                <div className="lq-claim-kicker">The reality</div>
                {c.reality.length > 0 ? (
                  <ul>
                    {c.reality.map((r) => (
                      <li key={`${r.name}-${r.detail}`}>
                        <span className="lq-claim-evidence">{r.name}</span>
                        <span className="lq-claim-where">{r.detail}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="lq-claim-none">Nothing in the ingredient list contradicts it.</p>
                )}
              </div>
              <p className="lq-claim-verdict">{c.verdict}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default ClaimCards;
