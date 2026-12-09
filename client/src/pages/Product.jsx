import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, Price, ColorDot, Breadcrumbs, Modal } from '../components/Ui.jsx';
import { QrModal } from '../components/QrModal.jsx';
import TryOnWidget from '../components/TryOnWidget.jsx';
import { startTryOnHere, isPhoneScreen } from '../lib/tryon-start.js';
import { dragProduct } from '../components/LiveAI.jsx';
import { media, sized } from '../lib/format.js';
import { IconHeart, IconHeartFill, IconSpark, IconBag, IconQr, IconTruck, IconShield } from '../components/Icons.jsx';

export function useProduct(slug) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    setState({ loading: true });
    get(`/api/products/${encodeURIComponent(slug)}`).then((d) => setState({ ...d, loading: false })).catch((e) => setState({ error: e, loading: false }));
  }, [slug]);
  return state;
}

export function ColorSizePicker({ product, color, setColor, variant, setVariant, compact }) {
  const { t, tr } = useApp();
  return (
    <>
      <div className="pick-block">
        <div className="pick-label">{t('product.color')}: <strong>{tr(color.name)}</strong></div>
        {compact ? (
          <div className="dots lg">
            {product.colors.map((c) => <ColorDot key={c.id} hex={c.hex} size="lg" active={c.id === color.id} title={tr(c.name)} onClick={() => setColor(c)} />)}
          </div>
        ) : (
          <div className="color-thumbs">
            {product.colors.map((c) => (
              <button key={c.id} type="button" className={c.id === color.id ? 'active' : ''} onClick={() => setColor(c)} title={tr(c.name)} aria-label={tr(c.name)}>
                <img src={sized(c.images?.[0]?.url, 72)} alt="" decoding="async" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pick-block">
        <div className="pick-label">{t('product.size')}{variant && <>: <strong>{variant.size}</strong></>}</div>
        <div className="size-row">
          {color.variants.map((v) => (
            <button key={v.id} type="button" className={`size-btn ${variant?.id === v.id ? 'active' : ''}`} disabled={v.stock <= 0} onClick={() => setVariant(v)} title={v.stock <= 0 ? t('product.outOfStock') : ''}>{v.size}</button>
          ))}
        </div>
        {!compact && variant && variant.stock > 0 && variant.stock <= 3 && <p className="hint-warn">{t('product.fewLeft', { n: variant.stock })}</p>}
      </div>
    </>
  );
}

/** Подпись к фото: источник, автор и насколько фото соответствует модели */
export function PhotoCredit({ image }) {
  const { t } = useApp();
  if (!image) return null;
  if ((image.kind === 'upload' || image.kind === 'cutout') && image.credit && image.credit.source === 'official') return <p className="photo-note">{t('photo.official')}</p>;
  if (image.kind === 'photo' && image.credit) {
    const c = image.credit;
    return (
      <p className="photo-note">
        {t(`photo.match.${c.match}`)} · {t('photo.source')}: <a href={c.page} target="_blank" rel="noreferrer">{c.source}{c.author ? `, ${c.author}` : ''}</a>
      </p>
    );
  }
  return <p className="photo-note">{image.kind === 'generated' ? t('product.photoGenerated') : t('product.photoReal')}</p>;
}

export default function Product({ params }) {
  const { t, tr, addToCart, favIds, toggleFav, toast, errText, meta, fmt } = useApp();
  const { query } = useLocation();
  const st = useProduct(params.slug);
  const p = st.product;
  const [color, setColorState] = useState(null);
  const [variant, setVariant] = useState(null);
  const [img, setImg] = useState(0);
  const [qr, setQr] = useState(false);
  const [tow, setTow] = useState(false);
  const [staticQr, setStaticQr] = useState(null);

  useEffect(() => {
    if (!p) return;
    const c = p.colors.find((x) => x.code === query.color) || p.colors[0];
    setColorState(c); setVariant(null); setImg(0);
    if (query.tryon === '1') setTow(true);
  }, [p]);

  if (st.loading) return <div className="page container"><Spinner /></div>;
  if (st.error || !p) return <div className="page container"><Empty title={t('err.PRODUCT_NOT_FOUND')} action={<Link className="btn" to="/catalog">{t('home.toCatalog')}</Link>} /></div>;
  if (!color) return null;

  const setColor = (c) => {
    setColorState(c); setImg(0);
    setVariant((v) => (v ? c.variants.find((x) => x.size === v.size && x.stock > 0) || null : null));
    navigate(`/product/${p.slug}?color=${c.code}`, { replace: true, keepScroll: true });
  };
  const add = async () => {
    if (!variant) { toast(t('product.selectSizeFirst'), 'error'); return; }
    await addToCart(variant.id, 1);
  };
  const fav = favIds.has(p.id);
  const images = color.images;
  const off = p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  const delivery = meta?.delivery || { price: 250, freeFrom: 5000 };
  const showStaticQr = async () => {
    try { setStaticQr(await get(`/api/qr/product/${p.slug}?format=json`)); } catch { /* ignore */ }
  };

  return (
    <div className="container page product-page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { to: `/catalog?category=${p.category.slug}`, label: tr(p.category.name) }, { to: `/brands/${p.brand.slug}`, label: p.brand.name }, { label: tr(p.name) }]} />
      <div className="product-grid">
        <div className="gallery">
          <div className="gallery-main">
            <img src={images[img]?.url || p.image} alt={`${tr(p.name)} — ${tr(color.name)}`} draggable onDragStart={dragProduct(p, color.id)} />
            {p.isNew && <span className="tag">{t('product.new')}</span>}
            <button className="tryon-badge" onClick={() => setTow(true)}><IconSpark size={12} /> Try-On</button>
          </div>
          {images.length > 1 && (
            <div className="gallery-thumbs">
              {images.map((im, i) => (
                <button key={im.id} className={i === img ? 'active' : ''} onClick={() => setImg(i)} aria-label={`${i + 1}`}><img src={sized(im.url, 80)} alt="" decoding="async" /></button>
              ))}
            </div>
          )}
          <PhotoCredit image={images[img]} />
        </div>
        <div className="pinfo">
          <Link to={`/brands/${p.brand.slug}`} className="pinfo-brand">{p.brand.name}</Link>
          <h1>{tr(p.name)}</h1>
          <div className="pinfo-price">
            <Price price={p.price} oldPrice={p.oldPrice} className="price-lg" />
            {off > 0 && <span className="pinfo-off" title={t('product.off', { n: off })}>−{off}%</span>}
          </div>
          <ColorSizePicker product={p} color={color} setColor={setColor} variant={variant} setVariant={setVariant} />
          <div className="buy-row">
            <button className="btn btn-grow" onClick={add} disabled={!p.stock}><IconBag size={18} /> {p.stock ? t('product.addToCart') : t('product.outOfStock')}</button>
            <button className={`icon-btn bordered ${fav ? 'on' : ''}`} onClick={() => toggleFav(p.id)} aria-label={t('nav.favorites')} aria-pressed={fav}>{fav ? <IconHeartFill /> : <IconHeart />}</button>
          </div>
          <button className="btn btn-ai btn-block" onClick={() => (isPhoneScreen() ? startTryOnHere(p.id, color.id).catch((e) => toast(errText(e), 'error')) : setTow(true))}><IconSpark size={18} /> {t('product.tryAi')}</button>
          <button className="btn btn-outline btn-block btn-sm" onClick={() => setQr(true)}><IconQr size={16} /> {t('tow.phone')}</button>
          <ul className="pinfo-perks">
            <li><IconTruck size={18} /> {t('bar.freeShip', { sum: fmt(delivery.freeFrom) })}</li>
            <li><IconShield size={18} /> {t('product.original')}</li>
          </ul>
          <div className="acc">
            <details open>
              <summary>{t('product.description')}</summary>
              <p>{tr(p.description)}</p>
            </details>
            <details>
              <summary>{t('product.details')}</summary>
              <dl>
                <dt>{t('product.brand')}</dt><dd><Link to={`/brands/${p.brand.slug}`}>{p.brand.name}</Link></dd>
                <dt>{t('product.category')}</dt><dd>{tr(p.category.name)}</dd>
                <dt>{t('catalog.gender')}</dt><dd>{t(`gender.${p.gender}`)}</dd>
                <dt>{t('product.sizes')}</dt><dd>{p.sizes.join(', ')}</dd>
                {variant && <><dt>SKU</dt><dd>{variant.sku}</dd></>}
              </dl>
              <button className="link-muted small" onClick={showStaticQr}><IconQr size={14} /> {t('product.staticQr')}</button>
            </details>
            <details>
              <summary>{t('product.shipping')}</summary>
              <p>{t('product.shippingText', { price: fmt(delivery.price), sum: fmt(delivery.freeFrom) })} {t('product.payText')}{meta?.transfer ? ` ${t('product.payTransfer', { bank: meta.transfer.bank })}` : ''}{meta?.features?.onlinePayment ? ` ${t('product.payOnline')}` : ''}</p>
            </details>
          </div>
        </div>
      </div>
      {st.related?.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>{t('product.related')}</h2></div>
          <ProductGrid items={st.related.slice(0, 4)} />
        </section>
      )}
      {qr && <QrModal product={p} colorId={color.id} onClose={() => setQr(false)} />}
      {tow && <TryOnWidget product={p} color={color} onClose={() => setTow(false)} />}
      <Modal open={!!staticQr} onClose={() => setStaticQr(null)} title={t('product.staticQr')}>
        {staticQr && (
          <div className="static-qr">
            <div className="qr-box" dangerouslySetInnerHTML={{ __html: staticQr.svg }} />
            <p className="muted small">{t('product.staticQrText')}</p>
            <code className="small">{staticQr.url}</code>
            <a className="btn btn-outline btn-block" href={media(`/api/qr/product/${p.slug}`)} download={`qr-${p.slug}.svg`}>{t('common.download')} SVG</a>
          </div>
        )}
      </Modal>
    </div>
  );
}
