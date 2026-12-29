import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import './App.css';
import ProductModal from './ProductModal';
import LabelScanner from './LabelScanner';
import HowWeGrade from './HowWeGrade';
import Compare from './Compare';
import BarcodeScanner from './BarcodeScanner';
import FoodProfile from './FoodProfile';
import Hero from './Hero';
import Insights from './Insights';
import IngredientPage from './IngredientPage';
import BasketPage from './BasketPage';
import { Icon } from './Icons';
import { ProductShelf, EmptyShelf } from './ProductShelf';
import { loadProfile, saveProfile } from './profile';
import { REQUEST_TIMEOUT_MS, SORTS, fetchProducts } from './search';
import { MAX_BASKET, addProduct, emptyBasket, forgetHistory, inBasket, loadBasket, putBack, saveBasket, swapProduct, takeOut } from './basket';

// Same address as the site; in development, setupProxy.js sends /api to port 5001
const API_BASE = '';

const QUICK_SHELVES = [
  { label: 'Chips and crisps', query: 'chips', packet: '8901491990080' },
  { label: 'Biscuits', query: 'biscuits', packet: '8901063139190' },
  { label: 'Namkeen and bhujia', query: 'namkeen', packet: '8904063200051' },
  { label: 'Honey and spreads', query: 'honey', packet: '8906021922067' },
  { label: 'Chocolates', query: 'chocolate', packet: '8901233030548' },
  { label: 'Britannia', query: 'britannia', packet: '8901063016606' },
  { label: 'Dabur', query: 'dabur', packet: '8901207900631' },
  { label: 'Haldiram', query: 'haldiram', packet: '8904063206336' }
];

const FILTERS = [
  { key: 'graded', label: 'Graded only' },
  { key: 'cleanish', label: 'Additive grade A or B' },
  { key: 'noPalm', label: 'No palm oil' },
  { key: 'notUltra', label: 'Not ultra-processed' }
];
// fits: only products that fit the food profile (its own button, next to these)
const NO_FILTERS = { fits: false, graded: false, cleanish: false, noPalm: false, notUltra: false };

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

const SLOW_NOTICE_AFTER_MS = 4000;

// Up to this width the sections sit in a bar at the bottom of the screen, with Scan in the middle
// (App.css uses the same width). On wider screens Scan is the button at the end of the header.
const PHONE = '(max-width: 900px)';
const PHONE_NAV = ['search', 'analytics', 'scanner', 'basket', 'profile'];
const WIDE_NAV = ['search', 'analytics', 'profile', 'basket', 'scanner'];
const NAV = {
  search: { label: 'Catalog', icon: 'catalog' },
  analytics: { label: 'Insights', icon: 'insights' },
  profile: { label: 'Profile', icon: 'profile' },
  basket: { label: 'Basket', icon: 'basket' },
  scanner: { label: 'Scan', icon: 'scan' }
};

function usePhoneNav() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const update = () => setPhone(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return phone;
}

// Each page has its own address, so links can be shared. /product/<barcode> opens a product, and
// /ingredient/<name> is the page of a tracked ingredient
const TAB_PATHS = { search: '/', analytics: '/insights', scanner: '/scan', about: '/how-we-grade', compare: '/compare', profile: '/profile', basket: '/basket' };
const pathOf = (tab, ingredient) => (tab === 'ingredient' ? `/ingredient/${ingredient}` : TAB_PATHS[tab]);
const TAB_TITLES = {
  search: 'LabelIQ – Check additives in Indian packaged food',
  analytics: 'Insights – LabelIQ',
  scanner: 'Scan a packet – LabelIQ',
  about: 'How we grade – LabelIQ',
  compare: 'Compare products – LabelIQ',
  profile: 'My food profile – LabelIQ',
  basket: 'My basket – LabelIQ'
};

function parseLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const product = path.match(/^\/product\/(\d{1,20})$/);
  if (product) return { tab: 'search', productId: product[1] };
  const ingredient = path.match(/^\/ingredient\/([a-z0-9-]{1,60})$/i);
  if (ingredient) return { tab: 'ingredient', ingredient: ingredient[1].toLowerCase() };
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
const fetchResults = (term, { fits, ...activeFilters }, activeSort, profile, offset, signal) =>
  fetchProducts({
    q: term,
    sort: activeSort,
    ...(fits && profile.length ? { avoid: profile.join(',') } : {}),
    ...Object.fromEntries(Object.entries(activeFilters).filter(([, v]) => v).map(([k]) => [k, '1']))
  }, offset, signal);

function App() {
  const [initialRoute] = useState(parseLocation);
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [ingredient, setIngredient] = useState(initialRoute.ingredient || null); // the ingredient page's address
  const [ingredientName, setIngredientName] = useState(null);
  const pagePathRef = useRef('/'); // the page behind an open pop-up
  useEffect(() => {
    pagePathRef.current = pathOf(activeTab, ingredient);
  }, [activeTab, ingredient]);

  // A new page starts at the top, with the keyboard and screen reader there too. Back returns to
  // where that page was left.
  const mainRef = useRef(null);
  const pageRef = useRef(pathOf(activeTab, ingredient));
  const scrollRef = useRef({}); // page address -> how far down it was left
  const wentBackRef = useRef(false);
  const phoneNav = usePhoneNav();
  useLayoutEffect(() => {
    const page = pathOf(activeTab, ingredient);
    if (page === pageRef.current) return;
    pageRef.current = page;
    window.scrollTo(0, wentBackRef.current ? scrollRef.current[page] || 0 : 0);
    wentBackRef.current = false;
    mainRef.current?.focus({ preventScroll: true });
  }, [activeTab, ingredient]);
  const rememberScroll = () => { scrollRef.current[pageRef.current] = window.scrollY; };

  const goTab = (tab) => {
    rememberScroll();
    if (tab === activeTab) window.scrollTo(0, 0);
    setActiveTab(tab);
    if (window.location.pathname !== TAB_PATHS[tab]) window.history.pushState(null, '', TAB_PATHS[tab]);
  };

  // Search state
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const [activeSearchLabel, setActiveSearchLabel] = useState('chips');
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0); // all matches, of which `results` are loaded so far
  const [sort, setSort] = useState('flagged');
  const [moreStatus, setMoreStatus] = useState('idle'); // 'idle' | 'loading' | 'error'
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [profile, setProfile] = useState(loadProfile); // what the visitor avoids
  const [browsing, setBrowsing] = useState(false); // after a search, results replace the introduction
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
  const scannedRef = useRef(null); // the barcode last scanned, which belongs in the basket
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
  // Basket and scan history, kept between visits
  const [basket, setBasket] = useState(loadBasket);
  useEffect(() => {
    saveBasket(basket);
  }, [basket]);
  const basketCount = inBasket(basket).length;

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

  const showResults = () => {
    setBrowsing(true);
    goTab('search');
    window.scrollTo(0, 0);
  };

  const goHome = () => {
    setBrowsing(false);
    goTab('search');
    window.scrollTo(0, 0);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    showResults();
    mainRef.current?.focus({ preventScroll: true }); // also puts the phone's keyboard away
    runSearch(query, undefined, filters, sort, profile);
  };

  const handleQuickShelf = (term) => {
    setQuery(term);
    showResults();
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
    showResults();
    runSearch(activeSearchLabel, undefined, next, sort, profile);
  };

  const clearFilters = () => {
    setFilters(NO_FILTERS);
    runSearch(activeSearchLabel, undefined, NO_FILTERS, sort, profile);
  };

  const anyFilter = Object.values(filters).some(Boolean);

  const loadProduct = useCallback(async (productId, scanned = false) => {
    const seq = ++productSeq.current;
    scannedRef.current = scanned ? String(productId) : null;
    setIsModalOpen(true);
    setModalLoading(true);
    setModalError(null);
    setModalNotFound(null);
    setSelectedProduct(null);

    try {
      const res = await axios.get(`${API_BASE}/api/products/${productId}`, { timeout: REQUEST_TIMEOUT_MS });
      if (seq !== productSeq.current) return;
      setSelectedProduct(res.data);
      if (scanned) setBasket((entries) => addProduct(entries, res.data));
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

  // The visitor photographed the ingredient list of the product on screen
  const showAddedList = (product) => {
    setModalNotFound(null);
    setSelectedProduct(product);
    const id = String(product.product_id);
    setBasket((entries) => {
      const entry = entries.find((e) => e.product_id === id);
      if (entry ? entry.in_basket : scannedRef.current === id) return addProduct(entries, product);
      return entries;
    });
  };

  // mode: 'push' adds a browser history entry, 'replace' swaps the product shown in an open pop-up
  const openProduct = useCallback((productId, mode = 'push', scanned = false) => {
    if (!productId) return;
    const path = `/product/${productId}`;
    if (mode === 'push') window.history.pushState({ lqModal: true }, '', path);
    else window.history.replaceState({ lqModal: window.history.state?.lqModal === true }, '', path);
    loadProduct(String(productId), scanned);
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
      else window.history.replaceState(null, '', pagePathRef.current);
    }
  }, []);

  // Leave an open pop-up for another page without leaving its address in the history
  const leaveModalTo = (tab) => {
    rememberScroll();
    resetModal();
    setActiveTab(tab);
    window.history.replaceState(null, '', TAB_PATHS[tab]);
  };

  // Added on top of an open pop-up's address, so Back returns to the product
  const goIngredient = (slug) => {
    rememberScroll();
    resetModal();
    if (slug !== ingredient) setIngredientName(null);
    setIngredient(slug);
    setActiveTab('ingredient');
    if (window.location.pathname !== pathOf('ingredient', slug)) window.history.pushState(null, '', pathOf('ingredient', slug));
  };

  // Ingredient names are ordinary links (search engines follow them), opened here without a page load
  const onIngredientLink = (e) => {
    const link = e.target.closest?.('a[href^="/ingredient/"]');
    if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    goIngredient(link.getAttribute('href').split('/')[2]);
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
        wentBackRef.current = pathOf(route.tab, route.ingredient) !== pageRef.current;
        if (route.ingredient) setIngredient(route.ingredient);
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
      : activeTab === 'ingredient' && ingredientName
        ? `What is ${ingredientName}? – LabelIQ`
        : TAB_TITLES[activeTab] || TAB_TITLES.search;
  }, [isModalOpen, selectedProduct, activeTab, ingredientName]);

  const shelf = QUICK_SHELVES.find((item) => item.query === activeSearchLabel.toLowerCase());
  const navButton = (tab) => (
    <button
      key={tab}
      type="button"
      onClick={() => (tab === 'search' && activeTab === 'search' ? goHome() : goTab(tab))}
      aria-current={activeTab === tab ? 'page' : undefined}
      className={`lq-nav-btn ${tab === 'scanner' ? 'is-scan' : ''}`}
    >
      <span className="lq-nav-icon"><Icon name={NAV[tab].icon} size={24} /></span>
      {NAV[tab].label}
      {tab === 'basket' && basketCount > 0 && (
        <span className="lq-nav-count"><span className="lq-visually-hidden">, products: </span>{basketCount}</span>
      )}
    </button>
  );

  return (
    <div className={compareIds.length > 0 && activeTab !== 'compare' ? 'lq-has-tray' : undefined} onClickCapture={onIngredientLink}>
      <a className="lq-skip" href="#main" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to the page</a>
      <header className="lq-header">
        <div className="lq-wrap lq-header-inner">
          <button type="button" className="lq-logo" onClick={goHome} aria-label="LabelIQ home">
            Label<span>IQ</span>
          </button>

          <form className="lq-search" role="search" onSubmit={handleSearchSubmit}>
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try bhujia or Parle"
              aria-label="Search products or brands"
              enterKeyHint="search"
            />
            {query && (
              <button type="button" className="lq-search-clear" aria-label="Clear the search box"
                onClick={() => { setQuery(''); searchRef.current?.focus(); }}>
                <Icon name="close" size={16} />
              </button>
            )}
            <button type="submit" aria-label="Search"><Icon name="search" size={21} /></button>
          </form>

          <nav className="lq-nav" aria-label="Sections">
            {(phoneNav ? PHONE_NAV : WIDE_NAV).map(navButton)}
          </nav>
        </div>
      </header>

      {serverWaking && (
        <p className="lq-waking" role="status">
          Waking up the server. It sleeps when nobody is using it, so the first load can take up to a minute.
        </p>
      )}

      <main id="main" ref={mainRef} tabIndex={-1}>
        {activeTab === 'search' && (
          <>
            {!browsing && (
              <Hero onScan={() => goTab('scanner')} onHowWeGrade={showHowWeGrade} onOpen={handleProductClick} />
            )}

            <div className="lq-catalog">
            <div className="lq-wrap lq-page">
              {browsing && <h1 className="lq-visually-hidden">Catalog</h1>}
              {!browsing && <h2 className="lq-tiles-title">What’s on your shelf?</h2>}
              <nav className={browsing ? 'lq-shelves' : 'lq-tiles'} aria-label="Popular categories and brands">
                {QUICK_SHELVES.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => handleQuickShelf(item.query)}
                    aria-current={browsing && shelf === item ? 'true' : undefined}
                  >
                    <span>{item.label}</span>
                    {!browsing && <img src={`/cutouts/${item.packet}.webp`} alt="" loading="lazy" />}
                  </button>
                ))}
              </nav>

              <div className="lq-results-head">
                <h2>{shelf ? shelf.label : `Results for “${activeSearchLabel}”`}</h2>
                <p role="status">
                  {loading ? 'Loading…' : searchError ? '' : `${total} ${total === 1 ? 'product' : 'products'}`}
                </p>
                {anyFilter && <button type="button" className="lq-link" onClick={clearFilters}>Clear filters</button>}
              </div>

              <div className="lq-filters">
                <div className="lq-filter-chips" role="group" aria-label="Filter results">
                  <button
                    type="button"
                    className={`lq-chip ${filters.fits ? 'is-on' : ''}`}
                    aria-pressed={profile.length > 0 ? filters.fits : undefined}
                    onClick={() => (profile.length > 0 ? toggleFilter('fits') : goTab('profile'))}
                  >
                    {profile.length > 0 ? 'Fits my profile' : 'Set up my food profile'}
                  </button>
                  {FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      className={`lq-chip ${filters[f.key] ? 'is-on' : ''}`}
                      aria-pressed={filters[f.key]}
                      onClick={() => toggleFilter(f.key)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <label className="lq-sort">
                  Sort by
                  <select value={sort} onChange={(e) => changeSort(e.target.value)}>
                    {SORTS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                  </select>
                </label>
              </div>

              {searchError ? (
                <div className="lq-notice is-bad" role="alert">
                  <p>{searchError}</p>
                  <button
                    type="button"
                    className="lq-btn-primary"
                    onClick={() => runSearch(activeSearchLabel, undefined, filters, sort, profile)}
                  >
                    Try again
                  </button>
                </div>
              ) : loading ? (
                <EmptyShelf />
              ) : results.length === 0 ? (
                <div className="lq-notice">
                  <p>
                    <strong>
                      {anyFilter ? `Nothing on this shelf matches your filters for “${activeSearchLabel}”.` : `We have no products for “${activeSearchLabel}”.`}
                    </strong>
                    {anyFilter ? ' Remove a filter to see more.' : ' Try another name, or scan the packet to check it yourself.'}
                  </p>
                  {anyFilter
                    ? <button type="button" className="lq-btn-primary" onClick={clearFilters}>Clear filters</button>
                    : <button type="button" className="lq-btn-primary" onClick={() => goTab('scanner')}>Scan a packet</button>}
                </div>
              ) : (
                <ProductShelf products={results} profile={profile} cleanName={cleanName} onOpen={handleProductClick} />
              )}

              {!searchError && !loading && total > 0 && (
                <div className="lq-more">
                  <p role="status">
                    {results.length < total ? `Showing ${results.length} of ${total} products` : `Showing all ${total} products`}
                  </p>
                  {moreStatus === 'error' && (
                    <p className="lq-error" role="alert">Could not load more products. Please try again.</p>
                  )}
                  {results.length < total && (
                    <button type="button" className="lq-btn-secondary" onClick={loadMore} disabled={moreStatus === 'loading'}>
                      {moreStatus === 'loading' ? 'Loading…' : 'Load more'}
                    </button>
                  )}
                </div>
              )}
            </div>
            </div>

            {!browsing && (
              <section className="lq-scan-band">
                <div className="lq-wrap">
                  <h2>Got a packet in your hand?</h2>
                  <p>Scan the barcode, or photograph the ingredient list, and see what’s in it.</p>
                  <button type="button" className="lq-btn-primary" onClick={() => goTab('scanner')}>Scan a packet</button>
                </div>
              </section>
            )}
          </>
        )}

        {activeTab === 'analytics' && (
          <Insights
            status={analyticsStatus}
            brands={brandData}
            products={topFlaggedData}
            onRetry={loadAnalytics}
            onOpen={handleProductClick}
            cleanName={cleanName}
          />
        )}

        {activeTab === 'scanner' && (
          <div className="lq-wrap lq-page">
            <h1 className="lq-page-title">Scan a packet</h1>
            <p className="lq-lead">
              Start with the barcode, and the product goes into <button type="button" className="lq-link" onClick={() => goTab('basket')}>your basket</button>.
              If it has no ingredient list yet, photograph the one on the packet and we’ll grade it and save it for everyone.
            </p>
            <BarcodeScanner onFound={(code) => openProduct(code, 'push', true)} />
            <LabelScanner profile={profile} onEditProfile={editProfile} />
          </div>
        )}

        {activeTab === 'about' && <HowWeGrade onBack={() => goTab('search')} />}

        {activeTab === 'profile' && (
          <FoodProfile profile={profile} onChange={changeProfile} onShowFits={showFits} onBack={() => goTab('search')} />
        )}

        {activeTab === 'basket' && (
          <BasketPage
            entries={basket}
            profile={profile}
            cleanName={cleanName}
            onOpen={handleProductClick}
            onTakeOut={(id) => setBasket((entries) => takeOut(entries, id))}
            onPutBack={(id) => setBasket((entries) => putBack(entries, id))}
            onSwap={(id, swap) => setBasket((entries) => swapProduct(entries, id, swap))}
            onEmpty={() => setBasket(emptyBasket)}
            onForget={() => setBasket(forgetHistory)}
            onScan={() => goTab('scanner')}
            onBrowse={() => goTab('search')}
          />
        )}

        {activeTab === 'ingredient' && (
          <IngredientPage
            slug={ingredient}
            onName={setIngredientName}
            onAllIngredients={() => goTab('about')}
            profile={profile}
            cleanName={cleanName}
            onOpen={handleProductClick}
          />
        )}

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
        <div className="lq-tray" role="region" aria-label="Products to compare">
          <span>
            <strong>{compareIds.length} of 3</strong> picked{compareIds.length < 2 ? '. Add one more to compare.' : ''}
          </span>
          <span className="lq-tray-actions">
            {compareIds.length >= 2 && (
              <button type="button" className="lq-btn-primary" onClick={() => goTab('compare')}>Compare</button>
            )}
            <button type="button" className="lq-link" onClick={() => setCompareIds([])}>Clear</button>
          </span>
        </div>
      )}

      <footer className="lq-footer">
        <div className="lq-wrap">
          <button type="button" className="lq-link" onClick={showHowWeGrade}>How we grade</button>
          <p>
            For general information only, not medical advice. Results come from ingredient lists shared by
            the public and automatic label reading, so they can be wrong or incomplete. Always check the packet.
          </p>
          <p>
            Product data ©{' '}
            <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>{' '}
            contributors, available under the{' '}
            <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License</a>.
            Product photos by Open Food Facts contributors under{' '}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>,
            with backgrounds removed by LabelIQ.
          </p>
        </div>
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
        onListAdded={showAddedList}
        inCompare={Boolean(selectedProduct) && compareIds.includes(String(selectedProduct.product_id))}
        compareCount={compareIds.length}
        onToggleCompare={toggleCompare}
        onGoCompare={() => leaveModalTo('compare')}
        inBasket={Boolean(selectedProduct) && basket.some((entry) => entry.in_basket && entry.product_id === String(selectedProduct.product_id))}
        basketFull={basketCount >= MAX_BASKET}
        onToggleBasket={(product, isIn) => setBasket((entries) => (isIn ? takeOut(entries, product.product_id) : addProduct(entries, product)))}
        onGoBasket={() => leaveModalTo('basket')}
        cleanName={cleanName}
        profile={profile}
        onEditProfile={editProfile}
      />
    </div>
  );
}

export default App;
