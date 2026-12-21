import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import './App.css';
import ProductModal from './ProductModal';
import LabelScanner from './LabelScanner';
import ProductImage from './ProductImage';
import HowWeGrade from './HowWeGrade';
import { nutriGrade, novaGroup } from './foodScores';

// Same address as the site; in development, setupProxy.js sends /api to port 5001
const API_BASE = '';

const QUICK_SHELVES = [
  { label: 'Chips & Crisps', query: 'chips', icon: '🥔' },
  { label: 'Biscuits', query: 'biscuits', icon: '🍪' },
  { label: 'Namkeen & Bhujia', query: 'bhujia', icon: '🌶️' },
  { label: 'Honey & Spreads', query: 'honey', icon: '🍯' },
  { label: 'Chocolates', query: 'chocolate', icon: '🍫' },
  { label: 'Britannia', query: 'britannia', icon: '🏷️' },
  { label: 'Dabur', query: 'dabur', icon: '🌿' },
  { label: 'Haldiram', query: 'haldiram', icon: '🥨' }
];

const FILTERS = [
  { key: 'graded', label: 'Graded only' },
  { key: 'cleanish', label: 'Grade A–B' },
  { key: 'noPalm', label: 'No palm oil' },
  { key: 'notUltra', label: 'Not ultra-processed' }
];
const NO_FILTERS = { graded: false, cleanish: false, noPalm: false, notUltra: false };

function getGradeMeta(riskCount, hasIngredients) {
  // Without an ingredient list there is nothing to grade: unknown, not clean
  if (!hasIngredients) return { grade: null, text: 'No ingredient list', className: 'grade-unknown', color: '#555961' };
  if (riskCount === 0) return { grade: 'A', text: 'No tracked additives', className: 'grade-A', color: '#0c831f' };
  if (riskCount === 1) return { grade: 'B', text: 'In ingredients', className: 'grade-B', color: '#b45309' };
  if (riskCount === 2) return { grade: 'C', text: 'In ingredients', className: 'grade-C', color: '#c2410c' };
  if (riskCount <= 4) return { grade: 'D', text: 'In ingredients', className: 'grade-D', color: '#dc2626' };
  return { grade: 'F', text: 'In ingredients', className: 'grade-F', color: '#991b1b' };
}

function cleanName(rawString) {
  if (!rawString) return 'Unknown Product';
  const safe = String(rawString).slice(0, 300);
  const match = safe.match(/'text':\s*(["'])(.*?)\1/);
  if (match && match[2]) return match[2].slice(0, 80);
  return safe
    .replace(/[{}[\]]/g, '')
    .replace(/'lang':\s*'[^']+',\s*'text':\s*/g, '')
    .replace(/['"]/g, '')
    .trim()
    .slice(0, 80) || 'Unknown Product';
}

// Render's free plan sleeps when idle; the first request can take up to ~50 s.
const REQUEST_TIMEOUT_MS = 70000;
const SLOW_NOTICE_AFTER_MS = 4000;

function getBrandInitials(brand) {
  const words = String(brand || 'LQ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'LQ';
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function App() {
  const [activeTab, setActiveTab] = useState('search');

  // Search state
  const [query, setQuery] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState('chips');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const searchSeq = useRef(0); // ignore replies to older searches

  // Analytics state (status prevents repeat fetch loops on empty/error responses)
  const [brandData, setBrandData] = useState([]);
  const [topFlaggedData, setTopFlaggedData] = useState([]);
  const [analyticsStatus, setAnalyticsStatus] = useState('idle'); // 'idle' | 'loading' | 'done' | 'error'

  // Shown when any API request takes longer than SLOW_NOTICE_AFTER_MS
  const [serverWaking, setServerWaking] = useState(false);

  useEffect(() => {
    let pending = 0;
    let timer = null;
    const start = (config) => {
      pending += 1;
      if (!timer) timer = setTimeout(() => setServerWaking(true), SLOW_NOTICE_AFTER_MS);
      return config;
    };
    const end = () => {
      pending = Math.max(0, pending - 1);
      if (pending === 0) {
        clearTimeout(timer);
        timer = null;
        setServerWaking(false);
      }
    };
    const reqId = axios.interceptors.request.use(start);
    const resId = axios.interceptors.response.use(
      (response) => { end(); return response; },
      (error) => { end(); return Promise.reject(error); }
    );
    return () => {
      axios.interceptors.request.eject(reqId);
      axios.interceptors.response.eject(resId);
      clearTimeout(timer);
    };
  }, []);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);

  const runSearch = async (searchTerm, signal, activeFilters) => {
    const trimmed = String(searchTerm || '').trim();
    if (!trimmed) return;
    const seq = ++searchSeq.current;

    setLoading(true);
    setSearchError(null);
    setActiveSearchLabel(trimmed);

    try {
      const res = await axios.get(`${API_BASE}/api/search`, {
        params: {
          q: trimmed,
          ...Object.fromEntries(Object.entries(activeFilters || NO_FILTERS).filter(([, v]) => v).map(([k]) => [k, '1']))
        },
        timeout: REQUEST_TIMEOUT_MS,
        signal
      });
      if (seq !== searchSeq.current) return;
      setResults(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return;
      if (seq !== searchSeq.current) return;
      console.error('Error fetching search results:', error);
      setResults([]);
      setSearchError('Could not load products right now. Please try again.');
    } finally {
      if (!signal?.aborted && seq === searchSeq.current) {
        setLoading(false);
      }
    }
  };

  // Runs strictly once on mount with clean cancellation
  useEffect(() => {
    const controller = new AbortController();
    runSearch('chips', controller.signal, NO_FILTERS);
    return () => controller.abort();
  }, []);

  const loadAnalytics = async () => {
    setAnalyticsStatus('loading');
    try {
      const [brandsRes, topFlaggedRes] = await Promise.all([
        axios.get(`${API_BASE}/api/analytics/brands`, { timeout: REQUEST_TIMEOUT_MS }),
        axios.get(`${API_BASE}/api/analytics/top-flagged`, { timeout: REQUEST_TIMEOUT_MS })
      ]);
      setBrandData(Array.isArray(brandsRes.data) ? brandsRes.data : []);
      setTopFlaggedData(Array.isArray(topFlaggedRes.data) ? topFlaggedRes.data : []);
      setAnalyticsStatus('done');
    } catch (error) {
      console.error('Error fetching analytics:', error);
      setAnalyticsStatus('error');
    }
  };

  // Only triggers when switching to Analytics while status is still 'idle'
  useEffect(() => {
    if (activeTab === 'analytics' && analyticsStatus === 'idle') {
      loadAnalytics();
    }
  }, [activeTab, analyticsStatus]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setActiveTab('search');
    runSearch(query, undefined, filters);
  };

  const handleQuickShelf = (term) => {
    setQuery(term);
    setActiveTab('search');
    runSearch(term, undefined, filters);
  };

  const toggleFilter = (key) => {
    const next = { ...filters, [key]: !filters[key] };
    setFilters(next);
    runSearch(activeSearchLabel, undefined, next);
  };

  const clearFilters = () => {
    setFilters(NO_FILTERS);
    runSearch(activeSearchLabel, undefined, NO_FILTERS);
  };

  const anyFilter = Object.values(filters).some(Boolean);

  const showHowWeGrade = () => {
    setIsModalOpen(false);
    setActiveTab('about');
  };

  const handleProductClick = async (productId) => {
    if (!productId) return;
    setIsModalOpen(true);
    setModalLoading(true);
    setModalError(null);
    setSelectedProduct(null);

    try {
      const res = await axios.get(`${API_BASE}/api/products/${productId}`, { timeout: REQUEST_TIMEOUT_MS });
      setSelectedProduct(res.data);
    } catch (error) {
      console.error('Error fetching product audit:', error);
      setModalError('Could not load this product right now. Please try again.');
    } finally {
      setModalLoading(false);
    }
  };

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    setSelectedProduct(null);
    setModalError(null);
  }, []);

  const maxAvgFlags = brandData.length
    ? Math.max(...brandData.map((b) => Number(b.avg_flags) || 0), 1)
    : 1;

  return (
    <div>
      {/* ===== STICKY NAVBAR ===== */}
      <header className="lq-navbar">
        <div className="lq-navbar-inner">
          <button type="button" className="lq-brand" onClick={() => setActiveTab('search')} aria-label="LabelIQ home">
            <div className="lq-logo-badge">
              <span className="lq-logo-label">label</span>
              <span className="lq-logo-q">Q</span>
            </div>
            <div className="lq-brand-meta">
              <span className="lq-brand-speed">Audit in seconds</span>
              <span className="lq-brand-sub">India FMCG • FSSAI INS</span>
            </div>
          </button>

          <form className="lq-header-search" onSubmit={handleSearchSubmit}>
            <span className="lq-search-icon" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search "bhujia", "parle", "chips", "honey"...'
              aria-label="Search products or brands"
              enterKeyHint="search"
            />
            <button type="submit" className="lq-search-submit">
              Search
            </button>
          </form>

          <nav className="lq-nav-tabs" aria-label="Sections">
            <button
              type="button"
              onClick={() => setActiveTab('search')}
              aria-current={activeTab === 'search' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'search' ? 'active' : ''}`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              aria-current={activeTab === 'analytics' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
            >
              Market Insights
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              aria-current={activeTab === 'scanner' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'scanner' ? 'scanner-cta' : ''}`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              Scan Label
            </button>
          </nav>
        </div>
      </header>

      {serverWaking && (
        <div className="lq-waking" role="status">
          <span className="lq-waking-dot" aria-hidden="true" />
          Waking up the server… The free server sleeps when nobody is using it, so the first load can take up to a minute.
        </div>
      )}

      {/* ===== MAIN CONTENT ===== */}
      <main className="lq-container">
        {/* === TAB 1: PRODUCT CATALOG === */}
        {activeTab === 'search' && (
          <>
            <section className="lq-hero-banner">
              <div>
                <span className="lq-hero-pill">Instant OCR + FSSAI INS Decoder</span>
                <h1 className="lq-hero-title">Know what’s really inside your snacks.</h1>
                <p className="lq-hero-desc">
                  Search 1,500+ packaged foods sold in India for added sugars, palm oil, synthetic colours, preservatives and flavour enhancers in their ingredient lists, or scan any packet.
                </p>
              </div>
              <div className="lq-hero-actions">
                <button
                  type="button"
                  className="lq-btn-accent"
                  onClick={() => setActiveTab('scanner')}
                >
                  Scan Any Packet →
                </button>
                <button type="button" className="lq-hero-link" onClick={showHowWeGrade}>
                  How we grade
                </button>
              </div>
            </section>

            <div className="lq-section-header">
              <h2 className="lq-section-title">Quick Audit Shelves</h2>
              <span className="lq-section-sub">Tap a category or brand</span>
            </div>

            <div className="lq-category-strip">
              {QUICK_SHELVES.map((shelf) => (
                <button
                  key={shelf.query}
                  type="button"
                  onClick={() => handleQuickShelf(shelf.query)}
                  className={`lq-cat-chip ${activeSearchLabel.toLowerCase() === shelf.query ? 'active' : ''}`}
                >
                  <span aria-hidden="true">{shelf.icon}</span>
                  <span>{shelf.label}</span>
                </button>
              ))}
            </div>

            <div className="lq-section-header">
              <h2 className="lq-section-title">Results for “{activeSearchLabel}”</h2>
              <span className="lq-section-sub">
                {loading ? 'Auditing shelf...' : `${results.length} products, most flagged first`}
              </span>
            </div>

            <div className="lq-filter-row" role="group" aria-label="Filter results">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`lq-filter-chip ${filters[f.key] ? 'active' : ''}`}
                  aria-pressed={filters[f.key]}
                  onClick={() => toggleFilter(f.key)}
                >
                  {filters[f.key] && <span aria-hidden="true">✓ </span>}
                  {f.label}
                </button>
              ))}
              {anyFilter && (
                <button type="button" className="lq-report-link lq-filter-clear" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>

            {searchError ? (
              <div className="lq-empty-state" style={{ color: '#dc2626' }}>
                <strong style={{ display: 'block', marginBottom: '8px' }}>{searchError}</strong>
                <button
                  type="button"
                  className="lq-btn-primary"
                  onClick={() => runSearch(activeSearchLabel, undefined, filters)}
                >
                  Retry Search
                </button>
              </div>
            ) : loading ? (
              <div className="lq-empty-state">Querying Label Q Indian FMCG database...</div>
            ) : results.length === 0 ? (
              <div className="lq-empty-state">
                <strong style={{ color: '#1c1c1c', display: 'block', marginBottom: '6px' }}>
                  {anyFilter ? `No products match these filters for “${activeSearchLabel}”` : `No products found for “${activeSearchLabel}”`}
                </strong>
                {anyFilter
                  ? 'Try removing a filter.'
                  : <>Try another snack name, or switch to <strong>Scan Label</strong> to audit any packet directly.</>}
              </div>
            ) : (
              <div className="lq-product-grid">
                {results.map((product) => {
                  const riskCount = Number(product.risk_count) || 0;
                  const gradeMeta = getGradeMeta(riskCount, Number(product.has_ingredients) === 1);

                  return (
                    <article
                      key={product.product_id}
                      className="lq-product-card"
                      onClick={() => handleProductClick(product.product_id)}
                    >
                      <div>
                        <div className="lq-card-visual">
                          <span className={`lq-grade-ribbon ${gradeMeta.className}`}>
                            {gradeMeta.grade ? `Grade ${gradeMeta.grade}` : 'No grade'}
                          </span>
                          <ProductImage
                            src={product.image_url}
                            alt={cleanName(product.product_name)}
                            className="lq-card-photo"
                            size={200}
                            fallback={<div className="lq-brand-monogram">{getBrandInitials(product.brand)}</div>}
                          />
                        </div>

                        <div className="lq-card-brand">{product.brand || 'Indian Brand'}</div>
                        <h3 className="lq-card-title">{cleanName(product.product_name)}</h3>
                        <div className="lq-card-cat">{product.category || 'Packaged Food'}</div>
                        {(nutriGrade(product.nutriscore_grade) || novaGroup(product.nova_group) === 4) && (
                          <div className="lq-card-badges">
                            {nutriGrade(product.nutriscore_grade) && (
                              <span className={`lq-mini-badge ns-${nutriGrade(product.nutriscore_grade)}`}>
                                Nutri-Score {nutriGrade(product.nutriscore_grade).toUpperCase()}
                              </span>
                            )}
                            {novaGroup(product.nova_group) === 4 && (
                              <span className="lq-mini-badge lq-mini-ultra">Ultra-processed</span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="lq-card-footer">
                        <div className="lq-risk-metric">
                          <span className="lq-risk-count" style={{ color: gradeMeta.color }}>
                            {!gradeMeta.grade ? 'Not graded' : riskCount > 0 ? `${riskCount} Flagged` : 'Clean (0)'}
                          </span>
                          <span className="lq-risk-sub">{gradeMeta.text}</span>
                        </div>
                        <button
                          type="button"
                          className="lq-audit-btn"
                          aria-label={`Audit ${cleanName(product.product_name)}`}
                        >
                          AUDIT
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* === TAB 2: MARKET INSIGHTS === */}
        {activeTab === 'analytics' && (
          <>
            {analyticsStatus === 'loading' ? (
              <div className="lq-empty-state">Loading Indian market analytics...</div>
            ) : analyticsStatus === 'error' ? (
              <div className="lq-empty-state" style={{ color: '#dc2626' }}>
                <strong style={{ display: 'block', marginBottom: '8px' }}>
                  Could not load Market Insights right now.
                </strong>
                <button type="button" className="lq-btn-primary" onClick={loadAnalytics}>
                  Retry Analytics
                </button>
              </div>
            ) : (
              <>
                <div className="lq-kpi-strip">
                  <div className="lq-kpi-card">
                    <div className="lq-kpi-label">Most Flags per Product (Brand)</div>
                    <div className="lq-kpi-value" style={{ color: '#dc2626' }}>
                      {brandData[0] ? `${brandData[0].brand} (${brandData[0].avg_flags})` : '—'}
                    </div>
                  </div>
                  <div className="lq-kpi-card">
                    <div className="lq-kpi-label">Brands Listed</div>
                    <div className="lq-kpi-value">{brandData.length} Brands</div>
                  </div>
                  <div className="lq-kpi-card">
                    <div className="lq-kpi-label">Most Flagged Product</div>
                    <div className="lq-kpi-value" style={{ fontSize: '18px', marginTop: '4px' }}>
                      {topFlaggedData[0] ? cleanName(topFlaggedData[0].product_name).slice(0, 32) : '—'}
                    </div>
                  </div>
                </div>

                <div className="lq-analytics-grid">
                  <section className="lq-panel">
                    <div className="lq-panel-header">
                      <div>
                        <h2 className="lq-panel-title">Flagged Ingredients by Brand</h2>
                        <p className="lq-panel-sub">Average per product with an ingredient list (brands with 3+)</p>
                      </div>
                      <span className="lq-tag lq-tag-red">Top 10</span>
                    </div>

                    {brandData.map((brand, index) => {
                      const pct = Math.min(
                        100,
                        Math.round(((Number(brand.avg_flags) || 0) / maxAvgFlags) * 100)
                      );
                      return (
                        <div key={`${brand.brand}-${index}`} className="lq-brand-row">
                          <div className="lq-brand-row-top">
                            <div style={{ display: 'flex', alignItems: 'center', fontWeight: 700, fontSize: '14px' }}>
                              <span className={`lq-rank-badge ${index < 3 ? 'top' : ''}`}>{index + 1}</span>
                              {brand.brand}
                            </div>
                            <span style={{ fontWeight: 800, color: '#dc2626', fontSize: '13px' }}>
                              {brand.avg_flags} avg flags
                            </span>
                          </div>
                          <div className="lq-progress-track">
                            <div className="lq-progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <div style={{ fontSize: '12px', color: '#828894' }}>
                            {brand.total_products_audited} products audited • Percentile: {brand.market_percentile}
                          </div>
                        </div>
                      );
                    })}
                  </section>

                  <section className="lq-panel">
                    <div className="lq-panel-header">
                      <div>
                        <h2 className="lq-panel-title">Products with Most Flags</h2>
                        <p className="lq-panel-sub">Click any card to see its flagged ingredients</p>
                      </div>
                      <span className="lq-tag lq-tag-amber">Interactive</span>
                    </div>

                    {topFlaggedData.map((item, index) => (
                      <div
                        key={item.product_id || index}
                        className="lq-expose-card"
                        onClick={() => handleProductClick(item.product_id)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                          <ProductImage
                            src={item.image_url}
                            alt=""
                            className="lq-expose-thumb"
                            size={100}
                            fallback={<div className="lq-expose-thumb lq-expose-thumb-empty">{getBrandInitials(item.brand)}</div>}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 800, color: '#1c1c1c', fontSize: '14px', lineHeight: 1.35 }}>
                              {cleanName(item.product_name)}
                            </div>
                            <div style={{ fontSize: '12px', color: '#828894', marginTop: '2px', fontWeight: 600 }}>
                              {item.brand}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="lq-audit-btn"
                            style={{ padding: '5px 12px', fontSize: '11px' }}
                            aria-label={`Audit ${cleanName(item.product_name)}`}
                          >
                            AUDIT
                          </button>
                        </div>
                        <div className="lq-expose-tags">
                          <span className="lq-tag lq-tag-amber">{item.risk_types_found} Categories</span>
                          <span className="lq-tag lq-tag-red">{item.total_flagged} Flagged Ingredients</span>
                        </div>
                      </div>
                    ))}
                  </section>
                </div>
              </>
            )}
          </>
        )}

        {/* === TAB 3: LIVE LABEL SCANNER === */}
        {activeTab === 'scanner' && <LabelScanner />}

        {/* === HOW WE GRADE === */}
        {activeTab === 'about' && <HowWeGrade onBack={() => setActiveTab('search')} />}
      </main>

      <footer className="lq-footer">
        <button type="button" className="lq-report-link lq-footer-link" onClick={showHowWeGrade}>
          How LabelIQ grades products
        </button>
        For general information only, not medical advice. Results come from ingredient lists shared by
        the public and automatic label reading, so they can be wrong or incomplete. Always check the packet.
        Product data ©{' '}
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>{' '}
        contributors, available under the{' '}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License</a>.
      </footer>

      <ProductModal
        isOpen={isModalOpen}
        onClose={closeModal}
        product={selectedProduct}
        loading={modalLoading}
        error={modalError}
        onShowHowWeGrade={showHowWeGrade}
        cleanName={cleanName}
      />
    </div>
  );
}

export default App;