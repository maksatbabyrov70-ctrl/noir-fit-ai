import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/store.jsx';
import { post } from '../lib/api.js';
import { media } from '../lib/format.js';
import { TryOnEngine, GROUP } from '../lib/tryon-engine.js';
import { QrModal } from './QrModal.jsx';
import { IconClose, IconMinus, IconHeart, IconHeartFill, IconDownload, IconQr, IconCamera, IconSwitch, IconSpark, IconImage } from './Icons.jsx';
import { navigate } from '../lib/router.jsx';
import { aiSupports } from '../lib/vton.js';
import { garmentForAi } from '../lib/tryon-engine.js';
import AiProgress, { Compare, useAiGenerate, useVtonError, AiError } from './AiProgress.jsx';
import { TryOnCatalog } from './TryOnCatalog.jsx';
import { useLiveAI, LiveLayer, LiveSettings, LiveButton, useGarmentDrop, DropPill, useAiLook, AiLookLayer } from './LiveAI.jsx';
import { useShutter, ShutterLayer } from './Shutter.jsx';

/**
 * Плавающее окно виртуальной примерки поверх страницы товара (в стиле Try-On окна интернет-магазинов).
 * Камера → силуэт «Отойдите назад» → фигура распознана → «проявление» в одежде.
 * Окно перетаскивается, сворачивается и разворачивается; одежда меняется вместе с выбранным цветом.
 */
export default function TryOnWidget({ product: pageProduct, color: pageColor, onClose }) {
  const { t, tr, toast, errText, favIds, toggleFav, meta } = useApp();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const veilRef = useRef(null);
  const engine = useRef(null);
  const sessionRef = useRef(null);
  const [cam, setCam] = useState({ starting: true });
  const [stat, setStat] = useState({});
  const [revealed, setRevealed] = useState(false);
  const [veilDone, setVeilDone] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [mode, setMode] = useState('normal'); // normal | big | min
  const [pos, setPos] = useState(() => ({ x: Math.max(16, Math.round(window.innerWidth * 0.07)), y: 96 }));
  const [shot, setShot] = useState(null);
  const [aiBusy, setAiBusy] = useState(false); // FASHN AI на сервере
  const gen = useAiGenerate(); // нейросети Hugging Face (с отменой и прогрессом)
  const vErr = useVtonError();
  const [shelf, setShelf] = useState(false); // каталог внутри окна
  const [qr, setQr] = useState(false);
  // как в Anywear: на окно можно перетащить другой товар или любую картинку вещи
  const [picked, setPicked] = useState(null); // { product, color }
  const [custom, setCustom] = useState(null);
  useEffect(() => { setPicked(null); setCustom(null); }, [pageProduct.id, pageColor.id]);
  const product = (picked && picked.product) || pageProduct;
  const color = (picked && picked.color) || pageColor;
  const liveAI = useLiveAI({ engineRef: engine, facing: 'user' });
  const aiLook = useAiLook({ engineRef: engine });
  const shutter = useShutter(engine); // поза и отсчёт 3-2-1 перед снимком для нейросети
  useEffect(() => { aiLook.stop(); }, [product.id, color.id, custom]); // AI-образ — только для своей вещи
  const garmentNow = () => (custom ? { custom } : { product, color });
  const dropZone = useGarmentDrop({ onProduct: (p, c) => { setCustom(null); setPicked({ product: p, color: c }); }, onCustom: (g) => setCustom(g) });
  const drag = useRef(null);
  const fav = favIds.has(product.id);

  // камера и движок
  useEffect(() => {
    const eng = new TryOnEngine(videoRef.current, canvasRef.current, (s) => {
      if (s.camera && engine.current === eng) setCam((c) => (c.error ? c : { ok: true })); // картинка уже идёт — нейросеть позы догрузится
      setStat((x) => ({ ...x, ...s }));
    });
    engine.current = eng;
    eng.start('user').then(() => setCam({ ok: true })).catch((e) => setCam({ error: e.code || 'CAMERA_FAILED' }));
    post('/api/tryon/sessions', { productId: product.id, colorId: color.id }).then((s) => { sessionRef.current = s; }).catch(() => {});
    const timer = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => { eng.stop(); clearInterval(timer); };
  }, [pageProduct.id]);

  // одежда = выбранный на странице цвет (реальное фото без фона, если загружено)
  useEffect(() => {
    if (!engine.current) return;
    if (custom) { engine.current.setGarment(custom.url, custom.type, '#777777', { productPhoto: true }).catch(() => {}); return; }
    const cut = (color.images || []).find((i) => i.kind === 'cutout');
    const official = !cut && (color.images || []).find((i) => i.kind === 'upload');
    engine.current.setGarment(cut ? cut.url : official ? official.url : media(`/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`), product.type, color.hex, { productPhoto: !!(cut || official), product }).catch(() => {});
  }, [product.id, color.id, custom]);
  useEffect(() => { if (liveAI.live) liveAI.dress(garmentNow()); }, [product.id, color.id, custom]);

  // «проявление»: когда фигура держится в кадре
  useEffect(() => {
    if (revealed || !stat.tracking || stat.hint === 'NO_BODY') return undefined;
    const tm = setTimeout(() => {
      setRevealed(true);
      const el = veilRef.current;
      if (!el) return;
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1100);
        const r = Math.round(k * k * 130);
        el.style.webkitMaskImage = el.style.maskImage = `radial-gradient(circle at 50% 32%, transparent ${r}%, #000 ${r + 8}%)`;
        if (k < 1) requestAnimationFrame(step); else setVeilDone(true);
      };
      requestAnimationFrame(step);
    }, 600);
    return () => clearTimeout(tm);
  }, [stat.tracking, stat.hint, revealed]);

  const onDown = (e) => {
    if (mode === 'big' || e.target.closest('button')) return;
    drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setPos({ x: Math.max(4, Math.min(window.innerWidth - 120, d.x + e.clientX - d.sx)), y: Math.max(4, Math.min(window.innerHeight - 60, d.y + e.clientY - d.sy)) });
  };
  const save = async () => {
    if (!engine.current || !cam.ok) return;
    const image = liveAI.live ? liveAI.frame() : engine.current.snapshot();
    if (!image) return;
    try {
      const s = sessionRef.current || (sessionRef.current = await post('/api/tryon/sessions', { productId: product.id, colorId: color.id }));
      const r = await post(`/api/m/${s.token}/results`, { image, productId: product.id, colorId: color.id });
      setShot(liveAI.live ? { ...r, kind: 'ai' } : r);
      toast(r.savedToAccount ? t('m.savedAccount') : t('m.savedSession'), 'ok');
    } catch (e) { toast(errText(e), 'error'); }
  };

  // AI-фото: снимок с камеры → генеративная нейросеть переодевает (FASHN на сервере или бесплатные модели)
  const genAi = async () => {
    if (!engine.current || !cam.ok || aiBusy || gen.busy || shutter.busy) return;
    const serverAi = !!meta?.features?.ai;
    if (!serverAi && !custom && !aiSupports(product)) { toast(t('vton.onlyTops'), 'error'); return; }
    if (!(await shutter.arm()) || !engine.current) return;
    const facing = engine.current.facing;
    const personImage = engine.current.rawFrame();
    if (serverAi) {
      setAiBusy(true);
      try {
        const s = sessionRef.current || (sessionRef.current = await post('/api/tryon/sessions', { productId: product.id, colorId: color.id }));
        const r = await post(`/api/m/${s.token}/ai`, { personImage, garmentImage: await garmentForAi(product, color), productId: product.id, colorId: color.id });
        setShot({ ...r, before: personImage, kind: 'ai', facing, model: r.model || 'FASHN AI' });
      } catch (e) { toast(vErr(e), 'error'); } finally { setAiBusy(false); }
      return;
    }
    const r = await gen.run({ personSrc: personImage, product, color, custom, hint: engine.current.poseHint(), facing });
    if (r) await finishAi(r, facing);
  };
  const finishAi = async (r, facing) => {
    let saved = {};
    if (!r.remote) {
      try {
        const s = sessionRef.current || (sessionRef.current = await post('/api/tryon/sessions', { productId: product.id, colorId: color.id }));
        saved = await post(`/api/m/${s.token}/results`, { image: r.image, productId: product.id, colorId: color.id });
      } catch { /* показываем и без сохранения */ }
    }
    setShot({ ...saved, ...r, kind: 'ai', facing });
  };

  // бесплатный AI-образ: тот же снимок для нейросети — тоже с позой и отсчётом
  const freeLook = async () => {
    const g = garmentNow();
    const grp = GROUP[g.custom ? g.custom.type : g.product.type] || 'top';
    if (grp !== 'top' && grp !== 'dress') { aiLook.start(g, { onPhoto: genAi }); return; }
    if (await shutter.arm()) aiLook.start(g, { onPhoto: genAi });
  };

  // режим «по фото» (AI-генерация по своему фото) — на весь экран
  const toPhoto = async () => {
    try {
      const s = sessionRef.current || (sessionRef.current = await post('/api/tryon/sessions', { productId: product.id, colorId: color.id }));
      onClose();
      navigate(`/m/${s.token}/tryon?mode=photo&color=${color.id}`);
    } catch (e) { toast(errText(e), 'error'); }
  };
  const mm = String(Math.floor(seconds / 60)), ss = String(seconds % 60).padStart(2, '0');
  const style = mode === 'big' ? {} : { left: pos.x, top: pos.y };
  const hint = cam.ok && !stat.model ? (stat.modelError ? t(`cam.${stat.modelError}`) : t('m.loadingModel')) : stat.hint && stat.hint !== 'NO_BODY' ? t(`hint.${stat.hint}`) : null;

  return createPortal(
    <div className={`tow tow-${mode}`} style={style} role="dialog" aria-label={t('tow.title')}>
      <div className="tow-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }}>
        <span className="tow-grip" aria-hidden="true" />
        <span className="tow-title">Try-On <i>•</i> NOIR FIT AI</span>
        <div className="tow-head-btns">
          <button onClick={() => setMode(mode === 'min' ? 'normal' : 'min')} aria-label={t('tow.minimize')}><IconMinus size={16} /></button>
          <button onClick={onClose} aria-label={t('common.close')}><IconClose size={16} /></button>
        </div>
      </div>
      {mode !== 'min' && (
        <div className={`tow-body ${dropZone.over ? 'drop-over' : ''}`} {...dropZone.bind}>
          <video ref={videoRef} className="cam-video" playsInline muted />
          <canvas ref={canvasRef} className="tow-canvas" />
          <LiveLayer ai={liveAI} />
          {!veilDone && !cam.error && (
            <div className="tow-veil" ref={veilRef}>
              <svg viewBox="0 0 200 220" className="tow-sil" aria-hidden="true">
                <path d="M100 20c20 0 34 16 34 36s-14 38-34 38-34-18-34-38 14-36 34-36Zm-38 86c10-6 22-8 38-8s28 2 38 8c22 12 34 34 38 62l4 52H20l4-52c4-28 16-50 38-62Z" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="1.6" />
              </svg>
              <span className="tow-step">{cam.ok ? (stat.tracking ? t('tow.hold') : t('tow.stepBack')) : t('m.cameraStarting')}</span>
            </div>
          )}
          {cam.error && (
            <div className="tow-error">
              <IconCamera size={30} />
              <strong>{t(`cam.${cam.error}`)}</strong>
              <span>{t(`cam.${cam.error}.help`)}</span>
              <button className="btn btn-sm btn-light" onClick={() => setQr(true)}><IconQr size={14} /> {t('tow.phone')}</button>
            </div>
          )}
          {cam.ok && <span className="tow-time">{mm}:{ss}</span>}
          {cam.ok && !liveAI.live && !aiLook.look && <LiveButton className="tow-live" ai={liveAI} look={aiLook} garment={garmentNow} />}
          {!liveAI.live && <AiLookLayer look={aiLook} ai={liveAI} garment={garmentNow} onRedo={freeLook} />}
          <ShutterLayer shutter={shutter} />
          {cam.ok && <DropPill drop={dropZone} />}
          {revealed && hint && !liveAI.live && !aiLook.look && <span className="tow-hint">{hint}</span>}
          <div className="tow-side">
            <button onClick={() => setMode(mode === 'big' ? 'normal' : 'big')} aria-label={t('tow.expand')} title={t('tow.expand')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d={mode === 'big' ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
            </button>
            {!liveAI.live && <button onClick={genAi} className="tow-ai" aria-label={t('tow.ai')} title={t('tow.ai')} disabled={aiBusy || gen.busy || shutter.busy || !cam.ok}><IconSpark size={18} /></button>}
            <button onClick={toPhoto} aria-label={t('photo.toPhoto')} title={t('photo.toPhoto')}><IconImage size={18} /></button>
            <button onClick={() => setShelf(!shelf)} className={shelf ? 'on' : ''} aria-label={t('tow.shelf')} title={t('tow.shelf')} aria-pressed={shelf}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M8 4h8l4 4-3 2v10H7V10L4 8l4-4Z" /></svg>
            </button>
            <button onClick={save} aria-label={t('m.save')} title={t('m.save')}><IconDownload size={18} /></button>
            <button onClick={() => toggleFav(product.id)} aria-label={t('nav.favorites')} title={t('nav.favorites')}>{fav ? <IconHeartFill size={18} /> : <IconHeart size={18} />}</button>
            <button onClick={() => (liveAI.live ? liveAI.flip(garmentNow()) : engine.current?.switchCamera().catch(() => {}))} aria-label={t('m.switchCam')} title={t('m.switchCam')}><IconSwitch size={18} /></button>
            <button onClick={() => setQr(true)} aria-label={t('tow.phone')} title={t('tow.phone')}><IconQr size={18} /></button>
          </div>
          {!cam.ok && <span className="tow-mark">NOIR FIT AI</span>}
          {shelf && (
            <div className="tow-shelf">
              <TryOnCatalog current={custom ? null : product} onPick={(p, c) => { setCustom(null); setPicked({ product: p, color: c }); }} compact />
            </div>
          )}
          <div className="tow-foot">{custom ? <><span>NOIR FIT AI</span> {t('drop.custom')}</> : <><span>{product.brand.name}</span> {tr(product.name)} · {tr(color.name)}</>}</div>
          <AiError gen={gen} onRetry={(r) => finishAi(r, (gen.lastParams() || {}).facing)} />
          {(aiBusy || gen.busy) && <AiProgress image={gen.shot || null} stage={gen.busy ? gen.stage : { stage: 'generating', model: 'FASHN AI', expected: 20 }} onCancel={gen.busy ? gen.cancel : null} />}
          {shot && (
            <div className={`tow-shot ${shot.kind === 'ai' ? 'is-ai' : ''}`}>
              {shot.before ? <Compare before={shot.before} after={shot.image} /> : <img src={shot.image} alt="" />}
              <button onClick={() => setShot(null)} aria-label={t('common.close')}><IconClose size={14} /></button>
              {shot.facing && !shot.remote && ['top', 'dress'].includes(GROUP[custom ? custom.type : product.type]) && (
                <button className="look-animate" onClick={() => { aiLook.apply(shot.image, shot.facing, { before: shot.before, model: shot.model }); setShot(null); }}><IconSpark size={14} /> {t('look.animate')}</button>
              )}
            </div>
          )}
        </div>
      )}
      {qr && <QrModal product={product} colorId={color.id} onClose={() => setQr(false)} />}
      <LiveSettings ai={liveAI} onReady={() => { aiLook.stop(); liveAI.start(garmentNow()); }} onFree={freeLook} />
    </div>, document.body);
}
