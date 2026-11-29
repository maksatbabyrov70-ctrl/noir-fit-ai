import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Price } from '../components/Ui.jsx';
import { media } from '../lib/format.js';
import { IconArrow, IconSpark, IconTruck, IconShield, IconQr } from '../components/Icons.jsx';

const isPhoto = (url) => /images\.pexels\.com|\/uploads\/products\//.test(url || '');
const firstWithPhoto = (items) => items.find((p) => isPhoto(p.image)) || items[0] || null;

/** Видоискатель камеры: фото модели в рамке, как кадр в примерочной */
function Viewfinder({ items }) {
  const { t, tr } = useApp();
  const [idx, setIdx] = useState(0);
  if (!items.length) return <figure className="vf"><div className="vf-frame" /></figure>;
  const p = items[idx] || items[0];
  return (
    <figure className="vf">
      <div className="vf-frame">
        {items.map((it, i) => (
          <img key={it.id} className={i === idx ? 'on' : ''} src={media(it.image)} alt={i === idx ? tr(it.name) : ''} aria-hidden={i !== idx} />
        ))}
        <span className="vf-c vf-tl" aria-hidden="true" /><span className="vf-c vf-tr" aria-hidden="true" />
        <span className="vf-c vf-bl" aria-hidden="true" /><span className="vf-c vf-br" aria-hidden="true" />
        <span className="vf-live"><i aria-hidden="true" />33 {t('home.statPoints')}</span>
        <figcaption className="vf-label">
          <Link to={`/product/${p.slug}`}>
            <small>{p.brand.name}</small>
            <strong>{tr(p.name)}</strong>
          </Link>
          <Price price={p.price} oldPrice={p.oldPrice} />
          <Link to={`/product/${p.slug}?tryon=1`} className="vf-try"><IconSpark size={15} /> {t('product.tryAi')}</Link>
        </figcaption>
      </div>
      {items.length > 1 && (
        <div className="vf-thumbs" role="group" aria-label={t('home.popular')}>
          {items.map((it, i) => (
            <button key={it.id} type="button" className={i === idx ? 'on' : ''} onClick={() => setIdx(i)} aria-pressed={i === idx} aria-label={tr(it.name)}>
              <img src={media(it.image)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}

function GenderTile({ gender, label }) {
  const { t } = useApp();
  const [d, setD] = useState(null);
  useEffect(() => {
    let off = false;
    get(`/api/products?gender=${gender}&category=hoodies&sort=popular&limit=12`).then((r) => { if (!off) setD(r); }).catch(() => {});
    return () => { off = true; };
  }, [gender]);
  const [total, setTotal] = useState(null);
  useEffect(() => { get(`/api/products?gender=${gender}&limit=1`).then((r) => setTotal(r.total)).catch(() => {}); }, [gender]);
  const p = d ? firstWithPhoto(d.items.filter((x) => x.gender === gender)) : null;
  return (
    <Link to={`/catalog?gender=${gender}`} className="gx-tile">
      <div className="gx-media">{p && <img src={media(p.image)} alt="" loading="lazy" />}</div>
      <div className="gx-text">
        <h2>{label}</h2>
        {total != null && <span>{t('home.items', { n: total })}</span>}
      </div>
      <IconArrow size={28} />
    </Link>
  );
}

function CategoryTile({ c }) {
  const { t, tr } = useApp();
  const [img, setImg] = useState(null);
  useEffect(() => {
    let off = false;
    get(`/api/products?category=${c.slug}&sort=popular&limit=12`).then((d) => { const p = firstWithPhoto(d.items); if (!off && p) setImg(p.image); }).catch(() => {});
    return () => { off = true; };
  }, [c.slug]);
  return (
    <Link to={`/catalog?category=${c.slug}`} className="cx-tile">
      <div className="cx-media">{img && <img src={media(img)} alt="" loading="lazy" />}</div>
      <h3>{tr(c.name)}</h3>
      <span>{t('home.items', { n: c.count })}</span>
    </Link>
  );
}

export default function Home() {
  const { t, meta } = useApp();
  const [popular, setPopular] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [hero, setHero] = useState([]);
  useEffect(() => {
    get('/api/products?sort=popular&limit=8').then((d) => setPopular(d.items)).catch(() => setPopular([]));
    get('/api/products?new=1&sort=new&limit=8').then((d) => setFresh(d.items)).catch(() => setFresh([]));
    // в кадре — худи и свитеры с фото людей: по очереди женское и мужское
    Promise.all(['women', 'men'].map((g) => get(`/api/products?gender=${g}&category=hoodies,sweaters&sort=popular&limit=24`)))
      .then(([w, m]) => {
        const pick = (r, g) => r.items.filter((p) => p.gender === g && isPhoto(p.image));
        const a = pick(w, 'women'), b = pick(m, 'men'), out = [];
        for (let i = 0; out.length < 4 && (i < a.length || i < b.length); i++) { if (a[i]) out.push(a[i]); if (b[i] && out.length < 4) out.push(b[i]); }
        setHero(out);
      }).catch(() => {});
  }, []);
  const brandCount = meta ? meta.brands.length : 15;

  return (
    <div className="home">
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <h1>{t('home.h1')}</h1>
            <p className="hero-lead">{t('home.lead', { n: brandCount })}</p>
            <div className="hero-cta">
              <Link to="/tryon" className="btn btn-xl btn-ai"><IconSpark size={18} /> {t('home.tryCam')}</Link>
              <Link to="/catalog" className="btn btn-xl btn-outline">{t('home.openCatalog')}</Link>
            </div>
            <p className="hero-note">{t('home.heroNote')}</p>
          </div>
          <Viewfinder items={hero} />
        </div>
      </section>

      <section className="container gx" aria-label={t('catalog.gender')}>
        <GenderTile gender="women" label={t('nav.women')} />
        <GenderTile gender="men" label={t('nav.men')} />
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t('home.categories')}</h2>
          <Link to="/catalog" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        <div className="cx-row">
          {meta ? meta.categories.map((c) => <CategoryTile key={c.slug} c={c} />) : <Spinner />}
          {meta && (
            <Link to="/brands" className="cx-tile cx-brands">
              <div className="cx-media">
                <div className="cx-logos">
                  {['nike', 'adidas', 'puma', 'zara', 'hm', 'new-balance'].map((slug) => meta.brands.find((b) => b.slug === slug && b.count > 0)).filter(Boolean).map((b) => <span key={b.slug}><img src={b.logo || media(`/media/brand/${b.slug}.svg`)} alt={b.name} loading="lazy" /></span>)}
                </div>
              </div>
              <h3>{t('home.allBrands')}</h3>
              <span>{t('home.brandsCount', { n: meta.brands.length })}</span>
            </Link>
          )}
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t('home.popular')}</h2>
          <Link to="/catalog?sort=popular" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        {popular ? <ProductGrid items={popular} /> : <Spinner />}
      </section>

      <section className="howto">
        <div className="container howto-grid">
          <div className="howto-head">
            <h2>{t('home.stepsTitle')}</h2>
            <p>{t('home.stepsLead')}</p>
            <Link to="/tryon" className="btn btn-xl btn-ai"><IconSpark size={18} /> {t('home.tryCam')}</Link>
          </div>
          <ol className="howto-steps">
            {[1, 2, 3, 4].map((n) => (
              <li key={n}>
                <span className="howto-n">{n}</span>
                <div><h3>{t(`home.step${n}t`)}</h3><p>{t(`home.step${n}`)}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t('home.new')}</h2>
          <Link to="/catalog?new=1" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        {fresh ? <ProductGrid items={fresh} /> : <Spinner />}
      </section>

      <section className="container section bx">
        <div className="section-head">
          <h2>{t('nav.brands')}</h2>
          <Link to="/brands" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        <div className="bx-list">
          {meta && meta.brands.map((b) => <Link key={b.slug} to={`/brands/${b.slug}`}>{b.name}</Link>)}
        </div>
      </section>

      <section className="container perks">
        <div><IconTruck /><strong>{t('home.perk1t')}</strong><span>{t('home.perk1')}</span></div>
        <div><IconShield /><strong>{t('home.perk2t')}</strong><span>{t('home.perk2')}</span></div>
        <div><IconQr /><strong>{t('home.perk3t')}</strong><span>{t('home.perk3')}</span></div>
      </section>
    </div>
  );
}
