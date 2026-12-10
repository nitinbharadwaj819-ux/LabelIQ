import React, { useEffect } from 'react';

function ProductModal({ isOpen, onClose, product, loading, error, cleanName }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getSafetyGrade = (risks = []) => {
    const count = risks.length;
    // Based on product descriptions, so no flags means unknown, not clean
    if (count === 0) return { grade: '?', label: 'Not enough data', className: 'grade-unknown' };
    if (count === 1) return { grade: 'B', label: '1 flagged ingredient', className: 'grade-B' };
    if (count === 2) return { grade: 'C', label: `${count} flagged ingredients`, className: 'grade-C' };
    if (count <= 4) return { grade: 'D', label: `${count} flagged ingredients`, className: 'grade-D' };
    return { grade: 'F', label: `${count} flagged ingredients`, className: 'grade-F' };
  };

  const getCategoryStyle = (category = '') => {
    const lower = category.toLowerCase();
    if (lower.includes('sugar') || lower.includes('sweetener')) return { bg: '#fffbeb', color: '#b45309' };
    if (lower.includes('oil') || lower.includes('fat')) return { bg: '#f5f3ff', color: '#6d28d9' };
    if (lower.includes('preservative') || lower.includes('chemical')) return { bg: '#fef2f2', color: '#dc2626' };
    if (lower.includes('color') || lower.includes('colour') || lower.includes('dye')) return { bg: '#eff6ff', color: '#1d4ed8' };
    return { bg: '#f3f4f6', color: '#374151' };
  };

  const ingredients = product?.hidden_ingredients || [];
  const gradeInfo = getSafetyGrade(ingredients);
  const rawIngredients = product?.clean_ingredients || product?.ingredients_text || null;

  return (
    <div className="lq-modal-backdrop" onClick={onClose}>
      <div className="lq-modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="lq-modal-close" onClick={onClose} aria-label="Close modal">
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

        {!loading && !error && product && (
          <>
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
                <span style={{ fontSize: '10px', textTransform: 'uppercase', marginTop: '3px' }}>Grade</span>
              </div>

              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#828894', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  {product.brand || 'Unknown Brand'} • {product.category || 'Packaged Food'}
                </div>
                <h2 style={{ margin: '4px 0 8px 0', color: '#1c1c1c', fontSize: '20px', fontWeight: 800, lineHeight: 1.25 }}>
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
              </div>
            </div>

            <div style={{ borderTop: '1px solid #e8eaed', paddingTop: '18px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: 800, color: '#1c1c1c', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                Flagged Ingredients
              </h3>

              {ingredients.length === 0 ? (
                <div style={{ padding: '16px', backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', color: '#555961', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}>
                  We don’t have a full ingredient list for this product, so we can’t grade it. Use Scan Label on the packet to check it.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '10px' }}>
                  {ingredients.map((item, idx) => {
                    const pill = getCategoryStyle(item.risk_category);
                    return (
                      <div key={idx} className="lq-additive-row" style={{ alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, color: '#1c1c1c', textTransform: 'capitalize', fontSize: '14px' }}>
                          {item.exact_ingredient}
                        </span>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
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

            {rawIngredients && (
              <div style={{ borderTop: '1px solid #e8eaed', marginTop: '20px', paddingTop: '16px' }}>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', fontWeight: 800, color: '#828894', textTransform: 'uppercase' }}>
                  Parsed Description / Ingredients
                </h4>
                <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.6', color: '#555961' }}>
                  {rawIngredients}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default ProductModal;