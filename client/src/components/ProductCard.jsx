import { dragProduct } from './LiveAI.jsx';
import React, { useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate } from '../lib/router.jsx';
import { Price, ColorDot, FadeImg } from './Ui.jsx';
import { IconHeart, IconHeartFill, IconSpark, IconBag, IconClose } from './Icons.jsx';
import { QrModal } from './QrModal.jsx';
import { sized, cardCss, canHover } from '../lib/format.js';

export function ProductCard({ p, i = 0 }) {
  const { t, tr, favIds, toggleFav, addToCart } = useApp();
  const [ci, setCi] = useState(0);
  const [quick, setQuick] = useState(false);
  const [qr, setQr] = useState(false);
  const color = p.colors[ci] || p.colors[0];
  const img = color?.image || p.image;
  const img2 = color?.image2 || p.image2;
  const fav = favIds.has(p.id);
  const discount = p.oldPrice ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return (
    <article className="pcard" style={{ '--i': Math.min(i, 11) }}>
      <div className="pcard-media">
        <Link to={`/product/${p.slug}?color=${color?.code || ''}`} className="pcard-img" aria-label={tr(p.name)}>
          <FadeImg src={sized(img, cardCss())} alt={`${tr(p.name)} — ${tr(color?.name)}`} loading="lazy" decoding="async" draggable onDragStart={dragProduct(p, color?.id)} />
          {img2 && canHover() && <img src={sized(img2, cardCss())} alt="" className="alt" loading="lazy" decoding="async" draggable onDragStart={dragProduct(p, color?.id)} />}
        </Link>
        {p.isNew && <div className="pcard-tags"><span className="tag">{t('product.new')}</span></div>}
        {discount > 0 && <span className="pcard-sale">−{discount}%</span>}
        <button className={`pcard-fav ${fav ? 'on' : ''}`} onClick={() => toggleFav(p.id)} aria-label={t('nav.favorites')} aria-pressed={fav}>
          {fav ? <IconHeartFill size={20} /> : <IconHeart size={20} />}
        </button>
        <Link to={`/product/${p.slug}?color=${color?.code || ''}&tryon=1`} className="pcard-ai" aria-label={t('product.tryAi')} title={t('product.tryAi')}><IconSpark size={15} /><span>AI</span></Link>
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
        <div className="row-between pcard-price-row">
          <Price price={p.price} oldPrice={p.oldPrice} />
          {p.colors.length > 1 && (
            <div className="dots">
              {p.colors.slice(0, 5).map((c, i) => <ColorDot key={c.id} hex={c.hex} size="sm" active={i === ci} title={tr(c.name)} onClick={() => setCi(i)} />)}
            </div>
          )}
        </div>
        {p.colors.length > 1 && <Link to={`/product/${p.slug}`} className="pcard-more">{t('catalog.moreColors')}</Link>}
      </div>
      {qr && <QrModal product={p} colorId={color?.id} onClose={() => setQr(false)} />}
    </article>
  );
}

export function ProductGrid({ items, cols = 4 }) {
  return <div className={`pgrid cols-${cols}`}>{items.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}</div>;
}
