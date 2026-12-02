import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Price, GridSkeleton } from '../components/Ui.jsx';
import { media, sized, cardCss } from '../lib/format.js';
import { IconArrow, IconSpark, IconTruck, IconShield, IconQr } from '../components/Icons.jsx';

const isPhoto = (url) => /images\.pexels\.com|\/uploads\/products\//.test(url || '');
const firstWithPhoto = (items) => items.find((p) => isPhoto(p.image)) || items[0] || null;

const SLIDE = 5200;
const prefersStill = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Первый экран — тёмная «примерочная»: вещи из каталога в рамке камеры (сменяются сами, как истории),
 * при смене кадра по фото один раз проходит линия сканирования. Внизу — факты о магазине из каталога.
 */
function Stage({ items, total, brands }) {
  const { t, tr } = useApp();
  const [idx, setIdx] = useState(0);
  const [auto, setAuto] = useState(() => !prefersStill());
  // первый экран ушёл из вида (страницу пролистали) — смена слайдов и анимации останавливаются: телефон не работает впустую
  const [seen, setSeen] = useState(true);
  const box = useRef(null);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver !== 'function') return undefined;
    const io = new IntersectionObserver((es) => setSeen(es[es.length - 1].isIntersecting), { threshold: 0.05 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || !seen || items.length < 2) return undefined;
    const id = setTimeout(() => setIdx((i) => (i + 1) % items.length), SLIDE);
    return () => clearTimeout(id);
  }, [idx, auto, seen, items.length]);
  // фото слайда грузится, когда до него дошла очередь (текущий и следующий), а не все сразу при открытии страницы
  const [shown, setShown] = useState(() => new Set([0, 1]));
  useEffect(() => {
    const next = (idx + 1) % Math.max(1, items.length);
    setShown((sh) => (sh.has(idx) && sh.has(next) ? sh : new Set([...sh, idx, next])));
  }, [idx, items.length]);
  const p = items[idx] || null;
  const pick = (i) => { setIdx(i); setAuto(false); };
  return (
    <section className={`hero stage${seen ? '' : ' paused'}`} ref={box}>
      <div className="container stage-grid">
        <div className="stage-copy">
          <h1>{t('home.h1')}</h1>
          <p className="stage-lead">{t('home.lead', { n: brands })}</p>
          <div className="stage-cta">
            <Link to="/tryon" className="btn btn-xl btn-ai"><IconSpark size={18} /> {t('home.tryCam')}</Link>
            <Link to="/catalog" className="btn btn-xl stage-ghost">{t('home.openCatalog')}</Link>
          </div>
          <p className="stage-note">{t('home.heroNote')}</p>
        </div>
        <figure className="stage-frame">
          {items.map((it, i) => (
            <img key={it.id} className={i === idx ? 'on' : ''} src={shown.has(i) ? media(it.image) : undefined} decoding="async" alt={i === idx ? tr(it.name) : ''} aria-hidden={i !== idx} />
          ))}
          {items.length > 1 && (
            <div className="stage-bars" role="group" aria-label={t('home.popular')}>
              {items.map((it, i) => (
                <button key={it.id} type="button" aria-label={tr(it.name)} aria-pressed={i === idx} onClick={() => pick(i)}
                  className={i < idx ? 'done' : i === idx ? (auto ? 'on' : 'on still') : ''}>
                  <i style={i === idx && auto ? { animationDuration: `${SLIDE}ms` } : undefined} />
                </button>
              ))}
            </div>
          )}
          {p && <span className="stage-scan" key={`scan-${idx}`} aria-hidden="true" />}
          <span className="stage-c stage-tl" aria-hidden="true" /><span className="stage-c stage-tr" aria-hidden="true" />
          <span className="stage-c stage-bl" aria-hidden="true" /><span className="stage-c stage-br" aria-hidden="true" />
          <span className="stage-live"><i aria-hidden="true" />AI Live</span>
          {p && (
            <figcaption className="stage-chip">
              <Link to={`/product/${p.slug}`} className="stage-chip-name"><small>{p.brand.name}</small><strong>{tr(p.name)}</strong></Link>
              <Price price={p.price} oldPrice={p.oldPrice} />
              <Link to={`/product/${p.slug}?tryon=1`} className="stage-chip-try"><IconSpark size={15} /> {t('product.tryAi')}</Link>
            </figcaption>
          )}
        </figure>
      </div>
      <dl className="container stage-stats">
        <div><dt>{total || '—'}</dt><dd>{t('home.sItems')}</dd></div>
        <div><dt>{brands}</dt><dd>{t('home.sBrands')}</dd></div>
        <div><dt>33</dt><dd>{t('home.sPoints')}</dd></div>
        <div><dt>3</dt><dd>{t('home.sLangs')}</dd></div>
      </dl>
    </section>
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
      <div className="cx-media">{img && <img src={sized(media(img), cardCss())} alt="" loading="lazy" decoding="async" />}</div>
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
    Promise.all(['women', 'men'].map((g) => get(`/api/products?gender=${g}&category=hoodies,sweatshirts,sweaters&sort=popular&limit=24`)))
      .then(([w, m]) => {
        const pick = (r, g) => r.items.filter((p) => p.gender === g && isPhoto(p.image));
        const a = pick(w, 'women'), b = pick(m, 'men'), out = [];
        for (let i = 0; out.length < 4 && (i < a.length || i < b.length); i++) { if (a[i]) out.push(a[i]); if (b[i] && out.length < 4) out.push(b[i]); }
        setHero(out);
      }).catch(() => {});
  }, []);
  const brandCount = meta ? meta.brands.length : 15;
  const total = meta ? meta.categories.reduce((n, c) => n + (c.count || 0), 0) : 0;

  return (
    <div className="home">
      <Stage items={hero} total={total} brands={brandCount} />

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
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t('home.popular')}</h2>
          <Link to="/catalog?sort=popular" className="link-arrow">{t('home.viewAll')} <IconArrow size={16} /></Link>
        </div>
        {popular ? <ProductGrid items={popular} /> : <GridSkeleton n={4} />}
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
        {fresh ? <ProductGrid items={fresh} /> : <GridSkeleton n={4} />}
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
