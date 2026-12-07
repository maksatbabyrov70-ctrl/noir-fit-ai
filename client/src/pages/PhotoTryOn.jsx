import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate } from '../lib/router.jsx';
import { post, fileToDataUrl } from '../lib/api.js';
import { media } from '../lib/format.js';
import { vtonSupports, hfToken, garmentInput } from '../lib/vton.js';
import { geminiCost } from '../lib/gemini.js';
import AiProgress, { Compare, useAiGenerate, AiStatus, HfTokenModal, useVtonError, AiError, GeminiKeyModal, useGeminiOn, geminiNote, reasonKey } from '../components/AiProgress.jsx';
import { TryOnCatalog, TryOnProduct, ModeSwitch } from '../components/TryOnCatalog.jsx';
import { AiVideo } from '../components/AiVideo.jsx';
import { GROUP, loadImage, garmentSource, garmentPreview, fitOnPhoto, garmentForAi } from '../lib/tryon-engine.js';
import { IconBack, IconCamera, IconDownload, IconBag, IconClose, IconImage, IconSpark } from '../components/Icons.jsx';

/**
 * Режим 2 — примерка по фотографии.
 * 1) своё фото (камера телефона или файл), 2) вещь из каталога, 3) AI-генерация: нейросеть заново рисует
 * человека в этой вещи (IDM-VTON / Leffa / CatVTON на Hugging Face или FASHN AI на сервере).
 * До генерации показывается быстрый ПРЕДПРОСМОТР — это наложение по позе, и так и подписано.
 */
const START = {
  top: { x: 50, y: 40, w: 62, r: 0 }, dress: { x: 50, y: 50, w: 64, r: 0 }, pants: { x: 50, y: 66, w: 48, r: 0 },
  shorts: { x: 50, y: 58, w: 46, r: 0 }, skirt: { x: 50, y: 60, w: 52, r: 0 }, shoes: { x: 50, y: 90, w: 32, r: 0 },
  cap: { x: 50, y: 10, w: 30, r: 0 }, bag: { x: 68, y: 52, w: 34, r: 0 },
};

function mannequin() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><radialGradient id="b" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#2a2a2e"/><stop offset="1" stop-color="#0b0b0c"/></radialGradient><linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#d9d4cc"/><stop offset=".5" stop-color="#efebe5"/><stop offset="1" stop-color="#cfc9c0"/></linearGradient></defs><rect width="600" height="900" fill="url(#b)"/><g fill="url(#s)"><ellipse cx="300" cy="105" rx="46" ry="56"/><rect x="282" y="150" width="36" height="34" rx="10"/><path d="M200 190 Q300 170 400 190 L420 330 Q412 450 392 560 L208 560 Q188 450 180 330 Z"/><path d="M200 196 L150 360 L136 500 L162 504 L184 372 L214 260 Z"/><path d="M400 196 L450 360 L464 500 L438 504 L416 372 L386 260 Z"/><path d="M210 555 L292 555 L286 830 L238 830 Z"/><path d="M308 555 L390 555 L362 830 L314 830 Z"/></g><ellipse cx="300" cy="860" rx="150" ry="14" fill="#000" opacity=".5"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** Фото с телефона бывает 12 Мп — уменьшаем до 1600 px (быстрее, без зависаний), поворот по EXIF применяет браузер */
async function normalizePhoto(file) {
  const src = await fileToDataUrl(file);
  const img = await loadImage(src);
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  if (k === 1 && /^data:image\/jpe?g/.test(src)) return { src, ratio: img.naturalHeight / img.naturalWidth };
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/jpeg', 0.92), ratio: c.height / c.width };
}

const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', { type: 'image/jpeg' })] })); } catch { return false; } };
async function shareImage(dataUrl, title) {
  const b = await (await fetch(dataUrl)).blob();
  await navigator.share({ files: [new File([b], 'noir-fit-ai-tryon.jpg', { type: b.type || 'image/jpeg' })], title });
}

/** Результат AI: до/после, какая модель, скачать, поделиться, купить */
export function AiResult({ result, product, onClose, onBuy, children }) {
  const { t, user } = useApp();
  const gOn = useGeminiOn();
  const [gemOpen, setGemOpen] = useState(false);
  if (!result) return null;
  const ai = result.kind === 'ai';
  // сделала бесплатная нейросеть, а Gemini не подключён — подсказываем, как получить точнее
  const better = ai && !gOn && !result.notice && !/Gemini|FASHN/i.test(result.model || '');
  return (
    <div className="cam-result" role="dialog" aria-label={ai ? t('tryon.kindAi') : t('tryon.kindAr')}>
      <div className="cam-result-inner">
        <div className="row-between">
          <span className={`tag ${ai ? 'tag-ai' : ''}`}>{ai ? `${t('tryon.kindAi')}${result.model ? ` · ${result.model}` : ''}` : t('tryon.kindAr')}</span>
          <button className="cam-btn" onClick={onClose} aria-label={t('common.close')}><IconClose /></button>
        </div>
        {result.before ? <Compare before={result.before} after={result.image} /> : <img src={result.image} alt="" />}
        {/* настоящее AI-видео: нейросеть «оживляет» это фото. Кнопка сразу под фото, чтобы её не искать.
            Фото с чужого сервера (remote) браузер прочитать не даст — там кнопки нет */}
        {ai && !result.remote && <AiVideo image={result.image} />}
        {ai && <p className="small res-meta">{t('res.aiMeta', { s: result.seconds || '—' })}{result.garment === 'drawing' ? ` ${t('res.drawing')}` : result.garment === 'photo' ? ` ${t('res.photo')}` : result.garment === 'catalog' ? ` ${t('res.catalog')}` : ''}</p>}
        {ai && result.notice && <p className="small res-notice">{t('gemini.fellBack', { why: t(reasonKey(result.notice.code)) })}</p>}
        {better && (
          <p className="small res-better">
            {t('res.better', { p: geminiCost() })}{' '}
            <button type="button" className="res-better-btn" onClick={() => setGemOpen(true)}>{t('gemini.connectShort')}</button>
          </p>
        )}
        {!ai && <p className="small res-meta">{t('res.arMeta')}</p>}
        <p className="small">{result.id || result.savedToAccount ? (result.savedToAccount ? t('m.savedAccount') : user ? t('m.savedSession') : t('m.savedGuest')) : result.remote ? t('res.remote') : t('res.notSaved')}</p>
        <div className="row-gap">
          <a className="btn btn-light" href={result.image} download="noir-fit-ai-tryon.jpg" target={result.remote ? '_blank' : undefined} rel="noreferrer"><IconDownload size={16} /> {t('common.download')}</a>
          {!result.remote && canShareFiles() && <button className="btn btn-glass" onClick={() => shareImage(result.image, product ? product.brand.name : 'NOIR FIT AI').catch(() => {})}>{t('res.share')}</button>}
          {onBuy && <button className="btn btn-glass" onClick={onBuy}><IconBag size={16} /> {t('m.buy')}</button>}
          {user && (result.id || result.savedToAccount) && <Link className="btn btn-glass" to="/account/tryons">{t('account.tryons')}</Link>}
        </div>
        {children}
      </div>
      <GeminiKeyModal open={gemOpen} onClose={() => setGemOpen(false)} />
    </div>
  );
}

/**
 * Что получит нейросеть в качестве вещи: вырезка с фото товара, официальное фото или рисунок.
 * Считается заранее (пока человек выбирает размер) — генерация потом не ждёт, а покупатель видит вход нейросети.
 */
function useGarmentFeed(product, color, on) {
  const [feed, setFeed] = useState(null); // { working } | { kind, url }
  useEffect(() => {
    if (!on) { setFeed(null); return undefined; }
    let off = false;
    setFeed({ working: true });
    garmentInput(product, color)
      .then((g) => { if (!off) setFeed({ kind: g.kind, url: g.canvas.toDataURL('image/jpeg', 0.86) }); })
      .catch(() => { if (!off) setFeed(null); });
    return () => { off = true; };
  }, [product.id, color.id, on]);
  return feed;
}

export default function PhotoTryOn({ token, product: initial, onExit, onLive = null }) {
  const { t, tr, toast, errText, addToCart, meta } = useApp();
  const [product, setProduct] = useState(initial);
  const [color, setColor] = useState(initial.colors[0]);
  const [variant, setVariant] = useState(null);
  const [photo, setPhoto] = useState({ src: mannequin(), ratio: 900 / 600, own: false });
  const [pos, setPos] = useState(START[GROUP[initial.type] || 'top']);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [gemOpen, setGemOpen] = useState(false);
  const gOn = useGeminiOn();
  const stage = useRef(null);
  const drag = useRef(null);
  const gs = garmentSource(product, color);
  const [garment, setGarment] = useState(media(gs.src));
  const [auto, setAuto] = useState({ status: 'idle' }); // idle | working | done | fail
  const [manual, setManual] = useState(false);
  const gen = useAiGenerate();
  const vErr = useVtonError();
  useEffect(() => {
    let off = false;
    garmentPreview(media(gs.src), product.type, gs.productPhoto).then((u) => { if (!off) setGarment(u); }).catch(() => setGarment(media(gs.src)));
    return () => { off = true; };
  }, [gs.src, product.type]);
  // предпросмотр по позе: на каждом своём фото и при смене вещи/цвета
  useEffect(() => {
    if (!photo.own || manual) return undefined;
    let off = false;
    setAuto({ status: 'working' });
    fitOnPhoto(photo.src, { src: media(gs.src), type: product.type, hex: color.hex, productPhoto: gs.productPhoto, product })
      .then((r) => { if (!off) setAuto(r.ok ? { status: 'done', image: r.image, pose: r.pose } : { status: 'fail', code: r.code, pose: r.pose }); })
      .catch(() => { if (!off) setAuto({ status: 'fail', code: 'MODEL_FAILED' }); });
    return () => { off = true; };
  }, [photo.src, photo.own, gs.src, color.hex, product.type, manual]);
  const showAuto = photo.own && !manual && auto.status === 'done';
  useEffect(() => { setPos(START[GROUP[product.type] || 'top']); }, [product.id]);

  const pick = async (file) => {
    if (!file) return;
    try {
      const p = await normalizePhoto(file);
      setManual(false); setResult(null);
      setPhoto({ ...p, own: true });
    } catch { toast(t('err.INVALID_IMAGE'), 'error'); }
  };
  const choose = (p, c) => { setProduct(p); setColor(c); setVariant(null); };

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
  const saveResult = async (image) => {
    try { return await post(`/api/m/${token}/results`, { image, productId: product.id, colorId: color.id }); } catch { return {}; }
  };
  // сохранить предпросмотр (честно подписан как наложение)
  const savePreview = async () => {
    setBusy(true);
    try {
      const image = showAuto ? auto.image : await compose();
      const r = await post(`/api/m/${token}/results`, { image, productId: product.id, colorId: color.id });
      setResult({ ...r, image, kind: 'ar' });
    } catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); }
  };
  // настоящая генерация: FASHN AI на сервере (если подключён) или открытые нейросети на Hugging Face
  const serverAi = !!meta?.features?.ai;
  const genAi = async () => {
    if (!photo.own) { toast(t('photo.needPhoto'), 'error'); return; }
    if (!serverAi && !vtonSupports(product) && !gOn) { toast(t('vton.onlyTops'), 'error'); return; }
    if (serverAi) {
      setBusy('ai');
      try {
        const personImage = photo.src, garmentImage = await garmentForAi(product, color);
        const r = await post(`/api/m/${token}/ai`, { personImage, garmentImage, productId: product.id, colorId: color.id });
        setResult({ ...r, before: photo.src, kind: 'ai', model: r.model || 'FASHN AI' });
      } catch (e) { toast(vErr(e), 'error'); } finally { setBusy(false); }
      return;
    }
    const r = await gen.run({ personSrc: photo.src, product, color, hint: auto.pose || null });
    if (r) await finishAi(r);
  };
  const finishAi = async (r) => {
    const saved = r.remote ? {} : await saveResult(r.image);
    setResult({ ...saved, ...r, kind: 'ai' });
  };
  const buy = async () => {
    if (!variant) { toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) navigate('/checkout');
  };
  const add = async () => {
    if (!variant) { toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) toast(t('toast.added'), 'ok');
  };
  const supported = serverAi || vtonSupports(product) || gOn;
  const feed = useGarmentFeed(product, color, photo.own && !serverAi && !gOn && vtonSupports(product));
  const label = !photo.own ? t('photo.mannequinBadge') : showAuto ? t('photo.previewBadge') : manual || auto.status === 'fail' ? t('photo.manualBadge') : t('photo.previewBadge');

  return (
    <div className="photo-try">
      <div className="photo-top">
        <button className="cam-btn" onClick={onExit} aria-label={t('common.back')}><IconBack /></button>
        <div className="photo-top-title"><small>NOIR FIT AI</small><strong>{t('photo.mode')}</strong></div>
        {onLive && <ModeSwitch mode="photo" onChange={(m) => { if (m === 'live') onLive(); }} />}
      </div>
      <div className="photo-layout">
        <div className="photo-stage-wrap" style={{ '--pr': photo.ratio }}>
          <div className="photo-stage" ref={stage} style={{ aspectRatio: `1 / ${photo.ratio}` }}>
            {showAuto ? <img src={auto.image} alt={tr(product.name)} className="photo-bg photo-fitted" draggable="false" /> : <>
              <img src={photo.src} alt="" className="photo-bg" draggable="false" />
              {!(photo.own && !manual && auto.status === 'working') && <img src={garment} alt={tr(product.name)} className="photo-garment" draggable="false"
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${pos.w}%`, transform: `translate(-50%, -50%) rotate(${pos.r}deg)` }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />}
            </>}
            {photo.own && !manual && auto.status === 'working' && <div className="photo-scan"><span /><p>{t('photo.aiWorking')}</p></div>}
            <span className="photo-badge">{label}</span>
          </div>
          {photo.own && !manual && auto.status === 'done' && <p className="photo-ai-ok">{t('photo.aiDone')} <button className="link-muted small" onClick={() => setManual(true)}>{t('photo.toManual')}</button></p>}
          {photo.own && !manual && auto.status === 'fail' && <p className="photo-ai-fail">{t(`photo.aiFail.${auto.code}`, {}) !== `photo.aiFail.${auto.code}` ? t(`photo.aiFail.${auto.code}`) : t('photo.aiFail.MODEL_FAILED')} {t('photo.dragHint')}</p>}
          {photo.own && manual && (
            <div className="photo-manual">
              <p className="small">{t('photo.dragHint')} <button className="link-muted small" onClick={() => setManual(false)}>{t('photo.toAuto')}</button></p>
              <div className="photo-sliders">
                <label><span>{t('photo.size')}</span><input type="range" min="10" max="100" value={pos.w} onChange={(e) => setPos({ ...pos, w: Number(e.target.value) })} /></label>
                <label><span>{t('photo.rotate')}</span><input type="range" min="-30" max="30" value={pos.r} onChange={(e) => setPos({ ...pos, r: Number(e.target.value) })} /></label>
              </div>
            </div>
          )}
          {!photo.own && <p className="photo-hint">{t('photo.mannequinHint')}</p>}
        </div>
        <div className="photo-panel">
          <section className="pp-step">
            <h3><span>1</span>{t('photo.step1')}</h3>
            <div className="photo-upload">
              <label className="btn btn-light btn-block"><IconCamera size={18} /> {t('photo.take')}
                <input type="file" accept="image/*" capture="user" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
              </label>
              <label className="btn btn-glass btn-block"><IconImage size={18} /> {t('photo.upload')}
                <input type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
              </label>
            </div>
            <p className="pp-note">{t('photo.tips')}</p>
            {photo.own && <button className="link-muted small" onClick={() => { setPhoto({ src: mannequin(), ratio: 1.5, own: false }); setResult(null); }}>{t('photo.mannequin')}</button>}
          </section>
          <section className="pp-step">
            <h3><span>2</span>{t('photo.step2')}</h3>
            <TryOnCatalog current={product} onPick={choose} />
            <TryOnProduct product={product} color={color} setColor={(c) => { setColor(c); setVariant(null); }} variant={variant} setVariant={setVariant} onBuy={buy} onAdd={add} />
          </section>
          <section className="pp-step">
            <h3><span>3</span>{t('photo.step3')}</h3>
            <button className="btn btn-ai btn-block btn-xl" onClick={genAi} disabled={busy === 'ai' || gen.busy || !supported}>
              <IconSpark size={18} /> {busy === 'ai' || gen.busy ? t('photo.aiGenerating') : t('photo.aiReal')}
            </button>
            {!photo.own && <p className="pp-note">{t('photo.needPhoto')}</p>}
            {!supported && <p className="pp-note">{t('vton.onlyTops')} <button type="button" className="link-muted small" onClick={() => setGemOpen(true)}>{t('gemini.allTypes')}</button></p>}
            {!serverAi && supported && (
              <>
                {feed && (
                  <div className="ai-feed">
                    {feed.url ? <img src={feed.url} alt="" className="ai-feed-img" data-kind={feed.kind} /> : <span className="ai-feed-img ai-feed-wait" aria-hidden="true" />}
                    <p><strong>{t('feed.title')}</strong> {feed.working ? t('feed.working') : t(`feed.${feed.kind}`)}</p>
                  </div>
                )}
                <AiStatus type={product.type} />
                <p className="pp-note">{gOn ? geminiNote(t) : t('vton.note')}</p>
                <div className="pp-links">
                  <button type="button" className={`small pp-gemini ${gOn ? 'link-muted on' : ''}`} onClick={() => setGemOpen(true)}>{gOn ? t('gemini.on') : t('gemini.connect')}</button>
                  <button type="button" className="link-muted small" onClick={() => setTokenOpen(true)}>{hfToken.get() ? t('hf.on') : t('hf.more')}</button>
                </div>
              </>
            )}
            {serverAi && <p className="pp-note">{t('photo.serverAi', { p: (meta && meta.features && meta.features.aiProvider) || 'FASHN AI' })}</p>}
            <button className="btn btn-glass btn-block btn-sm" onClick={savePreview} disabled={!!busy || !photo.own}><IconDownload size={16} /> {t('photo.savePreview')}</button>
          </section>
        </div>
      </div>
      {/* телефон: главное действие всегда под пальцем — не нужно прокручивать мимо фото и каталога */}
      {!result && !gen.busy && busy !== 'ai' && (
        <div className="photo-cta" data-cta={photo.own ? 'ai' : 'photo'}>
          {photo.own ? (
            <button type="button" className="btn btn-ai btn-block btn-xl" onClick={genAi} disabled={!supported}><IconSpark size={18} /> {t('photo.aiReal')}</button>
          ) : (
            <label className="btn btn-light btn-block btn-xl"><IconImage size={18} /> {t('photo.upload')}
              <input type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
            </label>
          )}
          <small>{!photo.own ? t('photo.needPhoto') : supported ? t('photo.ctaNote') : t('vton.onlyTops')}</small>
        </div>
      )}
      {(gen.busy || busy === 'ai') && <AiProgress image={photo.src} stage={gen.busy ? gen.stage : { stage: 'generating', model: 'FASHN AI', expected: 20 }} onCancel={gen.busy ? gen.cancel : null} />}
      <AiError gen={gen} onRetry={finishAi} />
      <AiResult result={result} product={product} onClose={() => setResult(null)} onBuy={buy} />
      <HfTokenModal open={tokenOpen} onClose={() => setTokenOpen(false)} />
      <GeminiKeyModal open={gemOpen} onClose={() => setGemOpen(false)} />
    </div>
  );
}
