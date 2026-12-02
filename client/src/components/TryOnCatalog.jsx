import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { media, sized } from '../lib/format.js';
import { Price } from './Ui.jsx';
import { ColorSizePicker } from '../pages/Product.jsx';
import { IconBag, IconArrow } from './Icons.jsx';

const cache = new Map();
const pic = (p) => p.image || p.colors?.[0]?.image || p.colors?.[0]?.images?.[0]?.url;

/**
 * Каталог прямо в примерочной: категории и карточки (бренд, название, цена).
 * Нажатие на карточку загружает товар целиком (цвета, размеры, фото) и сразу надевает его — без перезагрузки.
 */
export function TryOnCatalog({ current, onPick, filter = null, compact = false }) {
  const { t, tr, meta, toast, errText } = useApp();
  const [cat, setCat] = useState(() => (current && current.category && current.category.slug) || '');
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(null);
  const listRef = useRef(null);
  useEffect(() => {
    let off = false;
    const key = cat || 'all';
    if (cache.has(key)) { setItems(cache.get(key)); return undefined; }
    setItems(null);
    get(`/api/products?limit=40&sort=popular${cat ? `&category=${encodeURIComponent(cat)}` : ''}`)
      .then((d) => { cache.set(key, d.items); if (!off) setItems(d.items); })
      .catch(() => { if (!off) setItems([]); });
    return () => { off = true; };
  }, [cat]);
  useEffect(() => { if (listRef.current) listRef.current.scrollLeft = 0; }, [cat]);
  const pick = async (p) => {
    if (current && current.id === p.id) return;
    setLoading(p.id);
    try {
      const d = await get(`/api/products/${encodeURIComponent(p.slug)}`);
      onPick(d.product, d.product.colors[0]);
    } catch (e) { toast(errText(e), 'error'); } finally { setLoading(null); }
  };
  const cats = meta ? meta.categories : [];
  const shown = (items || []).filter((p) => !filter || filter(p));
  return (
    <div className={`toc ${compact ? 'compact' : ''}`}>
      <div className="toc-cats" role="tablist" aria-label={t('catalog.categories')}>
        <button type="button" role="tab" aria-selected={!cat} className={!cat ? 'on' : ''} onClick={() => setCat('')}>{t('toc.all')}</button>
        {cats.map((c) => (
          <button key={c.slug} type="button" role="tab" aria-selected={cat === c.slug} className={cat === c.slug ? 'on' : ''} onClick={() => setCat(c.slug)}>{tr(c.name)}</button>
        ))}
      </div>
      <div className="toc-list" ref={listRef}>
        {!items && Array.from({ length: 4 }, (_, i) => <span key={i} className="toc-card skeleton" aria-hidden="true" />)}
        {items && shown.length === 0 && <p className="toc-empty">{t('search.nothing')}</p>}
        {shown.map((p) => (
          <button key={p.id} type="button" className={`toc-card ${current && current.id === p.id ? 'on' : ''} ${loading === p.id ? 'busy' : ''}`} onClick={() => pick(p)} aria-pressed={!!(current && current.id === p.id)}>
            <span className="toc-img"><img src={sized(media(pic(p)), 112)} alt="" loading="lazy" decoding="async" /></span>
            <small>{p.brand.name}</small>
            <span className="toc-name">{tr(p.name)}</span>
            <Price price={p.price} oldPrice={p.oldPrice} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Выбранная вещь: бренд, название, цена, цвета и размеры, покупка и ссылка на товар */
export function TryOnProduct({ product, color, setColor, variant, setVariant, onBuy, onAdd, open = true, extra = null }) {
  const { t, tr } = useApp();
  if (!product || !color) return null;
  return (
    <div className="top-info">
      <div className="top-head">
        <div className="top-title">
          <small>{product.brand.name}</small>
          <strong>{tr(product.name)}</strong>
        </div>
        <Price price={product.price} oldPrice={product.oldPrice} />
      </div>
      {open && <ColorSizePicker product={product} color={color} setColor={setColor} variant={variant} setVariant={setVariant} compact />}
      <div className="top-actions">
        {onAdd && <button type="button" className="btn btn-glass btn-sm" onClick={onAdd}><IconBag size={15} /> {t('product.addToCart')}</button>}
        {onBuy && <button type="button" className="btn btn-light btn-sm" onClick={onBuy}>{t('m.buyNow')}</button>}
        <Link to={`/product/${product.slug}?color=${color.code}`} className="top-link">{t('tryon.openProduct')} <IconArrow size={14} /></Link>
      </div>
      {extra}
    </div>
  );
}

/** Переключатель режимов примерочной: «AI Live» (камера) ↔ «По фото» (AI-генерация) */
export function ModeSwitch({ mode, onChange }) {
  const { t } = useApp();
  return (
    <div className="mode-switch" role="tablist" aria-label={t('mode.label')}>
      {[['live', t('mode.live')], ['photo', t('mode.photo')]].map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => mode !== k && onChange(k)}>{l}</button>
      ))}
    </div>
  );
}
