import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, Breadcrumbs } from '../components/Ui.jsx';
import { Filters, SortSelect } from './Catalog.jsx';
import { media } from '../lib/format.js';
import { IconArrow, IconFilter, IconClose } from '../components/Icons.jsx';

export function BrandLogo({ brand, className = '' }) {
  // Официальный логотип загружается администратором; до этого — нейтральная текстовая плашка
  return brand.logo
    ? <img src={brand.logo} alt={brand.name} className={`brand-logo ${className}`} />
    : <img src={media(`/media/brand/${brand.slug}.svg`)} alt={brand.name} className={`brand-logo ${className}`} />;
}

export function BrandsPage() {
  const { t, tr } = useApp();
  const [brands, setBrands] = useState(null);
  useEffect(() => { get('/api/brands').then(setBrands).catch(() => setBrands([])); }, []);
  return (
    <div className="container page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { label: t('nav.brands') }]} />
      <div className="page-intro">
        <span className="eyebrow">{t('brands.eyebrow')}</span>
        <h1>{t('nav.brands')}</h1>
        <p className="muted">{t('brands.intro')}</p>
      </div>
      {!brands ? <Spinner /> : (
        <div className="brand-grid">
          {brands.map((b) => (
            <Link key={b.slug} to={`/brands/${b.slug}`} className="brand-card">
              <div className="brand-card-top">
                <BrandLogo brand={b} />
                {b.cover && <img src={b.cover} alt="" className="brand-cover" loading="lazy" />}
              </div>
              <div className="brand-card-body">
                <div className="row-between"><h3>{b.name}</h3><span className="muted small">{b.country}{b.founded ? ` · ${b.founded}` : ''}</span></div>
                <p>{tr(b.description)}</p>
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
  const { t, tr } = useApp();
  const { query, search } = useLocation();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [mf, setMf] = useState(false);
  useEffect(() => {
    setErr(null);
    get(`/api/brands/${encodeURIComponent(params.slug)}${search}`).then(setData).catch(setErr);
  }, [params.slug, search]);
  const setQuery = (ch) => {
    const next = ch === null ? {} : { ...query, ...ch };
    const sp = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => { if (v !== undefined && v !== '') sp.set(k, v); });
    navigate(`/brands/${params.slug}${sp.toString() ? '?' + sp : ''}`, { replace: true, keepScroll: true });
  };
  if (err) return <div className="container page"><Empty title={t('err.BRAND_NOT_FOUND')} action={<Link to="/brands" className="btn">{t('nav.brands')}</Link>} /></div>;
  if (!data) return <div className="container page"><Spinner /></div>;
  const b = data.brand;
  return (
    <div className="brand-page">
      <section className="brand-hero">
        <div className="container">
          <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { to: '/brands', label: t('nav.brands') }, { label: b.name }]} />
          <div className="brand-hero-grid">
            <BrandLogo brand={b} className="lg" />
            <div>
              <h1>{b.name}</h1>
              <p>{tr(b.description)}</p>
              <div className="brand-facts">
                {b.country && <span><small>{t('brands.country')}</small>{b.country}</span>}
                {b.founded && <span><small>{t('brands.founded')}</small>{b.founded}</span>}
                <span><small>{t('brands.inStore')}</small>{data.total}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="container page-tight">
        <div className="catalog-bar">
          <button className="btn btn-outline btn-sm only-mobile" onClick={() => setMf(true)}><IconFilter size={16} /> {t('catalog.filters')}</button>
          <span className="muted">{t('catalog.found', { n: data.total })}</span>
          <SortSelect value={query.sort} onChange={(v) => setQuery({ sort: v })} />
        </div>
        <div className="catalog-layout">
          <aside className="only-desktop"><Filters query={query} setQuery={setQuery} hideBrand /></aside>
          <div>{data.items.length ? <ProductGrid items={data.items} cols={3} /> : <Empty title={t('catalog.emptyTitle')} action={<button className="btn" onClick={() => setQuery(null)}>{t('catalog.reset')}</button>} />}</div>
        </div>
      </div>
      {mf && (
        <div className="drawer-backdrop" onClick={() => setMf(false)}>
          <aside className="drawer drawer-left" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head"><h3>{t('catalog.filters')}</h3><button className="icon-btn" onClick={() => setMf(false)} aria-label={t('common.close')}><IconClose /></button></div>
            <div className="drawer-scroll"><Filters query={query} setQuery={setQuery} hideBrand onDone={() => setMf(false)} /></div>
          </aside>
        </div>
      )}
    </div>
  );
}
