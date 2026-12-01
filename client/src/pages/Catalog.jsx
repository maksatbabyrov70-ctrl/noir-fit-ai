import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, ColorDot, Breadcrumbs, GridSkeleton } from '../components/Ui.jsx';
import { IconFilter, IconClose, IconSearch } from '../components/Icons.jsx';

const csv = (v) => (v ? v.split(',').filter(Boolean) : []);

export function Filters({ query, setQuery, hideBrand, onDone }) {
  const { t, tr, meta } = useApp();
  const [min, setMin] = useState(query.min || '');
  const [max, setMax] = useState(query.max || '');
  useEffect(() => { setMin(query.min || ''); setMax(query.max || ''); }, [query.min, query.max]);
  if (!meta) return <Spinner />;
  const toggle = (key, val) => {
    const cur = csv(query[key]);
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
    setQuery({ [key]: next.join(',') || undefined });
  };
  return (
    <div className="filters">
      <div className="filter-group">
        <h4>{t('catalog.gender')}</h4>
        <div className="seg">
          {[['', t('catalog.all')], ['women', t('nav.women')], ['men', t('nav.men')]].map(([v, l]) => (
            <button key={v} className={(query.gender || '') === v ? 'active' : ''} onClick={() => setQuery({ gender: v || undefined })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.categories')}</h4>
        {meta.categories.map((c) => (
          <label key={c.slug} className="check"><input type="checkbox" checked={csv(query.category).includes(c.slug)} onChange={() => toggle('category', c.slug)} /> <span>{tr(c.name)}</span> <small>{c.count}</small></label>
        ))}
      </div>
      {!hideBrand && (
        <div className="filter-group">
          <h4>{t('nav.brands')}</h4>
          {meta.brands.map((b) => (
            <label key={b.slug} className="check"><input type="checkbox" checked={csv(query.brand).includes(b.slug)} onChange={() => toggle('brand', b.slug)} /> <span>{b.name}</span> <small>{b.count}</small></label>
          ))}
        </div>
      )}
      <div className="filter-group">
        <h4>{t('catalog.price')}</h4>
        <form className="price-range" onSubmit={(e) => { e.preventDefault(); setQuery({ min: min || undefined, max: max || undefined }); }}>
          <input type="number" inputMode="numeric" min="0" placeholder={String(meta.priceRange.min)} value={min} onChange={(e) => setMin(e.target.value)} aria-label={t('catalog.priceFrom')} />
          <span>—</span>
          <input type="number" inputMode="numeric" min="0" placeholder={String(meta.priceRange.max)} value={max} onChange={(e) => setMax(e.target.value)} aria-label={t('catalog.priceTo')} />
          <button className="btn btn-sm btn-outline" type="submit">OK</button>
        </form>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.size')}</h4>
        <div className="size-row">
          {meta.sizes.map((s) => <button key={s} className={`size-btn sm ${csv(query.size).includes(s) ? 'active' : ''}`} onClick={() => toggle('size', s)}>{s}</button>)}
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.color')}</h4>
        <div className="color-grid">
          {meta.colors.map((c) => (
            <button key={c.code} className={`color-opt ${csv(query.color).includes(c.code) ? 'active' : ''}`} onClick={() => toggle('color', c.code)}>
              <ColorDot hex={c.hex} size="sm" /> <span>{tr(c.name)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="filter-group">
        <label className="check"><input type="checkbox" checked={query.new === '1'} onChange={() => setQuery({ new: query.new === '1' ? undefined : '1' })} /> <span>{t('catalog.onlyNew')}</span></label>
        <label className="check"><input type="checkbox" checked={query.sale === '1'} onChange={() => setQuery({ sale: query.sale === '1' ? undefined : '1' })} /> <span>{t('catalog.sale')}</span></label>
      </div>
      <div className="filter-actions">
        <button className="btn btn-outline btn-block" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>
        {onDone && <button className="btn btn-block" onClick={onDone}>{t('catalog.show')}</button>}
      </div>
    </div>
  );
}

export function SortSelect({ value, onChange }) {
  const { t } = useApp();
  return (
    <select className="select" value={value || 'popular'} onChange={(e) => onChange(e.target.value)} aria-label={t('catalog.sort')}>
      <option value="popular">{t('catalog.sortPopular')}</option>
      <option value="new">{t('catalog.sortNew')}</option>
      <option value="price_asc">{t('catalog.sortPriceAsc')}</option>
      <option value="price_desc">{t('catalog.sortPriceDesc')}</option>
    </select>
  );
}

export function Pager({ page, pages, onPage }) {
  if (pages <= 1) return null;
  return (
    <div className="pager">
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => <button key={n} className={n === page ? 'active' : ''} onClick={() => onPage(n)}>{n}</button>)}
    </div>
  );
}

export default function Catalog() {
  const { t, tr, meta } = useApp();
  const { query, search } = useLocation();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [mobileFilters, setMobileFilters] = useState(false);
  const [q, setQ] = useState(query.q || '');
  useEffect(() => setQ(query.q || ''), [query.q]);

  useEffect(() => {
    const ac = new AbortController();
    setErr(null);
    get(`/api/products${search || ''}${search ? '&' : '?'}limit=24`, { signal: ac.signal }).then(setData).catch((e) => e.name !== 'AbortError' && setErr(e));
    return () => ac.abort();
  }, [search]);

  const setQuery = (changes) => {
    const next = changes === null ? {} : { ...query, ...changes, page: changes.page ? changes.page : undefined };
    const sp = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => { if (v !== undefined && v !== '') sp.set(k, v); });
    const s = sp.toString();
    navigate(`/catalog${s ? '?' + s : ''}`, { replace: true, keepScroll: !changes?.page });
  };

  const cat = meta && query.category && !query.category.includes(',') ? meta.categories.find((c) => c.slug === query.category) : null;
  const title = query.q ? t('catalog.searchTitle', { q: query.q })
    : cat ? tr(cat.name)
      : query.gender === 'women' ? t('nav.women') : query.gender === 'men' ? t('nav.men')
        : query.new === '1' ? t('nav.new') : t('nav.catalog');
  const activeCount = ['category', 'brand', 'size', 'color'].reduce((s, k) => s + csv(query[k]).length, 0) + (query.min ? 1 : 0) + (query.max ? 1 : 0) + (query.new ? 1 : 0) + (query.sale ? 1 : 0);

  return (
    <div className="container page catalog">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { label: title }]} />
      <div className="catalog-head">
        <h1>{title}{data && <span className="h-count"> ({data.total})</span>}</h1>
        <form className="catalog-search" onSubmit={(e) => { e.preventDefault(); setQuery({ q: q.trim() || undefined }); }}>
          <IconSearch size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} />
          {q && <button type="button" className="icon-btn sm" onClick={() => { setQ(''); setQuery({ q: undefined }); }} aria-label={t('common.clear')}><IconClose size={16} /></button>}
        </form>
      </div>
      {meta && (
        <nav className="cat-chips" aria-label={t('catalog.categories')}>
          <button type="button" className={!query.category ? 'on' : ''} aria-pressed={!query.category} onClick={() => setQuery({ category: undefined })}>{t('catalog.allCats')}</button>
          {meta.categories.map((c) => (
            <button key={c.slug} type="button" className={query.category === c.slug ? 'on' : ''} aria-pressed={query.category === c.slug} onClick={() => setQuery({ category: query.category === c.slug ? undefined : c.slug })}>{tr(c.name)}</button>
          ))}
        </nav>
      )}
      <div className="catalog-bar">
        <button className="btn btn-outline btn-sm only-mobile cat-filter-btn" onClick={() => setMobileFilters(true)}><IconFilter size={16} /> {t('catalog.filters')}{activeCount > 0 && ` (${activeCount})`}</button>
        <span className="muted">{data ? t('catalog.found', { n: data.total }) : ''}</span>
        <SortSelect value={query.sort} onChange={(v) => setQuery({ sort: v })} />
      </div>
      <div className="catalog-layout">
        <aside className="only-desktop"><Filters query={query} setQuery={setQuery} /></aside>
        <div>
          {err && <div className="alert alert-error">{t('err.SERVER_ERROR')}</div>}
          {!data && !err && <GridSkeleton n={6} cols={3} />}
          {data && data.items.length === 0 && <Empty title={t('catalog.emptyTitle')} text={t('catalog.emptyText')} action={<button className="btn" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>} />}
          {data && data.items.length > 0 && <ProductGrid items={data.items} cols={3} />}
          {data && <Pager page={data.page} pages={data.pages} onPage={(n) => setQuery({ page: String(n) })} />}
        </div>
      </div>
      {mobileFilters && (
        <div className="drawer-backdrop" onClick={() => setMobileFilters(false)}>
          <aside className="drawer drawer-left" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head"><h3>{t('catalog.filters')}</h3><button className="icon-btn" onClick={() => setMobileFilters(false)} aria-label={t('common.close')}><IconClose /></button></div>
            <div className="drawer-scroll"><Filters query={query} setQuery={setQuery} onDone={() => setMobileFilters(false)} /></div>
          </aside>
        </div>
      )}
    </div>
  );
}
