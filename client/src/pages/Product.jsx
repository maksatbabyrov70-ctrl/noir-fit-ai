import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { ProductGrid } from '../components/ProductCard.jsx';
import { Spinner, Empty, Price, ColorDot, Breadcrumbs, QtyStepper, Modal } from '../components/Ui.jsx';
import { QrModal } from '../components/QrModal.jsx';
import TryOnWidget from '../components/TryOnWidget.jsx';
import { startTryOnHere, isPhoneScreen } from '../lib/tryon-start.js';
import { dragProduct } from '../components/LiveAI.jsx';
import { media } from '../lib/format.js';
import { IconHeart, IconHeartFill, IconSpark, IconBag, IconQr, IconTruck, IconShield, IconCheck } from '../components/Icons.jsx';

export function useProduct(slug) {
  const [state, setState] = useState({ loading: true });
  const loaded = useRef(null);
  useEffect(() => {
    // переход со старого адреса на канонический: товар уже загружен, повторно не грузим
    if (loaded.current === slug) return;
    setState({ loading: true });
    get(`/api/products/${encodeURIComponent(slug)}`).then((d) => { loaded.current = d.product.slug; setState({ ...d, loading: false }); }).catch((e) => setState({ error: e, loading: false }));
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
                <img src={c.images?.[0]?.url} alt="" />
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

const CHECK_KEYS = ['brand', 'model', 'color', 'type', 'noForeignLogo'];

/** Результат ручной проверки фото: что именно совпадает с товаром (бренд, модель, цвет, тип вещи, нет чужих логотипов) */
export function PhotoMatch({ image }) {
  const { t } = useApp();
  if (!image || !image.checks || !image.match || image.match === 'generated') return null;
  return (
    <div className={`photo-match m-${image.match}`}>
      <div className="photo-match-head"><span className={`match-dot m-${image.match}`} /><strong>{t(`match.${image.match}`)}</strong><span className="muted">{t('photo.checkedByHand')}</span></div>
      <ul>
        {CHECK_KEYS.map((k) => (
          <li key={k} className={image.checks[k] ? 'yes' : 'no'}>{image.checks[k] ? <IconCheck size={13} /> : <span className="dash" aria-hidden="true">–</span>}{t(`photo.short.${k}`)}</li>
        ))}
      </ul>
    </div>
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
  const { t, tr, addToCart, favIds, toggleFav, toast, errText } = useApp();
  const { query } = useLocation();
  const st = useProduct(params.slug);
  const p = st.product;
  const [color, setColorState] = useState(null);
  const [variant, setVariant] = useState(null);
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [qr, setQr] = useState(false);
  const [tow, setTow] = useState(false);
  const [staticQr, setStaticQr] = useState(null);

  useEffect(() => {
    if (!p) return;
    // старый адрес товара → канонический (товар был переименован)
    if (p.slug !== params.slug && String(p.id) !== params.slug) navigate(`/product/${p.slug}${query.color ? `?color=${query.color}` : ''}`, { replace: true, keepScroll: true });
    const c = p.colors.find((x) => x.code === query.color) || p.colors[0];
    setColorState(c); setVariant(null); setImg(0); setQty(1);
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
    await addToCart(variant.id, qty);
  };
  const fav = favIds.has(p.id);
  const images = color.images;
  const showStaticQr = async () => {
    try { setStaticQr(await get(`/api/qr/product/${p.slug}?format=json`)); } catch { /* ignore */ }
  };

  return (
    <div className="container page product-page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { to: `/catalog?category=${p.category.slug}`, label: tr(p.category.name) }, { to: `/brands/${p.brand.slug}`, label: p.brand.name }, { label: tr(p.name) }]} />
      <div className="product-grid">
        <div className="gallery">
          <div className="gallery-main">
            <img src={images[img]?.url || p.image} alt={`${tr(p.name)} — ${tr(color.name)}`} draggable onDragStart={dragProduct(p, color.id)} style={images[img]?.credit?.focus ? { objectPosition: images[img].credit.focus } : undefined} />
            {p.isNew && <span className="tag">{t('product.new')}</span>}
            <button className="tryon-badge" onClick={() => setTow(true)}><IconSpark size={12} /> {t('product.tryOnBadge')}</button>
          </div>
          <div className="gallery-thumbs">
            {images.map((im, i) => (
              <button key={im.id} className={i === img ? 'active' : ''} onClick={() => setImg(i)} aria-label={`${i + 1}`}><img src={im.url} alt="" /></button>
            ))}
          </div>
          <PhotoCredit image={images[img]} />
          <PhotoMatch image={images[img]} />
        </div>
        <div className="pinfo">
          <Link to={`/brands/${p.brand.slug}`} className="pinfo-brand">{p.brand.name}</Link>
          <h1>{tr(p.name)}</h1>
          <Price price={p.price} oldPrice={p.oldPrice} className="price-lg" />
          <ColorSizePicker product={p} color={color} setColor={setColor} variant={variant} setVariant={setVariant} />
          <div className="buy-row">
            <QtyStepper value={qty} onChange={setQty} max={Math.max(1, Math.min(20, variant?.stock || 20))} />
            <button className="btn btn-grow" onClick={add} disabled={!p.stock}><IconBag size={18} /> {p.stock ? t('product.addToCart') : t('product.outOfStock')}</button>
            <button className={`icon-btn bordered ${fav ? 'on' : ''}`} onClick={() => toggleFav(p.id)} aria-label={t('nav.favorites')} aria-pressed={fav}>{fav ? <IconHeartFill /> : <IconHeart />}</button>
          </div>
          <button className="btn btn-ai btn-block" onClick={() => (isPhoneScreen() ? startTryOnHere(p.id, color.id).catch((e) => toast(errText(e), 'error')) : setTow(true))}><IconSpark size={18} /> {t('product.tryAi')}</button>
          <button className="btn btn-outline btn-block btn-sm" onClick={() => setQr(true)}><IconQr size={16} /> {t('tow.phone')}</button>
          <div className="pinfo-perks">
            <span><IconTruck size={18} /> {t('product.delivery')}</span>
            <span><IconShield size={18} /> {t('product.original')}</span>
          </div>
          <div className="pinfo-desc">
            <h4>{t('product.description')}</h4>
            <p>{tr(p.description)}</p>
            <dl>
              <dt>{t('product.brand')}</dt><dd><Link to={`/brands/${p.brand.slug}`}>{p.brand.name}</Link></dd>
              <dt>{t('product.category')}</dt><dd>{tr(p.category.name)}</dd>
              <dt>{t('catalog.gender')}</dt><dd>{t(`gender.${p.gender}`)}</dd>
              <dt>{t('product.sizes')}</dt><dd>{p.sizes.join(', ')}</dd>
              {variant && <><dt>{t('product.sku')}</dt><dd>{variant.sku}</dd></>}
            </dl>
            <button className="link-muted small" onClick={showStaticQr}><IconQr size={14} /> {t('product.staticQr')}</button>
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
