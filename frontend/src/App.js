import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import './App.css';
import ProductModal from './ProductModal';
import LabelScanner from './LabelScanner';
import ProductImage from './ProductImage';
import HowWeGrade from './HowWeGrade';
import Compare from './Compare';
import BarcodeScanner from './BarcodeScanner';
import FoodProfile from './FoodProfile';
import { ProfileBadge } from './ProfileMatch';
import { loadProfile, saveProfile, matchProfile } from './profile';
import { nutriGrade, novaGroup } from './foodScores';

// Same address as the site; in development, setupProxy.js sends /api to port 5001
const API_BASE = '';

const QUICK_SHELVES = [
  { label: 'Chips & Crisps', query: 'chips', icon: '🥔' },
  { label: 'Biscuits', query: 'biscuits', icon: '🍪' },
  { label: 'Namkeen & Bhujia', query: 'namkeen', icon: '🌶️' },
  { label: 'Honey & Spreads', query: 'honey', icon: '🍯' },
  { label: 'Chocolates', query: 'chocolate', icon: '🍫' },
  { label: 'Britannia', query: 'britannia', icon: '🏷️' },
  { label: 'Dabur', query: 'dabur', icon: '🌿' },
  { label: 'Haldiram', query: 'haldiram', icon: '🥨' }
];

const FILTERS = [
  { key: 'graded', label: 'Graded only' },
  { key: 'cleanish', label: 'Additive grade A–B' },
  { key: 'noPalm', label: 'No palm oil' },
  { key: 'notUltra', label: 'Not ultra-processed' }
];
const SORTS = [
  { key: 'flagged', label: 'Most flagged first' },
  { key: 'fewest', label: 'Fewest additives first' },
  { key: 'nutri', label: 'Best Nutri-Score first' },
  { key: 'name', label: 'Name (A–Z)' }
];
// fits: only products that fit the food profile (its own button, next to these)
const NO_FILTERS = { fits: false, graded: false, cleanish: false, noPalm: false, notUltra: false };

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

// Each page has its own address, and /product/<barcode> opens a product, so links can be shared
const TAB_PATHS = { search: '/', analytics: '/insights', scanner: '/scan', about: '/how-we-grade', compare: '/compare', profile: '/profile' };
const TAB_TITLES = {
  search: 'LabelIQ – Check additives in Indian packaged food',
  analytics: 'Market insights – LabelIQ',
  scanner: 'Scan a packet – LabelIQ',
  about: 'How we grade – LabelIQ',
  compare: 'Compare products – LabelIQ',
  profile: 'My food profile – LabelIQ'
};

function parseLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const product = path.match(/^\/product\/(\d{1,20})$/);
  if (product) return { tab: 'search', productId: product[1] };
  return { tab: Object.keys(TAB_PATHS).find((t) => TAB_PATHS[t] === path) || 'search' };
}

function loadCompareIds() {
  try {
    const saved = JSON.parse(localStorage.getItem('lq-compare') || '[]');
    return Array.isArray(saved) ? saved.filter((id) => /^\d{1,20}$/.test(id)).slice(0, 3) : [];
  } catch {
    return [];
  }
}

// One page of matches, starting at `offset`
const fetchResults = async (term, { fits, ...activeFilters }, activeSort, profile, offset, signal) => {
  const res = await axios.get(`${API_BASE}/api/search`, {
    params: {
      q: term,
      sort: activeSort,
      ...(offset ? { offset } : {}),
      ...(fits && profile.length ? { avoid: profile.join(',') } : {}),
      ...Object.fromEntries(Object.entries(activeFilters).filter(([, v]) => v).map(([k]) => [k, '1']))
    },
    timeout: REQUEST_TIMEOUT_MS,
    signal
  });
  const items = Array.isArray(res.data) ? res.data : [];
  return { items, total: Number(res.headers['x-total-count']) || offset + items.length };
};

function App() {
  const [initialRoute] = useState(parseLocation);
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const goTab = (tab) => {
    setActiveTab(tab);
    if (window.location.pathname !== TAB_PATHS[tab]) window.history.pushState(null, '', TAB_PATHS[tab]);
  };

  // Search state
  const [query, setQuery] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState('chips');
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0); // all matches, of which `results` are loaded so far
  const [sort, setSort] = useState('flagged');
  const [moreStatus, setMoreStatus] = useState('idle'); // 'idle' | 'loading' | 'error'
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [profile, setProfile] = useState(loadProfile); // what the visitor avoids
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
  const [modalNotFound, setModalNotFound] = useState(null); // barcode that is nowhere to be found
  const productSeq = useRef(0); // ignore replies for products the user has moved away from

  // Compare list (up to 3), kept between visits
  const [compareIds, setCompareIds] = useState(loadCompareIds);
  useEffect(() => {
    try {
      localStorage.setItem('lq-compare', JSON.stringify(compareIds));
    } catch {
      // private browsing: compare still works for this visit
    }
  }, [compareIds]);
  const toggleCompare = (id) => {
    const key = String(id);
    setCompareIds((ids) => (ids.includes(key) ? ids.filter((x) => x !== key) : ids.length >= 3 ? ids : [...ids, key]));
  };
  const removeCompare = (id) => setCompareIds((ids) => ids.filter((x) => x !== String(id)));

  const runSearch = async (searchTerm, signal, activeFilters, activeSort, activeProfile) => {
    const trimmed = String(searchTerm || '').trim();
    if (!trimmed) return;
    const seq = ++searchSeq.current;

    setLoading(true);
    setSearchError(null);
    setMoreStatus('idle');
    setActiveSearchLabel(trimmed);

    try {
      const page = await fetchResults(trimmed, activeFilters, activeSort, activeProfile, 0, signal);
      if (seq !== searchSeq.current) return;
      setResults(page.items);
      setTotal(page.total);
    } catch (error) {
      if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return;
      if (seq !== searchSeq.current) return;
      console.error('Error fetching search results:', error);
      setResults([]);
      setTotal(0);
      setSearchError('Could not load products right now. Please try again.');
    } finally {
      if (!signal?.aborted && seq === searchSeq.current) {
        setLoading(false);
      }
    }
  };

  const loadMore = async () => {
    const seq = searchSeq.current; // a new search makes this page out of date
    setMoreStatus('loading');
    try {
      const page = await fetchResults(activeSearchLabel, filters, sort, profile, results.length);
      if (seq !== searchSeq.current) return;
      setResults((shown) => [...shown, ...page.items]);
      setTotal(page.total);
      setMoreStatus('idle');
    } catch (error) {
      if (seq !== searchSeq.current) return;
      console.error('Error loading more results:', error);
      setMoreStatus('error');
    }
  };

  // Runs strictly once on mount with clean cancellation
  useEffect(() => {
    const controller = new AbortController();
    runSearch('chips', controller.signal, NO_FILTERS, 'flagged', []);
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
    goTab('search');
    runSearch(query, undefined, filters, sort, profile);
  };

  const handleQuickShelf = (term) => {
    setQuery(term);
    goTab('search');
    runSearch(term, undefined, filters, sort, profile);
  };

  const toggleFilter = (key) => {
    const next = { ...filters, [key]: !filters[key] };
    setFilters(next);
    runSearch(activeSearchLabel, undefined, next, sort, profile);
  };

  const changeSort = (key) => {
    setSort(key);
    runSearch(activeSearchLabel, undefined, filters, key, profile);
  };

  const changeProfile = (next) => {
    setProfile(next);
    saveProfile(next);
    if (!filters.fits) return;
    // The results on the catalog page were picked with the old profile
    const nextFilters = { ...filters, fits: next.length > 0 };
    setFilters(nextFilters);
    runSearch(activeSearchLabel, undefined, nextFilters, sort, next);
  };

  const showFits = () => {
    const next = { ...filters, fits: true };
    setFilters(next);
    goTab('search');
    runSearch(activeSearchLabel, undefined, next, sort, profile);
  };

  const clearFilters = () => {
    setFilters(NO_FILTERS);
    runSearch(activeSearchLabel, undefined, NO_FILTERS, sort, profile);
  };

  const anyFilter = Object.values(filters).some(Boolean);

  const loadProduct = useCallback(async (productId) => {
    const seq = ++productSeq.current;
    setIsModalOpen(true);
    setModalLoading(true);
    setModalError(null);
    setModalNotFound(null);
    setSelectedProduct(null);

    try {
      const res = await axios.get(`${API_BASE}/api/products/${productId}`, { timeout: REQUEST_TIMEOUT_MS });
      if (seq === productSeq.current) setSelectedProduct(res.data);
    } catch (error) {
      if (seq !== productSeq.current) return;
      if (error.response?.status === 404 && /^\d{8,14}$/.test(productId)) {
        setModalNotFound(productId);
      } else {
        console.error('Error fetching product audit:', error);
        setModalError(error.response?.data?.error || 'Could not load this product right now. Please try again.');
      }
    } finally {
      if (seq === productSeq.current) setModalLoading(false);
    }
  }, []);

  // mode: 'push' adds a browser history entry, 'replace' swaps the product shown in an open pop-up
  const openProduct = useCallback((productId, mode = 'push') => {
    if (!productId) return;
    const path = `/product/${productId}`;
    if (mode === 'push') window.history.pushState({ lqModal: true }, '', path);
    else window.history.replaceState({ lqModal: window.history.state?.lqModal === true }, '', path);
    loadProduct(String(productId));
  }, [loadProduct]);

  const handleProductClick = (productId) => openProduct(productId, 'push');

  const resetModal = () => {
    productSeq.current += 1;
    setIsModalOpen(false);
    setSelectedProduct(null);
    setModalError(null);
    setModalNotFound(null);
  };

  const closeModal = useCallback(() => {
    productSeq.current += 1;
    setIsModalOpen(false);
    setSelectedProduct(null);
    setModalError(null);
    setModalNotFound(null);
    if (/^\/product\//.test(window.location.pathname)) {
      if (window.history.state?.lqModal) window.history.back();
      else window.history.replaceState(null, '', TAB_PATHS[activeTabRef.current]);
    }
  }, []);

  // Leave an open pop-up for another page without leaving its address in the history
  const leaveModalTo = (tab) => {
    resetModal();
    setActiveTab(tab);
    window.history.replaceState(null, '', TAB_PATHS[tab]);
  };

  const editProfile = () => (isModalOpen ? leaveModalTo('profile') : goTab('profile'));
  const showHowWeGrade = () => (isModalOpen ? leaveModalTo('about') : goTab('about'));

  // Back/forward buttons, and opening a shared /product/... link
  useEffect(() => {
    const onPopState = () => {
      const route = parseLocation();
      if (route.productId) {
        loadProduct(route.productId);
      } else {
        productSeq.current += 1;
        setIsModalOpen(false);
        setSelectedProduct(null);
        setModalError(null);
        setModalNotFound(null);
        setActiveTab(route.tab);
      }
    };
    window.addEventListener('popstate', onPopState);
    if (initialRoute.productId) loadProduct(initialRoute.productId);
    return () => window.removeEventListener('popstate', onPopState);
  }, [loadProduct, initialRoute]);

  useEffect(() => {
    document.title = isModalOpen && selectedProduct
      ? `${cleanName(selectedProduct.product_name)} – LabelIQ`
      : TAB_TITLES[activeTab] || TAB_TITLES.search;
  }, [isModalOpen, selectedProduct, activeTab]);

  const maxAvgFlags = brandData.length
    ? Math.max(...brandData.map((b) => Number(b.avg_flags) || 0), 1)
    : 1;

  return (
    <div className={compareIds.length > 0 && activeTab !== 'compare' ? 'lq-has-tray' : undefined}>
      {/* ===== STICKY NAVBAR ===== */}
      <header className="lq-navbar">
        <div className="lq-navbar-inner">
          <button type="button" className="lq-brand" onClick={() => goTab('search')} aria-label="LabelIQ home">
            <div className="lq-logo-badge">
              <span className="lq-logo-label">Label</span>
              <span className="lq-logo-q">IQ</span>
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
              onClick={() => goTab('search')}
              aria-current={activeTab === 'search' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'search' ? 'active' : ''}`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => goTab('analytics')}
              aria-current={activeTab === 'analytics' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
            >
              <span><span className="lq-nav-long">Market </span>Insights</span>
            </button>
            <button
              type="button"
              onClick={() => goTab('profile')}
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
            >
              <span><span className="lq-nav-long">My </span>Profile</span>
            </button>
            <button
              type="button"
              onClick={() => goTab('scanner')}
              aria-current={activeTab === 'scanner' ? 'page' : undefined}
              className={`lq-tab-btn ${activeTab === 'scanner' ? 'scanner-cta' : ''}`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              Scan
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
                  Search 1,500+ packaged foods sold in India for added sugars, palm oil, synthetic colours, preservatives and flavour enhancers in their ingredient lists, or scan a packet’s barcode or ingredient label.
                </p>
              </div>
              <div className="lq-hero-actions">
                <button
                  type="button"
                  className="lq-btn-accent"
                  onClick={() => goTab('scanner')}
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
              <span className="lq-section-sub" role="status">
                {loading ? 'Auditing shelf...' : searchError ? '' : `${total} ${total === 1 ? 'product' : 'products'}`}
              </span>
            </div>

            <div className="lq-filter-row" role="group" aria-label="Filter results">
              <button
                type="button"
                className={`lq-filter-chip lq-filter-profile ${filters.fits ? 'active' : ''}`}
                aria-pressed={profile.length > 0 ? filters.fits : undefined}
                onClick={() => (profile.length > 0 ? toggleFilter('fits') : goTab('profile'))}
              >
                {filters.fits && <span aria-hidden="true">✓ </span>}
                {profile.length > 0 ? 'Fits my profile' : 'Set up my food profile'}
              </button>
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
              <label className="lq-sort">
                Sort by
                <select value={sort} onChange={(e) => changeSort(e.target.value)}>
                  {SORTS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
              </label>
            </div>

            {searchError ? (
              <div className="lq-empty-state" style={{ color: '#dc2626' }}>
                <strong style={{ display: 'block', marginBottom: '8px' }}>{searchError}</strong>
                <button
                  type="button"
                  className="lq-btn-primary"
                  onClick={() => runSearch(activeSearchLabel, undefined, filters, sort, profile)}
                >
                  Retry Search
                </button>
              </div>
            ) : loading ? (
              <div className="lq-empty-state">Loading products…</div>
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
                  const riskCount = Number(product.risk_count) || 0; // additive score: sugars count once
                  const flagCount = Number(product.flag_count ?? product.risk_count) || 0;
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
                            {gradeMeta.grade ? `Additive grade ${gradeMeta.grade}` : 'Not graded'}
                          </span>
                          <ProductImage
                            photo={product.photo_url}
                            src={product.image_url}
                            alt={cleanName(product.product_name)}
                            className="lq-card-photo"
                            size={400}
                            fallback={<div className="lq-brand-monogram">{getBrandInitials(product.brand)}</div>}
                          />
                        </div>

                        <div className="lq-card-brand">{product.brand || 'Indian Brand'}</div>
                        <h3 className="lq-card-title">{cleanName(product.product_name)}</h3>
                        <div className="lq-card-cat">{product.category || 'Packaged Food'}</div>
                        <ProfileBadge match={matchProfile(product, profile, Number(product.has_ingredients) === 1)} />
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
                            {!gradeMeta.grade ? 'Not graded' : flagCount > 0 ? `${flagCount} Flagged` : 'Clean (0)'}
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

            {!searchError && !loading && total > 0 && (
              <div className="lq-load-more">
                <p role="status">
                  {results.length < total ? `Showing ${results.length} of ${total} products` : `Showing all ${total} products`}
                </p>
                {moreStatus === 'error' && (
                  <p className="lq-report-error" role="alert">Could not load more products. Please try again.</p>
                )}
                {results.length < total && (
                  <button type="button" className="lq-btn-secondary" onClick={loadMore} disabled={moreStatus === 'loading'}>
                    {moreStatus === 'loading' ? 'Loading…' : 'Load more'}
                  </button>
                )}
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
                            photo={item.photo_url}
                            src={item.image_url}
                            alt=""
                            className="lq-expose-thumb"
                            size={200}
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
        {activeTab === 'scanner' && (
          <>
            <BarcodeScanner onFound={(code) => openProduct(code, 'push')} />
            <LabelScanner profile={profile} onEditProfile={editProfile} />
          </>
        )}

        {/* === HOW WE GRADE === */}
        {activeTab === 'about' && <HowWeGrade onBack={() => goTab('search')} />}

        {/* === MY FOOD PROFILE === */}
        {activeTab === 'profile' && (
          <FoodProfile profile={profile} onChange={changeProfile} onShowFits={showFits} onBack={() => goTab('search')} />
        )}

        {/* === COMPARE === */}
        {activeTab === 'compare' && (
          <Compare
            ids={compareIds}
            onRemove={removeCompare}
            onOpen={(id) => openProduct(id, 'push')}
            onBack={() => goTab('search')}
            cleanName={cleanName}
            profile={profile}
          />
        )}
      </main>

      {compareIds.length > 0 && activeTab !== 'compare' && (
        <div className="lq-compare-tray" role="region" aria-label="Products to compare">
          <span>
            <strong>{compareIds.length} of 3</strong> selected to compare
            {compareIds.length < 2 && <span className="lq-tray-hint"> · add one more</span>}
          </span>
          <span className="lq-tray-actions">
            <button type="button" className="lq-btn-primary" disabled={compareIds.length < 2} onClick={() => goTab('compare')}>
              Compare
            </button>
            <button type="button" className="lq-btn-secondary" onClick={() => setCompareIds([])}>
              Clear
            </button>
          </span>
        </div>
      )}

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
        Product photos by Open Food Facts contributors under{' '}
        <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>,
        with backgrounds removed by LabelIQ.
      </footer>

      <ProductModal
        isOpen={isModalOpen}
        onClose={closeModal}
        product={selectedProduct}
        loading={modalLoading}
        error={modalError}
        notFoundCode={modalNotFound}
        onShowHowWeGrade={showHowWeGrade}
        onOpenProduct={(id) => openProduct(id, 'replace')}
        onScanLabel={() => leaveModalTo('scanner')}
        inCompare={Boolean(selectedProduct) && compareIds.includes(String(selectedProduct.product_id))}
        compareCount={compareIds.length}
        onToggleCompare={toggleCompare}
        onGoCompare={() => leaveModalTo('compare')}
        cleanName={cleanName}
        profile={profile}
        onEditProfile={editProfile}
      />
    </div>
  );
}

export default App;