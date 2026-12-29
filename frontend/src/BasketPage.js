import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import ProductImage from './ProductImage';
import { ProfileBadge } from './ProfileMatch';
import { HighIn } from './Nutrition';
import { matchProfile } from './profile';
import { GradeTile, additiveGrade } from './foodScores';
import { basketScore, inBasket } from './basket';
import { REQUEST_TIMEOUT_MS } from './search';
import EmptyState from './EmptyState';
import { NoRowPhoto } from './Icons';

const gradeOf = (item) => additiveGrade(Number(item.risk_count) || 0, Number(item.has_ingredients) === 1).grade;
const basketGrade = (items) => {
  const result = basketScore(items);
  return result && { ...result, grade: additiveGrade(result.score, true).grade };
};
const products = (n) => `${n} ${n === 1 ? 'product' : 'products'}`;

// Ingredients found in the most products, if any are in at least two
function mostCommon(items) {
  const counts = new Map();
  items.forEach((item) => (item.flagged || []).forEach(({ name, slug }) => {
    counts.set(name, { name, slug, count: (counts.get(name)?.count || 0) + 1 });
  }));
  return [...counts.values()].filter((entry) => entry.count > 1).sort((a, b) => b.count - a.count).slice(0, 3);
}

function BasketRow({ item, profile, cleanName, onOpen, children, label }) {
  return (
    <div className="lq-basket-row">
      <ProductImage photo={item.photo_url} src={item.image_url} alt="" size={200} className="lq-row-photo"
        fallback={<NoRowPhoto />} />
      <div className="lq-row-text">
        {label && <span className="lq-muted">{label}</span>}
        <button type="button" className="lq-link" onClick={() => onOpen(item.product_id)}>{cleanName(item.product_name)}</button>
        <span className="lq-muted">{item.brand}</span>
        <HighIn high={item.high} />
        {profile && item.contains && (
          <ProfileBadge match={matchProfile(item, profile, Number(item.has_ingredients) === 1)} />
        )}
      </div>
      <GradeTile grade={gradeOf(item)} />
      {children}
    </div>
  );
}

function BasketPage({ entries, profile, cleanName, onOpen, onTakeOut, onPutBack, onSwap, onEmpty, onForget, onScan, onBrowse }) {
  const kept = useMemo(() => inBasket(entries), [entries]);
  const before = entries.filter((entry) => !entry.in_basket);
  const ids = kept.map((entry) => entry.product_id).join(',');
  const avoid = profile.join(',');
  const [found, setFound] = useState({}); // id -> the API's current details, with a swap
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ids) return undefined;
    const controller = new AbortController();
    setFailed(false);
    axios
      .post('/api/basket', { ids: ids.split(','), avoid }, { signal: controller.signal, timeout: REQUEST_TIMEOUT_MS })
      .then((res) => setFound(Object.fromEntries(res.data.map((item) => [item.product_id, item]))))
      .catch((err) => {
        if (err.code !== 'ERR_CANCELED') setFailed(true);
      });
    return () => controller.abort();
  }, [ids, avoid]);

  const items = kept.map((entry) => ({ ...entry, ...found[entry.product_id] }));
  // Suggestions made for a different basket could repeat something that is in it now
  const swapFor = (item) => (item.swap && !kept.some((entry) => entry.product_id === item.swap.product_id) ? item.swap : null);
  const total = basketGrade(items);
  const swaps = items.filter(swapFor);
  const better = swaps.length > 0 ? basketGrade(items.map((item) => swapFor(item) || item)) : null;
  const sugary = items.filter((item) => (item.high || []).includes('sugar')).length;
  const common = mostCommon(items);
  const ungraded = total ? items.length - total.graded : 0;

  return (
    <div className="lq-wrap lq-page lq-basket">
      <h1 className="lq-page-title">My basket</h1>
      <p className="lq-lead">
        Every barcode you scan lands here, so you can grade the whole shop at once. The list is saved only on this device.
      </p>

      {items.length === 0 ? (
        <EmptyState
          title="Your basket is empty"
          actions={(
            <>
              <button type="button" className="lq-btn-primary" onClick={onScan}>Scan a packet</button>
              <button type="button" className="lq-btn-secondary" onClick={onBrowse}>Browse the catalog</button>
            </>
          )}
        >
          Scan a barcode, or open any product and choose “Add to basket”. You’ll get one grade for everything, and
          swaps with fewer additives.
        </EmptyState>
      ) : (
        <>
          <section className="lq-basket-grade" aria-label="Basket grade">
            <div className="lq-strip">
              <GradeTile grade={total ? total.grade : '?'} large />
              <span className="lq-strip-text">
                <span className="lq-strip-label">{total ? `Basket grade for ${products(total.graded)}` : 'Not graded'}</span>
                <strong>
                  {total
                    ? `${Number(total.average.toFixed(1))} ${total.average.toFixed(1) === '1.0' ? 'additive' : 'additives'} per product on average`
                    : 'No ingredient lists to grade'}
                </strong>
              </span>
            </div>
            <ul>
              {better && total && better.grade !== total.grade && (
                <li>
                  {swaps.length === 1 ? 'The swap below takes' : `The ${swaps.length} swaps below take`} it from {total.grade} to <strong>{better.grade}</strong>.
                </li>
              )}
              {sugary > 0 && <li><strong>{sugary} of {items.length}</strong> {sugary === 1 ? 'is' : 'are'} high in sugar.</li>}
              {common.length > 0 && (
                <li>
                  Most common:{' '}
                  {common.map(({ name, slug, count }, i) => (
                    <React.Fragment key={name}>
                      {i > 0 && ', '}
                      <a href={`/ingredient/${slug}`}>{name}</a> in {count}
                    </React.Fragment>
                  ))}
                  .
                </li>
              )}
              {ungraded > 0 && <li>{products(ungraded)} without an ingredient list {ungraded === 1 ? 'isn’t' : 'aren’t'} counted.</li>}
            </ul>
          </section>

          {failed && <p className="lq-notice is-bad" role="alert">Could not check for swaps right now. The grades are from when you added each product.</p>}

          <ul className="lq-basket-list" aria-label="Products in my basket">
            {items.map((item) => {
              const swap = swapFor(item);
              return (
                <li key={item.product_id}>
                  <BasketRow item={item} profile={profile} cleanName={cleanName} onOpen={onOpen}>
                    <button type="button" className="lq-chip" onClick={() => onTakeOut(item.product_id)}
                      aria-label={`Remove ${cleanName(item.product_name)}`}>
                      Remove
                    </button>
                  </BasketRow>
                  {swap && (
                    <div className="lq-swap">
                      <BasketRow item={swap} cleanName={cleanName} onOpen={onOpen} label="Try instead">
                        <button type="button" className="lq-btn-primary" onClick={() => onSwap(item.product_id, swap)}
                          aria-label={`Swap ${cleanName(item.product_name)} for ${cleanName(swap.product_name)}`}>
                          Swap
                        </button>
                      </BasketRow>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="lq-actions">
            <button type="button" className="lq-btn-primary" onClick={onScan}>Scan another</button>
            <button type="button" className="lq-link" onClick={onEmpty}>Empty the basket</button>
          </div>
        </>
      )}

      {before.length > 0 && (
        <section className="lq-basket-before" aria-labelledby="lq-before-heading">
          <h2 id="lq-before-heading">Scanned or added before</h2>
          <ul className="lq-basket-list">
            {before.map((item) => (
              <li key={item.product_id}>
                <BasketRow item={item} cleanName={cleanName} onOpen={onOpen}>
                  <button type="button" className="lq-chip" onClick={() => onPutBack(item.product_id)}
                    aria-label={`Add ${cleanName(item.product_name)} to the basket`}>
                    Add
                  </button>
                </BasketRow>
              </li>
            ))}
          </ul>
          <button type="button" className="lq-link" onClick={onForget}>Clear this list</button>
        </section>
      )}
    </div>
  );
}

export default BasketPage;
