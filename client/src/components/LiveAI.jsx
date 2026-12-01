import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Modal } from './Ui.jsx';
import { IconSpark, IconImage } from './Icons.jsx';
import { liveAvailable, liveKey, startLive, dressLive, LIVE_PRICE_PER_SEC } from '../lib/live.js';
import { get } from '../lib/api.js';
import { loadImage, GROUP } from '../lib/tryon-engine.js';
import { freeTryOn, vtonSupports } from '../lib/vton.js';
import AiProgress, { useVtonError } from './AiProgress.jsx';

/**
 * Живая AI-примерка (Decart Lucy V-TON), как в Anywear: камера → нейросеть → видео,
 * где вещь уже надета. Пока она включена, обычная AR-примерка на паузе (камера одна).
 */
export function useLiveAI({ engineRef, facing = 'user' }) {
  const { meta, t, toast, errText } = useApp();
  const [live, setLive] = useState(null); // { state, seconds, dressing, stream, facing }
  const [settings, setSettings] = useState(false);
  const rtRef = useRef(null), camRef = useRef(null), videoRef = useRef(null);
  const session = useRef(0), clock = useRef(0), dressTimer = useRef(0);
  const facingRef = useRef(facing), lastGarment = useRef(null);

  const stop = useCallback((restart = true) => {
    session.current++; // запоздавшее подключение сразу закроется — секунды не списываются впустую
    clearTimeout(dressTimer.current); clearInterval(clock.current); clock.current = 0;
    try { rtRef.current && rtRef.current.disconnect(); } catch { /* уже закрыто */ }
    rtRef.current = null;
    if (camRef.current) { camRef.current.getTracks().forEach((tr) => tr.stop()); camRef.current = null; }
    setLive(null);
    if (restart && engineRef.current) engineRef.current.start(facingRef.current).catch(() => {});
  }, [engineRef]);

  const dress = useCallback(async (garment) => {
    lastGarment.current = garment;
    const rt = rtRef.current;
    if (!rt || !garment) return;
    const id = session.current;
    clearTimeout(dressTimer.current);
    setLive((l) => l && { ...l, dressing: true });
    try { await dressLive(rt, garment); } catch (e) { if (session.current === id) toast(errText(e), 'error'); }
    // модели нужно ~1,5 секунды, чтобы «переодеть» видео
    dressTimer.current = setTimeout(() => setLive((l) => l && { ...l, dressing: false }), 1600);
  }, [toast, errText]);

  const start = useCallback(async (garment, forceFacing) => {
    if (!liveAvailable(meta)) { setSettings(true); return; }
    const id = ++session.current;
    lastGarment.current = garment;
    facingRef.current = forceFacing || (engineRef.current && engineRef.current.facing) || facing;
    setLive({ state: 'connecting', seconds: 0, dressing: true, stream: null, facing: facingRef.current });
    if (engineRef.current) engineRef.current.stop();
    const mine = () => session.current === id;
    try {
      const { rt, stream } = await startLive({
        meta, facing: facingRef.current,
        onStream: (s) => {
          if (!mine()) return;
          setLive((l) => l && { ...l, stream: s });
          if (!clock.current) {
            const t0 = Date.now();
            clock.current = setInterval(() => setLive((l) => l && { ...l, seconds: Math.max(l.seconds || 0, (Date.now() - t0) / 1000) }), 1000);
          }
        },
        onState: (s) => {
          if (!mine()) return;
          if (s === 'disconnected' && rtRef.current) { toast(t('live.ended'), 'error'); stop(); return; }
          setLive((l) => l && { ...l, state: s });
        },
        onTick: (sec) => mine() && setLive((l) => l && { ...l, seconds: Math.max(l.seconds || 0, sec) }),
        onError: (e) => {
          if (!mine()) return;
          toast(errText(e), 'error');
          if (e.code === 'LIVE_KEY' || e.code === 'LIVE_CREDITS') stop();
        },
      });
      if (!mine()) { try { rt.disconnect(); } catch { /* */ } stream.getTracks().forEach((tr) => tr.stop()); return; }
      rtRef.current = rt; camRef.current = stream;
      await dress(lastGarment.current);
    } catch (e) {
      if (!mine()) return;
      toast(errText(e), 'error');
      if (e.code === 'LIVE_KEY') setSettings(true);
      stop();
    }
  }, [meta, facing, engineRef, dress, stop, toast, errText, t]);

  /** Переключить камеру (фронтальная ↔ основная), не выходя из живого режима */
  const flip = useCallback((garment) => {
    const next = facingRef.current === 'environment' ? 'user' : 'environment';
    if (engineRef.current) engineRef.current.facing = next;
    stop(false);
    start(garment, next);
  }, [engineRef, stop, start]);

  /** Кадр из живого видео — для «Сохранить» */
  const frame = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    const x = c.getContext('2d');
    if (facingRef.current !== 'environment') { x.translate(c.width, 0); x.scale(-1, 1); }
    x.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  }, []);

  useEffect(() => () => stop(false), [stop]);
  return { live, start, stop, dress, flip, frame, videoRef, settings, setSettings };
}

/**
 * Бесплатный «AI-образ» (без ключа Decart): нейросеть один раз рисует вещь прямо на вас
 * (AI-фото, 30–90 с), затем движок натягивает эту вещь на вашу позу в каждом кадре камеры.
 * Похоже на подход Decart: внешний вид — от нейросети, движение — от камеры.
 */
export function useAiLook({ engineRef }) {
  const { t, toast, errText } = useApp();
  const vErr = useVtonError();
  const [look, setLook] = useState(null); // { busy, stage, shot } | { on, image, before, model }
  const token = useRef(0);
  const abortRef = useRef(null);

  const apply = useCallback(async (image, facing, extra = {}) => {
    const eng = engineRef.current;
    if (!eng || !image) return false;
    const id = ++token.current;
    setLook({ busy: true, stage: { stage: 'fit' }, shot: extra.before || image });
    try {
      await eng.setAiLook(image, { flipped: facing === 'user' });
      if (token.current !== id) return false;
      setLook({ on: true, image, before: extra.before || null, model: extra.model || null });
      return true;
    } catch (e) {
      if (token.current === id) { setLook(null); toast(errText({ code: e.code || 'LOOK_FAILED' }), 'error'); }
      return false;
    }
  }, [engineRef, toast, errText]);

  const start = useCallback(async (garment, { onPhoto } = {}) => {
    const eng = engineRef.current;
    if (!eng || !garment) return;
    const type = garment.custom ? garment.custom.type : garment.product.type;
    const grp = GROUP[type] || 'top';
    if (grp !== 'top' && grp !== 'dress') {
      // брюки и юбки нейросеть переодевает только на фото — показываем AI-фото
      if (onPhoto) { toast(t('look.onlyTop'), 'ok'); onPhoto(); } else toast(t('look.onlyTop'), 'error');
      return;
    }
    if (!garment.custom && !vtonSupports(garment.product)) { toast(t('vton.onlyTops'), 'error'); return; }
    const id = ++token.current;
    const facing = eng.facing;
    let shot;
    try { shot = eng.rawFrame(); } catch { return; }
    eng.clearAiLook();
    if (abortRef.current) abortRef.current.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLook({ busy: true, stage: { stage: 'check' }, shot });
    try {
      const r = await freeTryOn({
        personSrc: shot, product: garment.product, color: garment.color, custom: garment.custom, hint: eng.poseHint(), signal: ac.signal,
        onStatus: (st) => { if (token.current === id) setLook((l) => (l && l.busy ? { ...l, stage: st } : l)); },
      });
      if (token.current !== id) return;
      setLook({ busy: true, stage: { stage: 'fit' }, shot: r.before || shot });
      await eng.setAiLook(r.image, { flipped: facing === 'user' });
      if (token.current !== id) return;
      setLook({ on: true, image: r.image, before: r.before, model: r.model });
    } catch (e) {
      if (token.current === id) {
        setLook(null);
        if (e.code === 'VTON_CANCELLED') toast(t('vton.cancelled'));
        else toast(/^VTON_/.test(e.code || '') ? vErr(e) : errText({ code: e.code || 'LOOK_FAILED' }), 'error');
      }
    }
  }, [engineRef, toast, errText, t, vErr]);

  const stop = useCallback(() => {
    token.current++;
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    if (engineRef.current) engineRef.current.clearAiLook();
    setLook(null);
  }, [engineRef]);

  useEffect(() => () => { token.current++; if (abortRef.current) abortRef.current.abort(); }, []);
  return { look, start, apply, stop };
}

/** Экран ожидания и строка «AI-образ включён» */
export function AiLookLayer({ look, ai, garment, onRedo = null }) {
  const { t } = useApp();
  const l = look.look;
  if (!l) return null;
  if (l.busy) return <AiProgress image={l.shot} stage={l.stage} note={t('look.wait')} onCancel={look.stop} />;
  return (
    <>
      <div className="live-bar look-bar" role="status">
        <IconSpark size={14} />
        <span>{t('look.on')}{l.model ? ` · ${l.model}` : ''}</span>
        <button onClick={() => (onRedo ? onRedo() : look.start(garment()))}>{t('look.redo')}</button>
        <button className="look-x" onClick={look.stop} aria-label={t('look.off')} title={t('look.off')}>✕</button>
      </div>
      <button className="look-tip" onClick={() => ai.setSettings(true)}>{t('look.tip')}</button>
    </>
  );
}

/** Видео с надетой вещью поверх камеры + статус, время и примерная стоимость */
export function LiveLayer({ ai }) {
  const { t } = useApp();
  const { live, videoRef } = ai;
  useEffect(() => {
    const v = videoRef.current;
    if (v && live && live.stream && v.srcObject !== live.stream) { v.srcObject = live.stream; v.play().catch(() => {}); }
  }, [live && live.stream]);
  if (!live) return null;
  const sec = Math.floor(live.seconds || 0);
  const ready = !!live.stream;
  const label = live.state === 'reconnecting' ? t('live.reconnecting') : ready ? t('live.on') : t('live.connecting');
  return (
    <div className="live-layer">
      <video ref={videoRef} className={`live-video ${live.facing !== 'environment' ? 'flip-x' : ''}`} autoPlay playsInline muted />
      {!ready && (
        <div className="live-wait">
          <span className="ai-spinner" aria-hidden="true" />
          <strong>{t('live.connecting')}</strong>
          <small>{t('live.waitNote')}</small>
        </div>
      )}
      {ready && live.dressing && <div className="live-dressing"><span className="ai-spinner" aria-hidden="true" /> {t('live.dressing')}</div>}
      <div className="live-bar" role="status">
        <span className="live-dot" aria-hidden="true" />
        <span>{label}{sec ? ` · ${sec} ${t('live.sec')} · ≈ $${(sec * LIVE_PRICE_PER_SEC).toFixed(2)}` : ''}</span>
        <button onClick={() => ai.stop()}>{t('live.stop')}</button>
      </div>
      <span className="live-foot">{t('live.mistakes')}</span>
    </div>
  );
}

/** Настройки живого AI: на сайте без сервера ключ хранится только в этом браузере */
export function LiveSettings({ ai, onReady, onFree }) {
  const { t, meta } = useApp();
  const [key, setKey] = useState(liveKey.get());
  const server = !!(meta && meta.features && meta.features.live);
  const close = () => ai.setSettings(false);
  return (
    <Modal open={ai.settings} onClose={close} title={t('live.title')}>
      <div className="live-settings">
        {onFree && (
          <div className="live-mode">
            <strong>{t('look.freeTitle')}</strong>
            <p>{t('look.freeAbout')}</p>
            <button className="btn btn-sm" type="button" onClick={() => { close(); onFree(); }}><IconSpark size={14} /> {t('look.freeStart')}</button>
          </div>
        )}
        <strong className="live-mode-title">{t('live.paidTitle')}</strong>
        <p>{t('live.about')}</p>
        <ol>
          <li>{t('live.step1')} <a href="https://platform.decart.ai" target="_blank" rel="noreferrer">platform.decart.ai</a></li>
          <li>{t('live.step2')}</li>
          <li>{server ? t('live.stepServer') : t('live.step3')}</li>
        </ol>
        <p className="muted small">{t('live.price')}</p>
        {!server && (
          <form onSubmit={(e) => { e.preventDefault(); liveKey.set(key); close(); if (key.trim() && onReady) onReady(); }}>
            <label className="field">
              <span className="field-label">{t('live.keyLabel')}</span>
              <input className="input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="dct_…" autoComplete="off" spellCheck="false" />
            </label>
            <p className="muted small">{t('live.keyNote')}</p>
            <div className="row-gap">
              <button className="btn" type="submit">{t('live.save')}</button>
              {liveKey.get() && <button className="btn btn-outline" type="button" onClick={() => { liveKey.set(''); setKey(''); }}>{t('live.forget')}</button>}
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

/** «AI Live»: с ключом Decart — живое видео; без ключа — выбор: бесплатный AI-образ или подключить Decart */
export function LiveButton({ ai, look, garment, className = '' }) {
  const { t, meta } = useApp();
  const on = !!ai.live;
  const click = () => {
    if (on) { ai.stop(); return; }
    if (liveAvailable(meta)) { if (look) look.stop(); ai.start(garment()); return; }
    ai.setSettings(true);
  };
  return (
    <button className={`live-btn ${on ? 'on' : ''} ${className}`} onClick={click} aria-pressed={on}>
      <IconSpark size={16} /> {on ? t('live.stop') : t('live.start')}
    </button>
  );
}

/* ---------- «Перетащите фото вещи сюда»: товары сайта, файлы и картинки с других сайтов ---------- */

/** Товар каталога можно перетащить на камеру (данные кладём в drag-событие) */
export const dragProduct = (p, colorId) => (e) => {
  try {
    e.dataTransfer.setData('application/x-noir-product', JSON.stringify({ slug: p.slug, colorId: colorId ?? null }));
    e.dataTransfer.effectAllowed = 'copy';
  } catch { /* старые браузеры */ }
};

/** Своя вещь из картинки: для AR — фото (фон уберётся), для живого AI и AI-фото — сама картинка */
export async function customGarmentFrom(src, type = 'hoodie') {
  const img = await loadImage(src);
  const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); // прозрачный PNG → на белом
  x.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.92); // бросит ошибку, если чужой сайт не разрешает читать картинку
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  return { url, blob, type };
}

const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

/** Обработчики перетаскивания для области камеры */
export function useGarmentDrop({ onProduct, onCustom }) {
  const { t, toast } = useApp();
  const [over, setOver] = useState(false);
  // промах мимо окна не должен открывать картинку вместо сайта
  useEffect(() => {
    const guard = (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', guard); window.addEventListener('drop', guard);
    return () => { window.removeEventListener('dragover', guard); window.removeEventListener('drop', guard); };
  }, []);
  const onDragOver = (e) => { e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch { /* */ } if (!over) setOver(true); };
  const onDragLeave = (e) => { if (!e.relatedTarget || !e.currentTarget.contains(e.relatedTarget)) setOver(false); };
  const onDrop = async (e) => {
    e.preventDefault(); e.stopPropagation(); setOver(false);
    const dt = e.dataTransfer;
    try {
      const own = dt.getData('application/x-noir-product');
      if (own) {
        const { slug, colorId } = JSON.parse(own);
        const d = await get(`/api/products/${encodeURIComponent(slug)}`);
        onProduct(d.product, d.product.colors.find((c) => c.id === colorId) || d.product.colors[0]);
        return;
      }
      const file = [...(dt.files || [])].find((f) => /^image\//.test(f.type));
      if (file) { onCustom(await customGarmentFrom(await readFile(file))); return; }
      const uri = (dt.getData('text/uri-list') || dt.getData('text/plain') || '').split('\n').map((l) => l.trim()).find((l) => /^https?:\/\//.test(l));
      if (uri) { onCustom(await customGarmentFrom(uri)); return; }
      toast(t('drop.unknown'), 'error');
    } catch {
      toast(t('drop.blocked'), 'error');
    }
  };
  const pick = async (file) => {
    try { onCustom(await customGarmentFrom(await readFile(file))); } catch { toast(t('drop.unknown'), 'error'); }
  };
  return { over, pick, bind: { onDragOver, onDragLeave, onDrop } };
}

const touchOnly = () => { try { return window.matchMedia('(hover: none)').matches; } catch { return false; } };

/** Плашка внизу камеры, как в Anywear: перетащить картинку или выбрать файл */
export function DropPill({ drop }) {
  const { t } = useApp();
  return (
    <label className={`drop-pill ${drop.over ? 'over' : ''}`}>
      <IconImage size={16} /> <span>{drop.over ? t('drop.release') : touchOnly() ? t('drop.pick') : t('drop.hint')}</span>
      <input type="file" accept="image/*" className="drop-input" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) drop.pick(f); }} />
    </label>
  );
}
