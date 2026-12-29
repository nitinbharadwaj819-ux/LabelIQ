import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import ProductImage from './ProductImage';
import { ProfilePanel } from './ProfileMatch';
import { matchProfile } from './profile';
import ClaimCards from './ClaimCards';
import MarkedText from './MarkedText';
import FlaggedList from './FlaggedList';
import AddList from './AddList';
import { addedHere, validBarcode } from './addedLists';
import { HighIn, NutritionPanel } from './Nutrition';
import { byLine, lowerFirst } from './words';
import { Icon, NoRowPhoto } from './Icons';
import { NutriScoreStrip, NovaBadge, NutriLetter, GradeTile, additiveGrade, flagText } from './foodScores';

const REPORT_REASONS = [
  { value: 'ingredients', label: 'Ingredients are wrong or out of date' },
  { value: 'grade', label: 'The grade or a flagged additive looks wrong' },
  { value: 'photo', label: 'Wrong product photo' },
  { value: 'other', label: 'Something else' }
];

function ReportProblem({ productId, onOpenFoodFacts }) {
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
      <button type="button" className="lq-link" onClick={() => setOpen(true)}>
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

  const fixOnOpenFoodFacts = onOpenFoodFacts && (reason === 'ingredients' || reason === 'photo');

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

      {status === 'error' && <p className="lq-error" role="alert">{errorText}</p>}

      <div className="lq-actions">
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
    <button type="button" className="lq-chip lq-share" onClick={share}>
      <Icon name={copied ? 'check' : 'share'} size={19} />
      <span role="status">{copied ? 'Link copied' : 'Share'}</span>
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
    <section aria-labelledby="lq-alt-heading">
      <h3 id="lq-alt-heading">
        {swap ? 'Fits your profile' : product.ingredients_text ? 'Fewer additives' : 'Graded options'} in {lowerFirst(product.category)}
      </h3>
      <ul className="lq-rows">
        {items.map((alt) => (
          <li key={alt.product_id}>
            <button type="button" className="lq-row" onClick={() => onOpenProduct(alt.product_id)}>
              <ProductImage photo={alt.photo_url} src={alt.image_url} alt="" size={200} className="lq-row-photo"
                fallback={<NoRowPhoto />} />
              <span className="lq-row-text">
                <strong>{cleanName(alt.product_name)}</strong>
                <span className="lq-muted">{alt.brand}</span>
                <HighIn high={alt.high} />
                <NutriLetter grade={alt.nutriscore_grade} />
              </span>
              <GradeTile grade={additiveGrade(Number(alt.risk_count) || 0, true).grade} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NotFound({ code, onAddList }) {
  if (!validBarcode(code)) {
    return (
      <div className="lq-notfound">
        <h2 id="lq-modal-title">{code} isn’t a valid barcode</h2>
        <p>One of the digits doesn’t add up. Check the number under the bars, or scan it with the camera.</p>
      </div>
    );
  }
  return (
    <div className="lq-notfound">
      <h2 id="lq-modal-title">You’re the first to scan this one</h2>
      <p>
        Barcode {code} isn’t in LabelIQ or on Open Food Facts yet. Photograph its ingredient list and we’ll grade it
        now, and save it for the next person who scans it.
      </p>
      <div className="lq-actions">
        <button type="button" className="lq-btn-primary" onClick={onAddList}>Photograph the ingredients</button>
        <a
          className="lq-link"
          href={`https://world.openfoodfacts.org/cgi/product.pl?type=search_or_add&action=process&code=${code}`}
          target="_blank"
          rel="noreferrer"
        >
          Add it to Open Food Facts too
        </a>
      </div>
    </div>
  );
}

function ProductModal({
  isOpen, onClose, product, loading, error, notFoundCode, cleanName,
  onShowHowWeGrade, onOpenProduct, onListAdded,
  inCompare, compareCount, onToggleCompare, onGoCompare,
  inBasket, basketFull, onToggleBasket, onGoBasket, profile, onEditProfile
}) {
  const cardRef = useRef(null);
  const [addingTo, setAddingTo] = useState(null); // barcode whose ingredient list is being added
  const closeRef = useRef(null);

  // Focus the dialog on open, stop the page behind from scrolling, and return focus on close
  useEffect(() => {
    if (!isOpen) return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      setAddingTo(null);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [isOpen]);

  // Keep Tab inside the dialog. Escape leaves the camera first, then the dialog.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (addingTo) setAddingTo(null);
        else onClose();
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
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, addingTo]);

  if (!isOpen) return null;

  const ingredients = product?.hidden_ingredients || [];
  const rawIngredients = product?.ingredients_text || null;
  const gradeInfo = additiveGrade(product?.additive_score ?? ingredients.length, Boolean(rawIngredients), ingredients.length);
  const match = matchProfile(product, profile, Boolean(rawIngredients));

  const visitorList = product?.list_added === '1'; // photographed by a visitor
  const visitorProduct = product?.product_added === '1'; // and not on Open Food Facts at all
  const shownId = product ? String(product.product_id) : notFoundCode;
  const adding = Boolean(addingTo) && addingTo === shownId && !loading;
  const addList = () => setAddingTo(shownId);

  return (
    <div className="lq-modal-backdrop" onClick={adding ? undefined : onClose}>
      <div
        className={`lq-modal-card ${adding ? 'is-adding' : ''}`}
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        {...(product || notFoundCode ? { 'aria-labelledby': 'lq-modal-title' } : { 'aria-label': 'Product details' })}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="lq-modal-close" onClick={adding ? () => setAddingTo(null) : onClose}
          aria-label={adding ? 'Back to the product' : 'Close'} ref={closeRef}>
          <Icon name="close" size={20} />
        </button>

        {loading && (
          <div className="lq-modal-wait">
            <p role="status">Loading…</p>
            <div className="lq-strip" aria-hidden="true" />
          </div>
        )}

        {error && <p className="lq-notice is-bad" role="alert">{error}</p>}

        {adding && (
          <AddList
            key={shownId}
            productId={shownId}
            name={visitorProduct ? product.product_name : ''}
            askName={!product || visitorProduct}
            text={visitorList ? rawIngredients : ''}
            onSaved={(saved) => {
              setAddingTo(null);
              onListAdded(saved);
              closeRef.current?.focus();
            }}
          />
        )}

        {!adding && !loading && notFoundCode && <NotFound code={notFoundCode} onAddList={addList} />}

        {!adding && !loading && !error && product && (
          <>
            <div className="lq-modal-top">
              <div className="lq-modal-photo">
                <ProductImage
                  photo={product.photo_url}
                  src={product.image_url}
                  alt={`Packet of ${cleanName(product.product_name)}`}
                  className="lq-packet"
                  stand
                  fallback={<span className="lq-no-photo"><Icon name="packet" size={44} />No photo yet</span>}
                />
              </div>
              <div className="lq-modal-words">
                <h2 id="lq-modal-title">{cleanName(product.product_name)}</h2>
                <p>{byLine(product)}</p>
                <div className="lq-modal-actions">
                  <button
                    type="button"
                    className={inBasket ? 'lq-btn-secondary' : 'lq-btn-primary'}
                    aria-pressed={inBasket}
                    onClick={() => onToggleBasket(product, inBasket)}
                    disabled={!inBasket && basketFull}
                  >
                    {inBasket && <Icon name="check" size={18} />}
                    {inBasket ? 'In basket' : basketFull ? 'Basket is full' : 'Add to basket'}
                  </button>
                  <button
                    type="button"
                    className={inCompare ? 'lq-btn-secondary' : 'lq-chip'}
                    aria-pressed={inCompare}
                    onClick={() => onToggleCompare(product.product_id)}
                    disabled={!inCompare && compareCount >= 3}
                  >
                    {inCompare && <Icon name="check" size={18} />}
                    {inCompare ? 'In compare' : compareCount >= 3 ? 'Compare is full (3)' : 'Add to compare'}
                  </button>
                  <ShareButton product={product} cleanName={cleanName} />
                  {(inBasket || (inCompare && compareCount >= 2)) && (
                    <div className="lq-modal-next">
                      {inCompare && compareCount >= 2 && (
                        <button type="button" className="lq-link" onClick={onGoCompare}>Compare {compareCount} products</button>
                      )}
                      {inBasket && <button type="button" className="lq-link" onClick={onGoBasket}>See my basket</button>}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="lq-strip lq-modal-strip">
              <GradeTile grade={gradeInfo.grade} large />
              <span className="lq-strip-text">
                <span className="lq-strip-label">{rawIngredients ? 'Additive grade' : 'Not graded'}</span>
                <strong>{flagText(Boolean(rawIngredients), ingredients.length)}</strong>
                <HighIn high={product.nutrition?.high} />
              </span>
              <NutriLetter grade={product.nutriscore_grade} />
            </div>

            <div className="lq-modal-body">
              {!rawIngredients && (
                <section className="lq-add-prompt" aria-labelledby="lq-add-heading">
                  <h3 id="lq-add-heading">Got the packet with you?</h3>
                  <p>
                    {product.ingredients_unreadable
                      ? 'The ingredient text we have can’t be read, so we can’t grade this product. '
                      : 'We don’t have an English ingredient list for this product, so we can’t grade it. '}
                    Photograph the list and you’ll see the grade right away.
                  </p>
                  <button type="button" className="lq-btn-primary" onClick={addList}>Photograph the ingredients</button>
                </section>
              )}

              {product.source === 'openfoodfacts' && (
                <p className="lq-notice">
                  This product isn’t in the LabelIQ catalog yet, so we looked it up on Open Food Facts and graded it with the same rules.
                </p>
              )}

              <ProfilePanel match={match} onEdit={onEditProfile} scanned={visitorList} />

              <NutritionPanel nutrition={product.nutrition} />

              {rawIngredients && (
                <section aria-labelledby="lq-list-heading">
                  <h3 id="lq-list-heading">What the packet says</h3>
                  <MarkedText text={rawIngredients} marks={product.marks} />
                  {visitorList && (
                    <p className="lq-muted lq-visitor-list">
                      {addedHere(product.product_id)
                        ? 'You added this list from a photo. '
                        : 'A visitor added this list from a photo, and we haven’t checked it against the packet. '}
                      {addedHere(product.product_id) && (
                        <button type="button" className="lq-link" onClick={addList}>Correct it</button>
                      )}
                    </p>
                  )}
                </section>
              )}

              {rawIngredients && (
                <section aria-labelledby="lq-flagged-heading">
                  <h3 id="lq-flagged-heading">What we flagged</h3>
                  {ingredients.length === 0
                    ? <p>None of the added sugars, palm oils, synthetic colours or other additives we track are in this list.</p>
                    : <FlaggedList items={ingredients} marks={product.marks} />}
                  <button type="button" className="lq-link" onClick={onShowHowWeGrade}>How we grade</button>
                </section>
              )}

              <ClaimCards claims={product.claims} />

              <Alternatives product={product} cleanName={cleanName} onOpenProduct={onOpenProduct} profile={profile} match={match} />

              <section aria-labelledby="lq-nutrition-heading">
                <h3 id="lq-nutrition-heading">Nutri-Score, processing and allergens</h3>
                <dl className="lq-facts">
                  <div>
                    <dt>Nutri-Score</dt>
                    <dd><NutriScoreStrip grade={product.nutriscore_grade} /></dd>
                  </div>
                  <div>
                    <dt>Processing</dt>
                    <dd><NovaBadge group={product.nova_group} /></dd>
                  </div>
                  <div>
                    <dt>Contains</dt>
                    <dd>
                      {product.allergens || `${rawIngredients ? 'None listed' : 'Unknown'}, which doesn’t mean it is allergen-free`}
                    </dd>
                  </div>
                  {product.traces && (
                    <div>
                      <dt>May contain</dt>
                      <dd>{product.traces}</dd>
                    </div>
                  )}
                </dl>
                <p className="lq-muted">
                  Scores are from Open Food Facts. Allergens are from Open Food Facts and the ingredient list. Always check the packet if you have an allergy.
                </p>
              </section>

              {product.product_id && (
                <section className="lq-modal-end">
                  {visitorProduct ? (
                    <p className="lq-muted">A visitor added this product. It isn’t on Open Food Facts yet.</p>
                  ) : (
                    <p className="lq-muted">
                      {visitorList ? 'Everything except the ingredient list is from' : 'Data from'}{' '}
                      <a href={`https://world.openfoodfacts.org/product/${product.product_id}`} target="_blank" rel="noreferrer">
                        Open Food Facts
                      </a>
                      . If something is wrong, you can correct it there.
                    </p>
                  )}
                  <ReportProblem key={product.product_id} productId={product.product_id} onOpenFoodFacts={!visitorList} />
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default ProductModal;
