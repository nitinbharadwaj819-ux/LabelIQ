import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ProductShelf, EmptyShelf } from './ProductShelf';
import { kindOf } from './additives';
import { REQUEST_TIMEOUT_MS, SORTS, fetchProducts } from './search';
import { inWords, lowerFirst } from './words';

// The products that contain it, a page at a time
function ProductsWith({ slug, ...shelf }) {
  const [sort, setSort] = useState('fewest');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading'); // 'loading' | 'more' | 'done' | 'error'
  const request = useRef(null);

  const load = (offset) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus(offset ? 'more' : 'loading');
    fetchProducts({ ingredient: slug, sort }, offset, controller.signal)
      .then((page) => {
        setItems((shown) => (offset ? [...shown, ...page.items] : page.items));
        setTotal(page.total);
        setStatus('done');
      })
      .catch((err) => {
        if (err.code !== 'ERR_CANCELED') setStatus('error');
      });
  };

  useEffect(() => {
    load(0);
    return () => request.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, sort]);

  const showing = status !== 'loading' && items.length > 0;
  return (
    <>
      <div className="lq-filters">
        <label className="lq-sort">
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
        </label>
      </div>
      {status === 'loading' && <EmptyShelf />}
      {showing && <ProductShelf products={items} {...shelf} />}
      <div className="lq-more">
        {showing && (
          <p role="status">{items.length < total ? `Showing ${items.length} of ${total} products` : `Showing all ${total} products`}</p>
        )}
        {status === 'error' && <p className="lq-error" role="alert">Could not load the products. Please try again.</p>}
        {(status === 'error' || (showing && items.length < total)) && (
          <button type="button" className="lq-btn-secondary" onClick={() => load(items.length)} disabled={status === 'more'}>
            {status === 'more' ? 'Loading…' : status === 'error' ? 'Try again' : 'Load more'}
          </button>
        )}
      </div>
    </>
  );
}

// One tracked ingredient: what it is, why it's used, and every product that has it
function IngredientPage({ slug, onName, onAllIngredients, profile, cleanName, onOpen }) {
  const [ingredient, setIngredient] = useState(null);
  const [problem, setProblem] = useState(null); // 'missing' | 'error'
  const [tries, setTries] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    setIngredient(null);
  }, [slug]);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    axios
      .get(`/api/ingredients/${slug}`, { signal: controller.signal, timeout: REQUEST_TIMEOUT_MS })
      .then((res) => {
        setIngredient(res.data);
        onName(res.data.title);
      })
      .catch((err) => {
        if (err.code !== 'ERR_CANCELED') setProblem(err.response?.status === 404 ? 'missing' : 'error');
      });
    return () => controller.abort();
  }, [slug, tries, onName]);

  if (problem) {
    return (
      <div className="lq-wrap lq-page">
        <h1 className="lq-page-title">{problem === 'missing' ? 'We don’t track that ingredient' : 'Something went wrong'}</h1>
        <div className="lq-notice">
          <p>
            {problem === 'missing'
              ? 'Check the address, or pick one from the full list.'
              : 'We could not load this ingredient right now.'}
          </p>
          {problem === 'missing'
            ? <button type="button" className="lq-btn-primary" onClick={onAllIngredients}>See every ingredient we track</button>
            : <button type="button" className="lq-btn-primary" onClick={() => setTries(tries + 1)}>Try again</button>}
        </div>
      </div>
    );
  }
  if (!ingredient) return <p className="lq-wrap lq-page lq-muted" role="status">Loading…</p>;

  const { title, category, labels, what, why, know, source, found_in: foundIn, product_count: count, graded_count: lists } = ingredient;
  const share = Math.round((count / lists) * 100);
  return (
    <>
      <header className="lq-ingredient-top">
        <div className="lq-wrap">
          <p>{kindOf(category).title}</p>
          <h1>{title}</h1>
          <p className="lq-ingredient-what">{what}</p>
        </div>
      </header>

      <div className="lq-wrap lq-ingredient-facts">
        <section>
          <h2>Why it’s used</h2>
          <p>{why}</p>
        </section>
        {know && (
          <section>
            <h2>Good to know</h2>
            <p>{know}</p>
            {source && (
              <p className="lq-muted">
                Source: <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
              </p>
            )}
          </section>
        )}
        {labels.length > 0 && (
          <section>
            <h2>Other names on the packet</h2>
            <p>{labels.join(', ')}</p>
          </section>
        )}
        <section>
          <h2>How common it is</h2>
          <p>
            {count === 0
              ? `None of the ${lists} ingredient lists we have read include it.`
              : `It is in ${count} of the ${lists} ingredient lists we have read${share >= 1 ? `, or ${share}%` : ''}.`}
            {foundIn.length > 0 && ` We see it most in ${inWords(foundIn.map((entry) => lowerFirst(entry.category)))}.`}
          </p>
        </section>
        <button type="button" className="lq-link" onClick={onAllIngredients}>See every ingredient we track</button>
      </div>

      {count > 0 && (
        <div className="lq-catalog">
          <div className="lq-wrap lq-page">
            <div className="lq-results-head">
              <h2>{count === 1 ? 'The product with it' : `${count} products with it`}</h2>
            </div>
            <ProductsWith key={ingredient.slug} slug={ingredient.slug} profile={profile} cleanName={cleanName} onOpen={onOpen} />
          </div>
        </div>
      )}
    </>
  );
}

export default IngredientPage;
