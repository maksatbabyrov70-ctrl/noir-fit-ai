import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner } from '../components/Ui.jsx';
import { media } from '../lib/format.js';
import { IconArrow, IconSpark, IconTruck, IconShield, IconQr } from '../components/Icons.jsx';

const isOfficial = (url) => /\/uploads\/products\/|^data:image\/(jpe?g|png|webp)/.test(url || '');

/** Сантиметровая лента: деления и цифры (используется в зеркале и в полосе брендов) */
function Tape({ vertical = false, from = 0, count = 60, className = '' }) {
  const ticks = [];
  for (let i = 0; i <= count; i++) {
    const cm = from + i;
    ticks.push(<span key={i} className={`tk ${cm % 10 === 0 ? 'tk-10' : cm % 5 === 0 ? 'tk-5' : ''}`}>{cm % 10 === 0 ? <b>{cm}</b> : null}</span>);
  }
  return <div className={`tape ${vertical ? 'tape-v' : 'tape-h'} ${className}`} aria-hidden="true">{ticks}</div>;
}

/** Зеркало примерочной: манекен, вещь садится на него, точки фигуры и метки замеров */
function FittingMirror({ product }) {
  const { t, tr } = useApp();
  const img = product ? product.image : null;
  const official = isOfficial(img);
  return (
    <figure className="mirror">
      <div className="mirror-glass">
        <svg className="dress-form" viewBox="0 0 300 520" aria-hidden="true">
          <defs>
            <linearGradient id="dfNeck" x1="0" x2="1"><stop offset="0" stopColor="#978ea3" /><stop offset=".5" stopColor="#d6d0df" /><stop offset="1" stopColor="#857b92" /></linearGradient>
            <linearGradient id="dfPole" x1="0" x2="1"><stop offset="0" stopColor="#675d73" /><stop offset=".5" stopColor="#c2bacd" /><stop offset="1" stopColor="#675d73" /></linearGradient>
          </defs>
          <ellipse cx="150" cy="40" rx="24" ry="7" fill="#bdb4c9" />
          <path d="M126 40 L126 78 Q150 88 174 78 L174 40 Z" fill="url(#dfNeck)" />
          <rect x="145" y="300" width="10" height="180" fill="url(#dfPole)" />
          <path d="M150 478 L92 512 M150 478 L208 512 M150 478 L150 514" stroke="#786e85" strokeWidth="6" strokeLinecap="round" />
        </svg>
        {img && <img className={`mirror-item ${official ? 'is-official' : 'is-photo'}`} src={media(img)} alt={tr(product.name)} />}
        <div className="mirror-scan" aria-hidden="true" />
        <svg className="mirror-points" viewBox="0 0 300 520" aria-hidden="true">
          {[[96, 112], [204, 112], [74, 262], [226, 262], [110, 234], [190, 234]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" style={{ animationDelay: `${0.5 + i * 0.09}s` }} />)}
          <path d="M96 112 L204 112 M110 234 L190 234" />
        </svg>
        <span className="fit-tag ft-1" style={{ animationDelay: '1.3s' }}>{t('home.tagShoulders')}</span>
        <span className="fit-tag ft-2" style={{ animationDelay: '1.45s' }}>{t('home.tagWaist')}</span>
        <span className="fit-tag ft-3" style={{ animationDelay: '1.6s' }}>{t('home.tagSleeve')}</span>
      </div>
      <Tape vertical from={0} count={56} className="mirror-tape" />
      {product && (
        <figcaption>
          <Link to={`/product/${product.slug}`}>{tr(product.name)}</Link>
          <span>{t('home.onForm')}</span>
        </figcaption>
      )}
    </figure>
  );
}

function CategoryTile({ c }) {
  const { t, tr } = useApp();
  const [img, setImg] = useState(null);
  useEffect(() => {
    let off = false;
    get(`/api/products?category=${c.slug}&sort=popular&limit=1`).then((d) => { if (!off && d.items[0]) setImg(d.items[0].image); }).catch(() => {});
    return () => { off = true; };
  }, [c.slug]);
  return (
    <Link to={`/catalog?category=${c.slug}`} className="cat-tile">
      <div className="cat-media">{img && <img src={media(img)} alt="" loading="lazy" className={isOfficial(img) ? 'is-official' : ''} />}</div>
      <h3>{tr(c.name)}</h3>
      <span>{t('home.items', { n: c.count })}</span>
    </Link>
  );
}

export default function Home() {
  const { t, meta } = useApp();
  const [popular, setPopular] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [heroItem, setHeroItem] = useState(null);
  useEffect(() => {
    get('/api/products?sort=popular&limit=8').then((d) => setPopular(d.items)).catch(() => setPopular([]));
    get('/api/products?new=1&sort=new&limit=8').then((d) => setFresh(d.items)).catch(() => setFresh([]));
    get('/api/products?category=jackets&sort=popular&limit=40').then((d) => {
      setHeroItem(d.items.find((p) => isOfficial(p.image)) || d.items[0] || null);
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
              <Link to="/tryon" className="btn btn-xl"><IconSpark size={18} /> {t('home.tryCam')}</Link>
              <Link to="/catalog" className="btn btn-xl btn-outline">{t('home.openCatalog')}</Link>
            </div>
            <p className="hero-note">{t('home.heroNote')}</p>
          </div>
          {/* кабинка примерочной: штора, подвязанная сантиметровой лентой, и зеркало */}
          <div className="booth">
            <span className="booth-rod" aria-hidden="true" />
            <span className="booth-curtain" aria-hidden="true"><i /></span>
            <FittingMirror product={heroItem} />
          </div>
        </div>
      </section>

      <section className="brand-tape" aria-label={t('nav.brands')}>
        <div className="brand-tape-ticks"><Tape from={0} count={150} /></div>
        <div className="marquee">
          <div className="marquee-track">
            {meta && [...meta.brands, ...meta.brands].map((b, i) => <Link key={i} to={`/brands/${b.slug}`} tabIndex={i >= meta.brands.length ? -1 : undefined}>{b.name}</Link>)}
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t('home.categories')}</h2>
          <Link to="/catalog" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        <div className="cat-grid">
          {meta ? meta.categories.map((c) => <CategoryTile key={c.slug} c={c} />) : <Spinner />}
          {meta && (
            <Link to="/brands" className="cat-tile cat-brands">
              <div className="cat-media">
                <div className="cat-logos">
                  {meta.brands.filter((b) => b.count > 0).slice(0, 6).map((b) => <span key={b.slug}><img src={b.logo || media(`/media/brand/${b.slug}.svg`)} alt={b.name} loading="lazy" /></span>)}
                </div>
              </div>
              <h3>{t('home.allBrands')}</h3>
              <span>{t('home.brandsCount', { n: meta.brands.length })}</span>
            </Link>
          )}
        </div>
        <div className="gender-row">
          <Link to="/catalog?gender=women" className="gender-tile dark"><h3>{t('nav.women')}</h3><IconArrow /></Link>
          <Link to="/catalog?gender=men" className="gender-tile"><h3>{t('nav.men')}</h3><IconArrow /></Link>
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
            <Link to="/tryon" className="btn btn-xl"><IconSpark size={18} /> {t('home.tryCam')}</Link>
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

      <section className="container perks">
        <div><IconTruck /><strong>{t('home.perk1t')}</strong><span>{t('home.perk1')}</span></div>
        <div><IconShield /><strong>{t('home.perk2t')}</strong><span>{t('home.perk2')}</span></div>
        <div><IconQr /><strong>{t('home.perk3t')}</strong><span>{t('home.perk3')}</span></div>
      </section>
    </div>
  );
}
