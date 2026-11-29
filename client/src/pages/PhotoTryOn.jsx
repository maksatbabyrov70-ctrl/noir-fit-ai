import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate } from '../lib/router.jsx';
import { post, fileToDataUrl } from '../lib/api.js';
import { media, isDemo } from '../lib/format.js';
import { freeTryOn, vtonSupports } from '../lib/vton.js';
import AiProgress, { Compare } from '../components/AiProgress.jsx';
import { ColorSizePicker } from './Product.jsx';
import { GROUP, loadImage, garmentSource, garmentPreview, fitOnPhoto, garmentForAi } from '../lib/tryon-engine.js';
import { IconBack, IconCamera, IconDownload, IconBag, IconClose, IconImage, IconSpark } from '../components/Icons.jsx';

/**
 * Примерка по фото: снимок с камеры телефона (через системное приложение камеры) или загруженное фото.
 * Работает там, где живая камера недоступна (например, в окне Claude).
 * На своём фото нейросеть сама находит фигуру и сажает вещь (плечи, рукава, талия, силуэт);
 * если модель не загрузилась или фигуры не видно — вещь можно посадить вручную пальцем/мышью.
 */
const START = {
  top: { x: 50, y: 40, w: 62, r: 0 }, dress: { x: 50, y: 50, w: 64, r: 0 }, pants: { x: 50, y: 66, w: 48, r: 0 },
  shorts: { x: 50, y: 58, w: 46, r: 0 }, skirt: { x: 50, y: 60, w: 52, r: 0 }, shoes: { x: 50, y: 90, w: 32, r: 0 },
  cap: { x: 50, y: 10, w: 30, r: 0 }, bag: { x: 68, y: 52, w: 34, r: 0 },
};

function mannequin() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><radialGradient id="b" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#3a3a3a"/><stop offset="1" stop-color="#0d0d0d"/></radialGradient><linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#d9d4cc"/><stop offset=".5" stop-color="#efebe5"/><stop offset="1" stop-color="#cfc9c0"/></linearGradient></defs><rect width="600" height="900" fill="url(#b)"/><g fill="url(#s)"><ellipse cx="300" cy="105" rx="46" ry="56"/><rect x="282" y="150" width="36" height="34" rx="10"/><path d="M200 190 Q300 170 400 190 L420 330 Q412 450 392 560 L208 560 Q188 450 180 330 Z"/><path d="M200 196 L150 360 L136 500 L162 504 L184 372 L214 260 Z"/><path d="M400 196 L450 360 L464 500 L438 504 L416 372 L386 260 Z"/><path d="M210 555 L292 555 L286 830 L238 830 Z"/><path d="M308 555 L390 555 L362 830 L314 830 Z"/></g><ellipse cx="300" cy="860" rx="150" ry="14" fill="#000" opacity=".5"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export default function PhotoTryOn({ token, product: initial, more = [], onExit }) {
  const { t, tr, toast, errText, addToCart, user, meta } = useApp();
  const [product, setProduct] = useState(initial);
  const [color, setColor] = useState(initial.colors[0]);
  const [variant, setVariant] = useState(null);
  const [photo, setPhoto] = useState({ src: mannequin(), ratio: 900 / 600, own: false });
  const [pos, setPos] = useState(START[GROUP[initial.type] || 'top']);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const stage = useRef(null);
  const drag = useRef(null);
  const gs = garmentSource(product, color);
  const [garment, setGarment] = useState(media(gs.src));
  const [auto, setAuto] = useState({ status: 'idle' }); // idle | working | done | fail
  const [manual, setManual] = useState(false);
  useEffect(() => {
    let off = false;
    garmentPreview(media(gs.src), product.type, gs.productPhoto).then((u) => { if (!off) setGarment(u); }).catch(() => setGarment(media(gs.src)));
    return () => { off = true; };
  }, [gs.src, product.type]);
  // AI-посадка: запускается на каждом своём фото и при смене вещи/цвета
  useEffect(() => {
    if (!photo.own || manual) return;
    let off = false;
    setAuto({ status: 'working' });
    fitOnPhoto(photo.src, { src: media(gs.src), type: product.type, hex: color.hex, productPhoto: gs.productPhoto, product })
      .then((r) => { if (!off) setAuto(r.ok ? { status: 'done', image: r.image } : { status: 'fail', code: r.code }); })
      .catch(() => { if (!off) setAuto({ status: 'fail', code: 'MODEL_FAILED' }); });
    return () => { off = true; };
  }, [photo.src, photo.own, gs.src, color.hex, product.type, manual]);
  const showAuto = photo.own && !manual && auto.status === 'done';
  const all = [initial, ...more].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);

  useEffect(() => { setPos(START[GROUP[product.type] || 'top']); }, [product.id]);

  const pick = async (file) => {
    if (!file) return;
    try {
      const src = await fileToDataUrl(file);
      const img = await loadImage(src);
      setManual(false);
      setPhoto({ src, ratio: img.naturalHeight / img.naturalWidth, own: true });
    } catch { toast(t('err.INVALID_IMAGE'), 'error'); }
  };
  const switchProduct = (x) => {
    const full = x.colors[0].images ? x : { ...x, colors: x.colors.map((c) => ({ ...c, images: [{ id: 0, url: c.image, kind: 'generated' }] })) };
    setProduct(full); setColor(full.colors[0]); setVariant(null);
  };

  const onDown = (e) => {
    e.preventDefault();
    const r = stage.current.getBoundingClientRect();
    drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y, w: r.width, h: r.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setPos((p) => ({ ...p, x: Math.max(0, Math.min(100, d.x + ((e.clientX - d.sx) / d.w) * 100)), y: Math.max(0, Math.min(100, d.y + ((e.clientY - d.sy) / d.h) * 100)) }));
  };
  const onUp = () => { drag.current = null; };

  const compose = async () => {
    const bg = await loadImage(photo.src);
    const g = await loadImage(garment);
    const W = Math.min(1200, bg.naturalWidth || 600), H = Math.round(W * photo.ratio);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(bg, 0, 0, W, H);
    const gw = (pos.w / 100) * W, gh = gw * 1.25;
    ctx.translate((pos.x / 100) * W, (pos.y / 100) * H);
    ctx.rotate((pos.r * Math.PI) / 180);
    ctx.drawImage(g, -gw / 2, -gh / 2, gw, gh);
    return c.toDataURL('image/jpeg', 0.9);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await post(`/api/m/${token}/results`, { image: showAuto ? auto.image : await compose(), productId: product.id, colorId: color.id });
      setResult(r);
    } catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); }
  };
  // фотореалистичная генерация (FASHN AI) — только на сервере с ключом
  const freeAi = !meta?.features?.ai;
  const [aiStage, setAiStage] = useState(null);
  const genAi = async () => {
    if (freeAi && !vtonSupports(product)) { toast(t('vton.onlyTops'), 'error'); return; }
    setBusy('ai');
    try {
      if (!freeAi) {
        const personImage = photo.src, garmentImage = await garmentForAi(product, color);
        const r = await post(`/api/m/${token}/ai`, { personImage, garmentImage, productId: product.id, colorId: color.id });
        setResult(r);
      } else {
        // бесплатная генеративная примерка (IDM-VTON на Hugging Face)
        const r = await freeTryOn({ personSrc: photo.src, product, color, onStatus: setAiStage });
        let saved = {};
        if (!r.remote) { try { saved = await post(`/api/m/${token}/results`, { image: r.image, productId: product.id, colorId: color.id }); } catch { /* показываем и без сохранения */ } }
        setResult({ ...saved, image: r.image, before: r.before, kind: 'ai' });
      }
    } catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); setAiStage(null); }
  };
  const aiText = aiStage ? (aiStage.stage === 'queue' ? t('vton.queue', { n: aiStage.position ?? '…' }) : aiStage.stage === 'generating' ? t('vton.generating') : t('vton.connect')) : null;
  const buy = async () => {
    if (!variant) { toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) navigate('/checkout');
  };

  return (
    <div className="photo-try">
      <div className="photo-top">
        <button className="icon-btn" onClick={onExit} aria-label={t('common.back')}><IconBack /></button>
        <div><small>{product.brand.name}</small><strong>{tr(product.name)}</strong></div>
        <span className="tag tag-light">{t('photo.mode')}</span>
      </div>
      <div className="photo-layout">
        <div className="photo-stage-wrap">
          <div className="photo-stage" ref={stage} style={{ aspectRatio: `1 / ${photo.ratio}` }}>
            {showAuto ? <img src={auto.image} alt={tr(product.name)} className="photo-bg photo-fitted" draggable="false" /> : <>
              <img src={photo.src} alt="" className="photo-bg" draggable="false" />
              {!(photo.own && !manual && auto.status === 'working') && <img src={garment} alt={tr(product.name)} className="photo-garment" draggable="false"
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${pos.w}%`, transform: `translate(-50%, -50%) rotate(${pos.r}deg)` }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />}
            </>}
            {photo.own && !manual && auto.status === 'working' && <div className="photo-scan"><span /><p><IconSpark size={16} /> {t('photo.aiWorking')}</p></div>}
          </div>
          {photo.own && !manual && auto.status === 'done' && <p className="photo-ai-ok"><IconSpark size={15} /> {t('photo.aiDone')} <button className="link-muted small" onClick={() => setManual(true)}>{t('photo.toManual')}</button></p>}
          {photo.own && !manual && auto.status === 'fail' && <p className="photo-ai-fail">{t(`photo.aiFail.${auto.code}`, {}) !== `photo.aiFail.${auto.code}` ? t(`photo.aiFail.${auto.code}`) : t('photo.aiFail.MODEL_FAILED')} {t('photo.dragHint')}</p>}
          {photo.own && manual && <p className="muted small center">{t('photo.dragHint')} <button className="link-muted small" onClick={() => setManual(false)}>{t('photo.toAuto')}</button></p>}
          {!photo.own && <p className="muted small center">{t('photo.mannequinHint')}</p>}
        </div>
        <div className="photo-panel">
          <div className="photo-upload">
            <label className="btn btn-block"><IconCamera size={18} /> {t('photo.take')}
              <input type="file" accept="image/*" capture="user" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
            </label>
            <label className="btn btn-outline btn-block"><IconImage size={18} /> {t('photo.upload')}
              <input type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
            </label>
            {photo.own && <button className="link-muted small" onClick={() => setPhoto({ src: mannequin(), ratio: 1.5, own: false })}>{t('photo.mannequin')}</button>}
          </div>
          {photo.own && <button className="btn btn-ai btn-block" onClick={genAi} disabled={busy === 'ai'}><IconSpark size={18} /> {busy === 'ai' ? t('photo.aiGenerating') : t('photo.aiReal')}</button>}
          {photo.own && !meta?.features?.ai && <p className={`muted small ${aiText ? 'vton-live' : ''}`}>{aiText || t('vton.note')}</p>}
          <div className={`photo-sliders ${showAuto ? 'is-off' : ''}`}>
            <label><span>{t('photo.size')}</span><input type="range" min="10" max="100" value={pos.w} onChange={(e) => setPos({ ...pos, w: Number(e.target.value) })} /></label>
            <label><span>{t('photo.rotate')}</span><input type="range" min="-30" max="30" value={pos.r} onChange={(e) => setPos({ ...pos, r: Number(e.target.value) })} /></label>
            <button className="link-muted small" onClick={() => setPos(START[GROUP[product.type] || 'top'])}>{t('photo.resetPos')}</button>
          </div>
          <div className="photo-products">
            {all.map((x) => (
              <button key={x.id} className={`cam-prod ${product.id === x.id ? 'active' : ''}`} onClick={() => switchProduct(x)} aria-label={tr(x.name)}><img src={x.image} alt="" /></button>
            ))}
          </div>
          <ColorSizePicker product={product} color={color} setColor={(c) => { setColor(c); setVariant(null); }} variant={variant} setVariant={setVariant} compact />
          <div className="row-gap">
            <button className="btn btn-outline btn-grow" onClick={save} disabled={busy}><IconDownload size={16} /> {busy === true ? '…' : t('m.save')}</button>
            <button className="btn btn-grow" onClick={buy}><IconBag size={16} /> {t('m.buy')}</button>
          </div>
          <p className="muted small">{t('photo.note')}</p>
        </div>
      </div>
      {busy === 'ai' && freeAi && <AiProgress image={photo.src} stage={aiStage} />}
      {result && (
        <div className="cam-result">
          <div className="cam-result-inner">
            <div className="row-between"><span className="tag">{t('photo.mode')}</span><button className="cam-btn" onClick={() => setResult(null)} aria-label={t('common.close')}><IconClose /></button></div>
            {result.before ? <Compare before={result.before} after={result.image} /> : <img src={result.image} alt="" />}
            <p className="small">{result.savedToAccount ? t('m.savedAccount') : user ? t('m.savedSession') : t('m.savedGuest')}</p>
            <div className="row-gap">
              {user && <Link className="btn btn-light" to="/account/tryons">{t('account.tryons')}</Link>}
              <button className="btn btn-glass" onClick={buy}><IconBag size={16} /> {t('m.buy')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
