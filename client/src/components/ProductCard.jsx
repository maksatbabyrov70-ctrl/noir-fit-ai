import { dragProduct } from './LiveAI.jsx';
import React, { useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate } from '../lib/router.jsx';
import { Price, ColorDot } from './Ui.jsx';
import { IconHeart, IconHeartFill, IconSpark, IconBag, IconClose } from './Icons.jsx';
import { QrModal } from './QrModal.jsx';

export function ProductCard({ p }) {
  const { t, tr, favIds, toggleFav, addToCart, meta } = useApp();
  const [ci, setCi] = useState(0);
  const [quick, setQuick] = useState(false);
  const [qr, setQr] = useState(false);
  const color = p.colors[ci] || p.colors[0];
  const img = color?.image || p.image;
  const img2 = color?.image2 || p.image2;
  const fav = favIds.has(p.id);
  const discount = p.oldPrice ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return (
    <article className="pcard">
      <div className="pcard-media">
        <Link to={`/product/${p.slug}?color=${color?.code || ''}`} className="pcard-img" aria-label={tr(p.name)}>
          <img src={img} alt={`${tr(p.name)} — ${tr(color?.name)}`} loading="lazy" draggable onDragStart={dragProduct(p, color?.id)} style={color?.focus ? { objectPosition: color.focus } : undefined} />
          {img2 && <img src={img2} alt="" className="alt" loading="lazy" draggable onDragStart={dragProduct(p, color?.id)} style={color?.focus2 ? { objectPosition: color.focus2 } : undefined} />}
        </Link>
        <div className="pcard-tags">
          {p.isNew && <span className="tag">{t('product.new')}</span>}
          {discount > 0 && <span className="tag tag-light">−{discount}%</span>}
          {p.popularity >= (meta?.hitsFrom || 85) && <span className="tag tag-hit">{t('catalog.hit')}</span>}
        </div>
        {color?.match === 'similar' && <span className="pcard-photo-note" title={t('match.similar.text')}>{t('photo.illustrative')}</span>}
        <button className={`pcard-fav ${fav ? 'on' : ''}`} onClick={() => toggleFav(p.id)} aria-label={t('nav.favorites')} aria-pressed={fav}>
          {fav ? <IconHeartFill size={18} /> : <IconHeart size={18} />}
        </button>
        {quick ? (
          <div className="pcard-quick">
            <div className="row-between"><span className="eyebrow">{t('product.chooseSize')}</span><button className="icon-btn sm" onClick={() => setQuick(false)} aria-label={t('common.close')}><IconClose size={16} /></button></div>
            <div className="size-row">
              {color.variants.map((v) => (
                <button key={v.id} className="size-btn sm" disabled={v.stock <= 0} onClick={async () => { if (await addToCart(v.id, 1)) setQuick(false); }}>{v.size}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="pcard-actions">
            <button className="btn btn-sm" onClick={() => setQuick(true)} disabled={!p.stock}><IconBag size={16} /> {p.stock ? t('product.addToCart') : t('product.outOfStock')}</button>
            <button className="btn btn-sm btn-white" onClick={() => navigate(`/product/${p.slug}?color=${color?.code || ''}&tryon=1`)}><IconSpark size={16} /> {t('product.tryAi')}</button>
          </div>
        )}
      </div>
      <div className="pcard-body">
        <Link to={`/brands/${p.brand.slug}`} className="pcard-brand">{p.brand.name}</Link>
        <Link to={`/product/${p.slug}?color=${color?.code || ''}`} className="pcard-title">{tr(p.name)}</Link>
        <div className="row-between">
          <Price price={p.price} oldPrice={p.oldPrice} />
          <div className="dots">
            {p.colors.slice(0, 5).map((c, i) => <ColorDot key={c.id} hex={c.hex} size="sm" active={i === ci} title={tr(c.name)} onClick={() => setCi(i)} />)}
          </div>
        </div>
      </div>
      {qr && <QrModal product={p} colorId={color?.id} onClose={() => setQr(false)} />}
    </article>
  );
}

export function ProductGrid({ items, cols = 4 }) {
  return <div className={`pgrid cols-${cols}`}>{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
}
