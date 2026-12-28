import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import ProductImage from './ProductImage';
import { ProfilePanel } from './ProfileMatch';
import { matchProfile } from './profile';
import ClaimCards from './ClaimCards';
import { NutriScoreStrip, NovaBadge, additiveGrade, nutriGrade } from './foodScores';

const REPORT_REASONS = [
  { value: 'ingredients', label: 'Ingredients are wrong or out of date' },
  { value: 'grade', label: 'The grade or a flagged additive looks wrong' },
  { value: 'photo', label: 'Wrong product photo' },
  { value: 'other', label: 'Something else' }
];

function ReportProblem({ productId }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('idle'); // 'idle' | 'sending' | 'sent' | 'error'
  const [errorText, setErrorText] = useState('');

  if (status === 'sent') {
    return (
      <p className="lq-report-done" role="status">
        Thanks! Your report was sent and will be reviewed.
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" className="lq-report-link" onClick={() => setOpen(true)}>
        Report a problem with this product
      </button>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!reason) {
      setStatus('error');
      setErrorText('Please choose what is wrong.');
      return;
    }
    setStatus('sending');
    try {
      await axios.post('/api/report', { productId: String(productId), reason, note: note.trim() }, { timeout: 70000 });
      setStatus('sent');
    } catch (err) {
      setStatus('error');
      setErrorText(err.response?.data?.error || 'Could not send the report. Please try again.');
    }
  };

  const fixOnOpenFoodFacts = reason === 'ingredients' || reason === 'photo';

  return (
    <form className="lq-report-form" onSubmit={submit}>
      <fieldset>
        <legend>What’s wrong?</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r.value} className="lq-report-option">
            <input
              type="radio"
              name="report-reason"
              value={r.value}
              checked={reason === r.value}
              onChange={() => setReason(r.value)}
            />
            {r.label}
          </label>
        ))}
      </fieldset>

      {fixOnOpenFoodFacts && (
        <p className="lq-report-hint">
          Tip: you can also fix this directly on{' '}
          <a href={`https://world.openfoodfacts.org/product/${productId}`} target="_blank" rel="noreferrer">
            Open Food Facts
          </a>
          . LabelIQ picks up corrections when its data is refreshed.
        </p>
      )}

      <label className="lq-report-note">
        Details (optional)
        <textarea
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. The packet now lists palm oil"
        />
      </label>

      {status === 'error' && <p className="lq-report-error" role="alert">{errorText}</p>}

      <div className="lq-report-actions">
        <button type="submit" className="lq-btn-primary" disabled={status === 'sending'}>
          {status === 'sending' ? 'Sending…' : 'Send report'}
        </button>
        <button type="button" className="lq-btn-secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ShareButton({ product, cleanName }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/product/${product.product_id}`;
    const title = `${cleanName(product.product_name)} on LabelIQ`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `Check what’s inside ${cleanName(product.product_name)}:`, url });
      } catch {
        // closed the share sheet
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link:', url);
    }
  };
  return (
    <button type="button" className="lq-chip-btn" onClick={share}>
      {copied ? 'Link copied ✓' : 'Share'}
    </button>
  );
}

function Alternatives({ product, cleanName, onOpenProduct, profile, match }) {
  const [items, setItems] = useState([]);
  const productId = product.product_id;
  const avoid = profile.join(',');

  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    axios
      .get(`/api/products/${productId}/alternatives`, { params: avoid ? { avoid } : {}, signal: controller.signal, timeout: 70000 })
      .then((res) => setItems(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
    return () => controller.abort();
  }, [productId, avoid]);

  if (items.length === 0) return null;
  const swap = match && (match.status === 'avoid' || match.status === 'may');
  return (
    <section className="lq-modal-section" aria-labelledby="lq-alt-heading">
      <h3 id="lq-alt-heading" className="lq-modal-h3">
        {swap ? 'Fits your profile' : product.ingredients_text ? 'Fewer additives' : 'Graded options'} in {product.category}
      </h3>
      <div className="lq-alt-list">
        {items.map((alt) => {
          const g = additiveGrade(Number(alt.risk_count) || 0, true);
          const ns = nutriGrade(alt.nutriscore_grade);
          return (
            <button key={alt.product_id} type="button" className="lq-alt-card" onClick={() => onOpenProduct(alt.product_id)}>
              <ProductImage photo={alt.photo_url} src={alt.image_url} alt="" size={200} className="lq-alt-photo"
                fallback={<span className="lq-alt-photo lq-alt-photo-empty" aria-hidden="true" />} />
              <span className="lq-alt-text">
                <span className="lq-alt-name">{cleanName(alt.product_name)}</span>
                <span className="lq-alt-brand">{alt.brand}</span>
              </span>
              <span className="lq-alt-badges">
                <span className={`lq-alt-grade ${g.className}`} aria-label={`Additive grade ${g.grade}`}>{g.grade}</span>
                {ns && <span className={`lq-mini-badge ns-${ns}`}>Nutri-Score {ns.toUpperCase()}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function NotFound({ code, onScanLabel }) {
  return (
    <div className="lq-notfound">
      <h2 id="lq-modal-title">Barcode {code} isn’t listed yet</h2>
      <p>
        We couldn’t find this barcode in LabelIQ or on Open Food Facts, the open database LabelIQ uses.
      </p>
      <div className="lq-report-actions">
        <button type="button" className="lq-btn-primary" onClick={onScanLabel}>
          Scan the ingredient label instead
        </button>
        <a
          className="lq-btn-secondary"
          href={`https://world.openfoodfacts.org/cgi/product.pl?type=search_or_add&action=process&code=${code}`}
          target="_blank"
          rel="noreferrer"
        >
          Add it to Open Food Facts
        </a>
      </div>
      <p className="lq-score-note">Adding a product needs a free Open Food Facts account. Once it has an ingredient list, LabelIQ can grade it.</p>
    </div>
  );
}

function ProductModal({
  isOpen, onClose, product, loading, error, notFoundCode, cleanName,
  onShowHowWeGrade, onOpenProduct, onScanLabel,
  inCompare, compareCount, onToggleCompare, onGoCompare, profile, onEditProfile
}) {
  const cardRef = useRef(null);
  const closeRef = useRef(null);

  // Focus the dialog on open, keep Tab inside it, close on Escape,
  // stop the page behind from scrolling, and return focus on close.
  useEffect(() => {
    if (!isOpen) return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !cardRef.current) return;
      const focusable = [...cardRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])'
      )];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getCategoryStyle = (category = '') => {
    const lower = category.toLowerCase();
    if (lower.includes('sugar') || lower.includes('sweetener')) return { bg: '#fffbeb', color: '#b45309' };
    if (lower.includes('oil') || lower.includes('fat')) return { bg: '#f5f3ff', color: '#6d28d9' };
    if (lower.includes('preservative') || lower.includes('chemical')) return { bg: '#fef2f2', color: '#dc2626' };
    if (lower.includes('color') || lower.includes('colour') || lower.includes('dye')) return { bg: '#eff6ff', color: '#1d4ed8' };
    return { bg: '#f3f4f6', color: '#374151' };
  };

  const ingredients = product?.hidden_ingredients || [];
  const rawIngredients = product?.ingredients_text || null;
  const gradeInfo = additiveGrade(product?.additive_score ?? ingredients.length, Boolean(rawIngredients), ingredients.length);
  const nutri = nutriGrade(product?.nutriscore_grade);
  const match = matchProfile(product, profile, Boolean(rawIngredients));

  return (
    <div className="lq-modal-backdrop" onClick={onClose}>
      <div
        className="lq-modal-card"
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        {...(product || notFoundCode ? { 'aria-labelledby': 'lq-modal-title' } : { 'aria-label': 'Product details' })}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="lq-modal-close" onClick={onClose} aria-label="Close" ref={closeRef}>
          ×
        </button>

        {loading && (
          <p style={{ textAlign: 'center', padding: '44px 0', color: '#828894', fontWeight: 600 }}>
            Running additive audit...
          </p>
        )}

        {error && (
          <div style={{ padding: '16px', backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}>
            {error}
          </div>
        )}

        {!loading && notFoundCode && <NotFound code={notFoundCode} onScanLabel={onScanLabel} />}

        {!loading && !error && product && (
          <>
            <ProductImage
              photo={product.photo_url}
              src={product.image_url}
              alt={`Packet of ${cleanName(product.product_name)}`}
              className="lq-modal-photo"
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '22px', paddingRight: '34px' }}>
              <div
                className={gradeInfo.className}
                style={{
                  minWidth: '68px',
                  height: '68px',
                  borderRadius: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800
                }}
              >
                <span style={{ fontSize: '26px', lineHeight: 1 }}>{gradeInfo.grade}</span>
                <span className="lq-grade-box-label">Additive<br />grade</span>
              </div>

              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#828894', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  {product.brand || 'Unknown Brand'} • {product.category || 'Packaged Food'}
                </div>
                <h2 id="lq-modal-title" style={{ margin: '4px 0 8px 0', color: '#1c1c1c', fontSize: '20px', fontWeight: 800, lineHeight: 1.25 }}>
                  {cleanName(product.product_name)}
                </h2>
                <span
                  className={gradeInfo.className}
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 700
                  }}
                >
                  {gradeInfo.label}
                </span>
                {nutri && (
                  <span className={`lq-mini-badge ns-${nutri} lq-modal-nutri`}>Nutri-Score {nutri.toUpperCase()}</span>
                )}
              </div>
            </div>

            <div className="lq-modal-actions">
              <ShareButton product={product} cleanName={cleanName} />
              <button
                type="button"
                className={`lq-chip-btn ${inCompare ? 'is-on' : ''}`}
                aria-pressed={inCompare}
                onClick={() => onToggleCompare(product.product_id)}
                disabled={!inCompare && compareCount >= 3}
              >
                {inCompare ? '✓ In compare' : compareCount >= 3 ? 'Compare is full (3)' : 'Add to compare'}
              </button>
              {inCompare && compareCount >= 2 && (
                <button type="button" className="lq-chip-btn lq-chip-strong" onClick={onGoCompare}>
                  Compare {compareCount} products →
                </button>
              )}
            </div>

            {product.source === 'openfoodfacts' && (
              <p className="lq-live-note">
                Not in the LabelIQ catalog yet, so it was looked up live on Open Food Facts and graded with the same rules.
              </p>
            )}

            <ProfilePanel match={match} onEdit={onEditProfile} />

            <div style={{ borderTop: '1px solid #e8eaed', paddingTop: '18px' }}>
              <ClaimCards claims={product.claims} />

              <h3 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: 800, color: '#1c1c1c', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                Flagged Additives
              </h3>

              {!rawIngredients ? (
                <div style={{ padding: '16px', backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', color: '#555961', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}>
                  {product.ingredients_unreadable
                    ? 'The ingredient text we have for this product can’t be read (it looks like garbled photo text or a nutrition table), so we can’t grade it. Use Scan Label on the packet to check it.'
                    : 'We don’t have an English ingredient list for this product, so we can’t grade it. Use Scan Label on the packet to check it.'}
                </div>
              ) : ingredients.length === 0 ? (
                <div style={{ padding: '16px', backgroundColor: '#f7fff9', border: '1px solid #c5e8cc', color: '#0c831f', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}>
                  No tracked hidden sugars, palm oils, synthetic colours or high-concern INS additives in this ingredient list.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '10px' }}>
                  {ingredients.map((item, idx) => {
                    const pill = getCategoryStyle(item.risk_category);
                    return (
                      <div key={idx} className="lq-additive-row">
                        <div>
                          <div style={{ fontWeight: 700, color: '#1c1c1c', fontSize: '14px' }}>{item.exact_ingredient}</div>
                          {item.note && (
                            <div style={{ fontSize: '12px', color: '#555961', marginTop: '3px', lineHeight: 1.45 }}>{item.note}</div>
                          )}
                        </div>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            backgroundColor: pill.bg,
                            color: pill.color
                          }}
                        >
                          {item.risk_category}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button type="button" className="lq-report-link" onClick={onShowHowWeGrade}>
              How are grades worked out?
            </button>

            <Alternatives product={product} cleanName={cleanName} onOpenProduct={onOpenProduct} profile={profile} match={match} />

            <section className="lq-modal-section" aria-labelledby="lq-nutrition-heading">
              <h3 id="lq-nutrition-heading" className="lq-modal-h3">Nutrition &amp; Processing</h3>
              <div className="lq-score-grid">
                <div>
                  <div className="lq-score-label">Nutri-Score</div>
                  <NutriScoreStrip grade={product.nutriscore_grade} />
                </div>
                <div>
                  <div className="lq-score-label">Processing</div>
                  <NovaBadge group={product.nova_group} />
                </div>
              </div>

              <div className="lq-score-label" style={{ marginTop: '14px' }}>Allergens</div>
              {product.allergens ? (
                <div className="lq-allergen-list">
                  <span className="lq-allergen-contains">Contains:</span>
                  {product.allergens.split(', ').map((a) => (
                    <span key={a} className="lq-allergen-chip">{a}</span>
                  ))}
                </div>
              ) : (
                <p className="lq-score-note" style={{ marginTop: 0 }}>
                  {rawIngredients ? 'None listed.' : 'Unknown.'} This doesn’t mean the product is allergen-free.
                </p>
              )}
              {product.traces && (
                <div className="lq-allergen-list" style={{ marginTop: '6px' }}>
                  <span className="lq-allergen-contains">May contain:</span>
                  {product.traces.split(', ').map((a) => (
                    <span key={a} className="lq-allergen-chip">{a}</span>
                  ))}
                </div>
              )}
              <p className="lq-score-note">
                Scores are from Open Food Facts. Allergens are from Open Food Facts and the ingredient list. Always check the packet if you have an allergy.
              </p>
            </section>

            {rawIngredients && (
              <div style={{ borderTop: '1px solid #e8eaed', marginTop: '20px', paddingTop: '16px' }}>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', fontWeight: 800, color: '#828894', textTransform: 'uppercase' }}>
                  Ingredients
                </h4>
                <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.6', color: '#555961' }}>
                  {rawIngredients}
                </p>
              </div>
            )}

            {product.product_id && (
              <div style={{ marginTop: '16px', fontSize: '12px', color: '#828894' }}>
                Data from{' '}
                <a href={`https://world.openfoodfacts.org/product/${product.product_id}`} target="_blank" rel="noreferrer" style={{ color: '#4338ca' }}>
                  Open Food Facts
                </a>
                . Something wrong? You can correct it there.
              </div>
            )}

            {product.product_id && <ReportProblem key={product.product_id} productId={product.product_id} />}
          </>
        )}
      </div>
    </div>
  );
}

export default ProductModal;