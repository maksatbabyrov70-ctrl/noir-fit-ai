import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, Breadcrumbs } from '../components/Ui.jsx';
import { Filters, SortSelect, ActiveFilters, Pager } from './Catalog.jsx';
import { media, country } from '../lib/format.js';
import { IconArrow, IconFilter, IconClose, IconSearch } from '../components/Icons.jsx';

/**
 * Логотип бренда на светлой плашке: загруженный администратором → официальный файл (server/brand-logos)
 * → нейтральная текстовая плашка, если файла нет.
 */
export function BrandLogo({ brand, className = '' }) {
  const src = brand.logo || media(`/media/brand/${brand.slug}.svg`);
  return (
    <span className={`brand-plate ${className}`}>
      <img src={src} alt={brand.name} className="brand-logo" loading="lazy" />
    </span>
  );
}

export function BrandsPage() {
  const { t, tr, lang, meta } = useApp();
  const [brands, setBrands] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { get('/api/brands').then(setBrands).catch(() => setBrands([])); }, []);
  const low = q.trim().toLowerCase();
  const list = brands ? brands.filter((b) => !low || b.name.toLowerCase().includes(low)) : null;
  const catName = (slug) => { const c = meta?.categories.find((x) => x.slug === slug); return c ? tr(c.name) : slug; };
  return (
    <div className="container page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { label: t('nav.brands') }]} />
      <div className="page-intro brands-intro">
        <div>
          <span className="eyebrow">{t('brands.eyebrow')}</span>
          <h1>{t('nav.brands')}</h1>
          <p className="muted">{t('brands.intro')}</p>
        </div>
        <label className="catalog-search">
          <IconSearch size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('brands.search')} aria-label={t('brands.search')} />
        </label>
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <Empty title={t('search.nothing')} /> : (
        <div className="brand-grid">
          {list.map((b) => (
            <Link key={b.slug} to={`/brands/${b.slug}`} className="brand-card">
              <div className="brand-card-top">
                <BrandLogo brand={b} />
                {b.covers?.length > 0 && (
                  <div className="brand-covers" aria-hidden="true">
                    {b.covers.map((c, i) => <img key={i} src={media(c)} alt="" loading="lazy" />)}
                  </div>
                )}
              </div>
              <div className="brand-card-body">
                <div className="row-between"><h3>{b.name}</h3><span className="muted small">{country(b.country, lang)}{b.founded ? ` · ${b.founded}` : ''}</span></div>
                <p>{tr(b.description)}</p>
                {b.categories?.length > 0 && <div className="brand-cats">{b.categories.map((c) => <span key={c}>{catName(c)}</span>)}</div>}
                <span className="link-arrow">{t('brands.items', { n: b.count })} <IconArrow size={16} /></span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function BrandPage({ params }) {
  const { t, tr, lang, meta } = useApp();
  const { query, search } = useLocation();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [mf, setMf] = useState(false);
  useEffect(() => {
    setErr(null);
    get(`/api/brands/${encodeURIComponent(params.slug)}${search}`).then(setData).catch(setErr);
  }, [params.slug, search]);
  const setQuery = (ch) => {
    const next = ch === null ? {} : { ...query, ...ch, page: ch.page ? ch.page : undefined };
    const sp = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => { if (v !== undefined && v !== '') sp.set(k, v); });
    navigate(`/brands/${params.slug}${sp.toString() ? '?' + sp : ''}`, { replace: true, keepScroll: true });
  };
  if (err) return <div className="container page"><Empty title={t('err.BRAND_NOT_FOUND')} action={<Link to="/brands" className="btn">{t('nav.brands')}</Link>} /></div>;
  if (!data) return <div className="container page"><Spinner /></div>;
  const b = data.brand;
  // категории, в которых у бренда есть товары (без учёта выбранной категории)
  const cats = meta ? meta.categories.filter((c) => (data.facets?.category?.[c.slug] || 0) > 0) : [];
  const curCat = query.category && !query.category.includes(',') ? query.category : '';
  return (
    <div className="brand-page">
      <section className="brand-hero">
        <div className="container">
          <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { to: '/brands', label: t('nav.brands') }, { label: b.name }]} />
          <div className="brand-hero-grid">
            <BrandLogo brand={b} className="lg" />
            <div>
              <span className="eyebrow">{t('brands.official')}</span>
              <h1>{b.name}</h1>
              <p>{tr(b.description)}</p>
              <div className="brand-facts">
                {b.country && <span><small>{t('brands.country')}</small>{country(b.country, lang)}</span>}
                {b.founded && <span><small>{t('brands.founded')}</small>{b.founded}</span>}
                <span><small>{t('brands.inStore')}</small>{b.count ?? data.total}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="container page-tight">
        {cats.length > 1 && (
          <div className="cat-chips" role="tablist" aria-label={t('catalog.categories')}>
            <button type="button" role="tab" aria-selected={!curCat} className={`chip ${!curCat ? 'active' : ''}`} onClick={() => setQuery({ category: undefined })}>{t('catalog.all')}</button>
            {cats.map((c) => (
              <button key={c.slug} type="button" role="tab" aria-selected={curCat === c.slug} className={`chip ${curCat === c.slug ? 'active' : ''}`} onClick={() => setQuery({ category: curCat === c.slug ? undefined : c.slug })}>
                {tr(c.name)} <small>{data.facets.category[c.slug]}</small>
              </button>
            ))}
          </div>
        )}
        <div className="catalog-bar">
          <button className="btn btn-outline btn-sm only-mobile" onClick={() => setMf(true)}><IconFilter size={16} /> {t('catalog.filters')}</button>
          <span className="muted">{t('catalog.found', { n: data.total })}</span>
          <SortSelect value={query.sort} onChange={(v) => setQuery({ sort: v })} />
        </div>
        <div className="catalog-layout">
          <aside className="only-desktop"><Filters query={query} setQuery={setQuery} hideBrand hideEmpty facets={data.facets} /></aside>
          <div>
            <ActiveFilters query={query} setQuery={setQuery} hideBrand />
            {data.items.length ? <ProductGrid items={data.items} cols={3} /> : <Empty title={t('catalog.emptyTitle')} action={<button className="btn" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>} />}
            <Pager page={data.page} pages={data.pages} onPage={(n) => setQuery({ page: String(n) })} />
          </div>
        </div>
      </div>
      {mf && (
        <div className="drawer-backdrop" onClick={() => setMf(false)}>
          <aside className="drawer drawer-left" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head"><h3>{t('catalog.filters')}</h3><button className="icon-btn" onClick={() => setMf(false)} aria-label={t('common.close')}><IconClose /></button></div>
            <div className="drawer-scroll"><Filters query={query} setQuery={setQuery} hideBrand hideEmpty facets={data.facets} onDone={() => setMf(false)} /></div>
          </aside>
        </div>
      )}
    </div>
  );
}
