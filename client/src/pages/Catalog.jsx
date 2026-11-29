import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, ColorDot, Breadcrumbs } from '../components/Ui.jsx';
import { IconFilter, IconClose, IconSearch } from '../components/Icons.jsx';

const csv = (v) => (v ? v.split(',').filter(Boolean) : []);

/**
 * Фильтры каталога. facets — количество товаров по каждому значению с учётом остальных выбранных фильтров
 * (приходит с сервера вместе с товарами). hideEmpty — скрывать значения без товаров (страница бренда).
 */
export function Filters({ query, setQuery, hideBrand, onDone, facets, hideEmpty }) {
  const { t, tr, meta, fmt } = useApp();
  const [min, setMin] = useState(query.min || '');
  const [max, setMax] = useState(query.max || '');
  useEffect(() => { setMin(query.min || ''); setMax(query.max || ''); }, [query.min, query.max]);
  if (!meta) return <Spinner />;
  const toggle = (key, val) => {
    const cur = csv(query[key]);
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
    setQuery({ [key]: next.join(',') || undefined });
  };
  const n = (group, key) => (facets && facets[group] ? facets[group][key] || 0 : null);
  const visible = (group, key, param) => !hideEmpty || !facets || n(group, key) > 0 || csv(query[param]).includes(key);
  const price = facets?.price && facets.price.max ? facets.price : meta.priceRange;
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
        <h4>{t('catalog.popularity')}</h4>
        <label className="check"><input type="checkbox" checked={query.pop === 'hits'} onChange={() => setQuery({ pop: query.pop === 'hits' ? undefined : 'hits' })} /> <span>{t('catalog.hits')}</span> {facets && <small>{facets.flags.hits}</small>}</label>
        <label className="check"><input type="checkbox" checked={query.new === '1'} onChange={() => setQuery({ new: query.new === '1' ? undefined : '1' })} /> <span>{t('catalog.onlyNew')}</span> {facets && <small>{facets.flags.new}</small>}</label>
        <label className="check"><input type="checkbox" checked={query.sale === '1'} onChange={() => setQuery({ sale: query.sale === '1' ? undefined : '1' })} /> <span>{t('catalog.sale')}</span> {facets && <small>{facets.flags.sale}</small>}</label>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.categories')}</h4>
        {meta.categories.filter((c) => visible('category', c.slug, 'category')).map((c) => {
          const cnt = n('category', c.slug);
          const on = csv(query.category).includes(c.slug);
          return <label key={c.slug} className={`check ${cnt === 0 && !on ? 'is-empty' : ''}`}><input type="checkbox" checked={on} onChange={() => toggle('category', c.slug)} /> <span>{tr(c.name)}</span> <small>{cnt ?? c.count}</small></label>;
        })}
      </div>
      {!hideBrand && (
        <div className="filter-group">
          <h4>{t('nav.brands')}</h4>
          <div className="filter-scroll">
            {meta.brands.map((b) => {
              const cnt = n('brand', b.slug);
              const on = csv(query.brand).includes(b.slug);
              return <label key={b.slug} className={`check ${cnt === 0 && !on ? 'is-empty' : ''}`}><input type="checkbox" checked={on} onChange={() => toggle('brand', b.slug)} /> <span>{b.name}</span> <small>{cnt ?? b.count}</small></label>;
            })}
          </div>
        </div>
      )}
      <div className="filter-group">
        <h4>{t('catalog.price')}</h4>
        <form className="price-range" onSubmit={(e) => { e.preventDefault(); setQuery({ min: min || undefined, max: max || undefined }); }}>
          <input type="number" inputMode="numeric" min="0" placeholder={String(price.min)} value={min} onChange={(e) => setMin(e.target.value)} aria-label={t('catalog.priceFrom')} />
          <span>—</span>
          <input type="number" inputMode="numeric" min="0" placeholder={String(price.max)} value={max} onChange={(e) => setMax(e.target.value)} aria-label={t('catalog.priceTo')} />
          <button className="btn btn-sm btn-outline" type="submit">{t('catalog.apply')}</button>
        </form>
        <div className="price-presets">
          {[[0, 3000], [3000, 7000], [7000, 15000], [15000, null]].map(([a, b]) => {
            const on = String(query.min || '') === (a ? String(a) : '') && String(query.max || '') === (b ? String(b) : '');
            const label = b ? (a ? `${fmt(a).replace(/\s\D+$/, '')}–${fmt(b)}` : t('catalog.upTo', { sum: fmt(b) })) : t('catalog.fromSum', { sum: fmt(a) });
            return <button key={a} type="button" className={`chip ${on ? 'active' : ''}`} onClick={() => setQuery(on ? { min: undefined, max: undefined } : { min: a ? String(a) : undefined, max: b ? String(b) : undefined })}>{label}</button>;
          })}
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.size')}</h4>
        <div className="size-row">
          {meta.sizes.filter((x) => visible('size', x, 'size')).map((x) => {
            const cnt = n('size', x);
            const on = csv(query.size).includes(x);
            return <button key={x} className={`size-btn sm ${on ? 'active' : ''}`} disabled={cnt === 0 && !on} onClick={() => toggle('size', x)} title={cnt != null ? String(cnt) : undefined}>{x}</button>;
          })}
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('catalog.color')}</h4>
        <div className="color-grid">
          {meta.colors.filter((c) => visible('color', c.code, 'color')).map((c) => {
            const cnt = n('color', c.code);
            const on = csv(query.color).includes(c.code);
            return (
              <button key={c.code} className={`color-opt ${on ? 'active' : ''}`} disabled={cnt === 0 && !on} onClick={() => toggle('color', c.code)}>
                <ColorDot hex={c.hex} size="sm" /> <span>{tr(c.name)}</span>{cnt != null && <small>{cnt}</small>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="filter-actions">
        <button className="btn btn-outline btn-block" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>
        {onDone && <button className="btn btn-block" onClick={onDone}>{t('catalog.show')}</button>}
      </div>
    </div>
  );
}

/** Выбранные фильтры чипами: каждый снимается одним нажатием */
export function ActiveFilters({ query, setQuery, hideBrand }) {
  const { t, tr, meta, fmt } = useApp();
  if (!meta) return null;
  const chips = [];
  const drop = (key, val) => () => {
    if (val === undefined) return setQuery({ [key]: undefined });
    const next = csv(query[key]).filter((x) => x !== val);
    setQuery({ [key]: next.join(',') || undefined });
  };
  if (query.q) chips.push([`«${query.q}»`, drop('q')]);
  if (query.gender) chips.push([query.gender === 'women' ? t('nav.women') : t('nav.men'), drop('gender')]);
  csv(query.category).forEach((v) => { const c = meta.categories.find((x) => x.slug === v); chips.push([c ? tr(c.name) : v, drop('category', v)]); });
  if (!hideBrand) csv(query.brand).forEach((v) => { const b = meta.brands.find((x) => x.slug === v); chips.push([b ? b.name : v, drop('brand', v)]); });
  csv(query.size).forEach((v) => chips.push([`${t('catalog.size')}: ${v}`, drop('size', v)]));
  csv(query.color).forEach((v) => { const c = meta.colors.find((x) => x.code === v); chips.push([c ? tr(c.name) : v, drop('color', v), c && c.hex]); });
  if (query.min || query.max) chips.push([`${query.min ? fmt(query.min) : '0'} — ${query.max ? fmt(query.max) : '∞'}`, () => setQuery({ min: undefined, max: undefined })]);
  if (query.pop === 'hits') chips.push([t('catalog.hits'), drop('pop')]);
  if (query.new === '1') chips.push([t('catalog.onlyNew'), drop('new')]);
  if (query.sale === '1') chips.push([t('catalog.sale'), drop('sale')]);
  if (!chips.length) return null;
  return (
    <div className="active-filters" aria-label={t('catalog.activeFilters')}>
      {chips.map(([label, onClick, hex], i) => (
        <button key={i} type="button" className="chip chip-x" onClick={onClick} aria-label={`${t('common.clear')}: ${label}`}>
          {hex && <ColorDot hex={hex} size="sm" />}{label}<IconClose size={13} />
        </button>
      ))}
      {chips.length > 1 && <button type="button" className="link-muted small" onClick={() => setQuery(null)}>{t('catalog.clearAll')}</button>}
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
        : query.new === '1' ? t('nav.new') : query.pop === 'hits' ? t('catalog.hits') : t('nav.catalog');
  const activeCount = ['category', 'brand', 'size', 'color'].reduce((s, k) => s + csv(query[k]).length, 0) + (query.min ? 1 : 0) + (query.max ? 1 : 0) + (query.new ? 1 : 0) + (query.sale ? 1 : 0) + (query.pop ? 1 : 0);

  return (
    <div className="container page catalog">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { label: title }]} />
      <div className="catalog-head">
        <h1>{title}</h1>
        <form className="catalog-search" onSubmit={(e) => { e.preventDefault(); setQuery({ q: q.trim() || undefined }); }}>
          <IconSearch size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} />
          {q && <button type="button" className="icon-btn sm" onClick={() => { setQ(''); setQuery({ q: undefined }); }} aria-label={t('common.clear')}><IconClose size={16} /></button>}
        </form>
      </div>
      <div className="catalog-bar">
        <button className="btn btn-outline btn-sm only-mobile" onClick={() => setMobileFilters(true)}><IconFilter size={16} /> {t('catalog.filters')}{activeCount > 0 && ` (${activeCount})`}</button>
        <span className="muted">{data ? t('catalog.found', { n: data.total }) : ''}</span>
        <SortSelect value={query.sort} onChange={(v) => setQuery({ sort: v })} />
      </div>
      <div className="catalog-layout">
        <aside className="only-desktop"><Filters query={query} setQuery={setQuery} facets={data?.facets} /></aside>
        <div>
          <ActiveFilters query={query} setQuery={setQuery} />
          {err && <div className="alert alert-error">{t('err.SERVER_ERROR')}</div>}
          {!data && !err && <Spinner />}
          {data && data.items.length === 0 && <Empty title={t('catalog.emptyTitle')} text={t('catalog.emptyText')} action={<button className="btn" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>} />}
          {data && data.items.length > 0 && <ProductGrid items={data.items} cols={3} />}
          {data && <Pager page={data.page} pages={data.pages} onPage={(n) => setQuery({ page: String(n) })} />}
        </div>
      </div>
      {mobileFilters && (
        <div className="drawer-backdrop" onClick={() => setMobileFilters(false)}>
          <aside className="drawer drawer-left" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head"><h3>{t('catalog.filters')}</h3><button className="icon-btn" onClick={() => setMobileFilters(false)} aria-label={t('common.close')}><IconClose /></button></div>
            <div className="drawer-scroll"><Filters query={query} setQuery={setQuery} facets={data?.facets} onDone={() => setMobileFilters(false)} /></div>
          </aside>
        </div>
      )}
    </div>
  );
}
