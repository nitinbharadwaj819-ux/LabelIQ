import React from 'react';
import ProductImage from './ProductImage';

function Insights({ status, brands, products, onRetry, onOpen, cleanName }) {
  if (status === 'error') {
    return (
      <div className="lq-wrap lq-page">
        <div className="lq-notice is-bad" role="alert">
          <p>Could not load the insights right now.</p>
          <button type="button" className="lq-btn-primary" onClick={onRetry}>Try again</button>
        </div>
      </div>
    );
  }
  if (status !== 'done') return <p className="lq-wrap lq-page lq-muted" role="status">Loading…</p>;

  const most = Math.max(1, ...brands.map((b) => Number(b.avg_flags) || 0));
  return (
    <div className="lq-wrap lq-page">
      <h1 className="lq-page-title">Most flagged brands and products</h1>
      {brands[0] && (
        <p className="lq-lead">
          {brands[0].brand} averages {Number(brands[0].avg_flags).toFixed(1)} flagged ingredients per product, more than any other brand with
          at least 3 ingredient lists in the catalog.
        </p>
      )}
      <div className="lq-insights">
        <section aria-labelledby="lq-brands-heading">
          <h2 id="lq-brands-heading">Brands</h2>
          <p className="lq-muted">Average flagged ingredients per product</p>
          <ol className="lq-bars">
            {brands.map((b) => (
              <li key={b.brand}>
                <span className="lq-bar-name">
                  <strong>{b.brand}</strong>
                  <span className="lq-muted">{b.total_products_audited} products</span>
                </span>
                <span className="lq-bar-row">
                  <span className="lq-bar" style={{ width: `${((Number(b.avg_flags) || 0) / most) * 100}%` }} aria-hidden="true" />
                  <strong>{Number(b.avg_flags).toFixed(1)}</strong>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="lq-products-heading">
          <h2 id="lq-products-heading">Products</h2>
          <p className="lq-muted">Open one to see what was flagged</p>
          <ul className="lq-rows">
            {products.map((p) => (
              <li key={p.product_id}>
                <button type="button" className="lq-row" onClick={() => onOpen(p.product_id)}>
                  <ProductImage photo={p.photo_url} src={p.image_url} alt="" className="lq-row-photo" size={200}
                    fallback={<span className="lq-row-photo" />} />
                  <span className="lq-row-text">
                    <strong>{cleanName(p.product_name)}</strong>
                    <span className="lq-muted">{p.brand}</span>
                  </span>
                  <strong className="lq-row-count">{p.total_flagged} flagged</strong>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default Insights;
