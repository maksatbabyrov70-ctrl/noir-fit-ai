import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation, useDebounced } from '../lib/router.jsx';
import { get, post } from '../lib/api.js';
import { Spinner, Empty, Price, ColorDot, FadeImg, GridSkeleton } from '../components/Ui.jsx';
import { QrModal } from '../components/QrModal.jsx';
import { ColorSizePicker } from './Product.jsx';
import { TryOnEngine, garmentForAi, GROUP } from '../lib/tryon-engine.js';
import { media, isDemo, sized, cardCss } from '../lib/format.js';
import { startTryOnHere } from '../lib/tryon-start.js';
import { aiSupports } from '../lib/vton.js';
import AiProgress, { useAiGenerate, useVtonError, AiError } from '../components/AiProgress.jsx';
import { TryOnCatalog, TryOnProduct, ModeSwitch } from '../components/TryOnCatalog.jsx';
import { useLiveAI, LiveLayer, LiveSettings, LiveButton, useGarmentDrop, DropPill, useAiLook, AiLookLayer } from '../components/LiveAI.jsx';
import PhotoTryOn, { AiResult } from './PhotoTryOn.jsx';
import { useShutter, ShutterLayer } from '../components/Shutter.jsx';
import { AiSetupCards } from '../components/AiSetup.jsx';
import { IconSpark, IconQr, IconBody, IconCamera, IconSwitch, IconBack, IconBag, IconDownload, IconCheck, IconSearch, IconShield } from '../components/Icons.jsx';


/* ---------- Компьютер: страница примерочной ---------- */
export function TryOnLanding({ params }) {
  const { t, tr, meta, toast, errText } = useApp();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [items, setItems] = useState(null);
  const [selected, setSelected] = useState(null);
  const [colorId, setColorId] = useState(null);
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    get(`/api/products?limit=24&sort=popular${dq ? `&q=${encodeURIComponent(dq)}` : ''}`).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [dq]);
  useEffect(() => {
    if (!params.slug) return;
    get(`/api/products/${encodeURIComponent(params.slug)}`).then((d) => { setSelected(d.product); setColorId(d.product.colors[0]?.id); }).catch(() => {});
  }, [params.slug]);
  // Примерка сразу на этом устройстве: телефон или ноутбук, без QR-кода
  const start = async (p) => {
    const c = (selected?.id === p.id && colorId) || p.colors[0]?.id;
    setBusy(p.id);
    try { await startTryOnHere(p.id, c); } catch (e) { toast(errText(e), 'error'); setBusy(null); }
  };
  const showQr = (p) => { setSelected(p); setColorId((selected?.id === p.id && colorId) || p.colors[0]?.id); setQr(true); };
  const list = items && selected && !dq ? [selected, ...items.filter((x) => x.id !== selected.id)] : items;
  const pic = (p) => p.image || p.colors?.[0]?.image || p.colors?.[0]?.images?.[0]?.url;

  return (
    <div className="tryon-landing">
      <section className="tryon-hero">
        <div className="container">
          <h1>{t('tryon.title')}</h1>
          <p>{t('tryon.lead')}</p>
          <div className="steps-row">
            {[IconSearch, IconCamera, IconBody, IconBag].map((Ic, i) => (
              <div key={i} className="step"><span className="step-num light">{i + 1}</span><Ic /><span>{t(`tryon.s${i + 1}`)}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="container section tryon-pick one">
        <div className="section-head"><h2>{t('tryon.pick')}</h2></div>
        <div className="catalog-search wide"><IconSearch size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} /></div>
        {!list ? <GridSkeleton n={8} pick /> : list.length === 0 ? <p className="muted">{t('search.nothing')}</p> : (
          <div className="pick-grid">
            {list.map((p) => (
              <div key={p.id} className={`pick-card ${selected?.id === p.id ? 'active' : ''}`}>
                <button className="pick-main" onClick={() => start(p)} disabled={busy === p.id}>
                  <span className="pick-img"><FadeImg src={sized(media(pic(p)), cardCss())} alt="" loading="lazy" decoding="async" /></span>
                  <small>{p.brand.name}</small>
                  <span className="pick-name">{tr(p.name)}</span>
                </button>
                <div className="pick-actions">
                  <button className="btn btn-ai btn-sm" onClick={() => start(p)} disabled={busy === p.id}><IconCamera size={16} /> {busy === p.id ? t('tryon.starting') : t('tryon.tryNow')}</button>
                  <button className="pick-qr" onClick={() => showQr(p)} aria-label={t('tryon.showQr')} title={t('tryon.showQr')}><IconQr size={18} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="muted small pick-note">{t('tryon.qrNote')}</p>
      </section>

      <section className="container section tech">
        <h2>{t('tryon.techTitle')}</h2>
        <div className="tech-grid">
          <div className="card">
            <span className="tag">{t('tryon.kindAr')}</span>
            <h3>{t('tryon.arTitle')}</h3>
            <p>{t('tryon.arText')}</p>
            <ul className="check-list"><li><IconCheck size={14} /> MediaPipe Pose Landmarker</li><li><IconCheck size={14} /> {t('tryon.arF1')}</li><li><IconCheck size={14} /> {t('tryon.arF2')}</li></ul>
          </div>
          <AiSetupCards />
          <div className="card">
            <span className="tag tag-light"><IconShield size={12} /> QR</span>
            <h3>{t('tryon.secTitle')}</h3>
            <p>{t('tryon.secText')}</p>
          </div>
        </div>
      </section>
      {qr && selected && <QrModal product={selected} colorId={colorId} onClose={() => setQr(false)} />}
    </div>
  );
}

/* ---------- Статический QR товара (/p/:slug): создаём сессию с телефона ---------- */
export function ProductQrLanding({ params }) {
  const { t, errText } = useApp();
  const [err, setErr] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        const { product } = await get(`/api/products/${encodeURIComponent(params.slug)}`);
        const s = await post('/api/tryon/sessions', { productId: product.id });
        navigate(`/m/${s.token}`, { replace: true });
      } catch (e) { setErr(e); }
    })();
  }, [params.slug]);
  if (err) return <div className="container page"><Empty title={errText(err)} action={<Link to="/catalog" className="btn">{t('home.toCatalog')}</Link>} /></div>;
  return <div className="container page"><Spinner label={t('common.wait')} /></div>;
}

/* ---------- Телефон: сессия ---------- */
function useSession(token) {
  const [st, setSt] = useState({ loading: true });
  useEffect(() => {
    get(`/api/m/${encodeURIComponent(token)}`).then((d) => setSt({ ...d, loading: false })).catch((e) => setSt({ error: e, loading: false }));
    try { sessionStorage.setItem('noir_source', 'qr'); } catch { /* ignore */ }
  }, [token]);
  return st;
}
const sendEvent = (token, type, data) => post(`/api/m/${encodeURIComponent(token)}/event`, { type, data }).catch(() => {});

export function MobileSession({ params }) {
  const { t, tr, addToCart, toast, refreshCart, errText } = useApp();
  const st = useSession(params.token);
  const [other, setOther] = useState(null); // другая вещь, выбранная на этой странице (без перезагрузки)
  const [color, setColor] = useState(null);
  const [variant, setVariant] = useState(null);
  useEffect(() => { if (st.product) { setColor(st.product.colors.find((c) => c.id === st.session.colorId) || st.product.colors[0]); refreshCart(); } }, [st.product]);
  if (st.loading) return <div className="m-page"><Spinner /></div>;
  if (st.error) return <SessionError error={st.error} />;
  const p = other || st.product;
  if (!color) return null;
  const openOther = async (x) => {
    try {
      const d = await get(`/api/products/${encodeURIComponent(x.slug)}`);
      await sendEvent(params.token, 'product', { productId: d.product.id, colorId: d.product.colors[0].id });
      setOther(d.product); setColor(d.product.colors[0]); setVariant(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { toast(errText(e), 'error'); }
  };
  const add = async () => {
    if (!variant) { toast(t('product.selectSizeFirst'), 'error'); return false; }
    const ok = await addToCart(variant.id, 1, { silent: true });
    if (ok) { toast(t('toast.added'), 'ok'); sendEvent(params.token, 'added_to_cart', { productId: p.id, size: variant.size }); }
    return ok;
  };
  return (
    <div className="m-page">
      <div className="m-top"><span className="logo">NOIR<span>FIT</span><em>AI</em></span><span className="m-badge"><span className="status-dot on" /> {t('m.connected')}</span></div>
      <div className="m-gallery">{color.images.map((im) => <img key={im.id} src={im.url} alt="" />)}</div>
      <div className="m-body">
        <small className="pcard-brand">{p.brand.name}</small>
        <h1>{tr(p.name)}</h1>
        <Price price={p.price} oldPrice={p.oldPrice} className="price-lg" />
        <ColorSizePicker product={p} color={color} setColor={(c) => { setColor(c); setVariant(null); sendEvent(params.token, 'color', { colorId: c.id }); }} variant={variant} setVariant={(v) => { setVariant(v); sendEvent(params.token, 'size', { size: v.size }); }} />
        <Link to={`/m/${params.token}/tryon?color=${color.id}`} className="btn btn-ai btn-block"><IconCamera size={18} /> {t('m.tryCamera')}</Link>
        <Link to={`/m/${params.token}/tryon?mode=photo&color=${color.id}`} className="btn btn-outline btn-block"><IconSpark size={18} /> {t('m.tryPhoto')}</Link>
        <div className="m-actions">
          <button className="btn btn-outline" onClick={add}><IconBag size={18} /> {t('product.addToCart')}</button>
          <button className="btn" onClick={async () => { if (await add()) { sendEvent(params.token, 'checkout'); navigate('/checkout'); } }}>{t('m.buyNow')}</button>
        </div>
        {!st.session.linkedAccount && <p className="muted small">{t('m.guestNote')} <Link to={`/login?next=/m/${params.token}`}>{t('auth.login')}</Link></p>}
        <p className="muted small">{tr(p.description)}</p>
        {st.more.filter((x) => x.id !== p.id).length > 0 && (
          <>
            <h3 className="m-h">{t('m.more')}</h3>
            <div className="m-scroller">
              {st.more.filter((x) => x.id !== p.id).map((x) => (
                <button key={x.id} className="m-mini" onClick={() => openOther(x)}>
                  <img src={sized(x.image, 132)} alt="" loading="lazy" decoding="async" /><small>{x.brand.name}</small><span>{tr(x.name)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SessionError({ error }) {
  const { t, errText } = useApp();
  return (
    <div className="m-page"><Empty title={errText(error)} text={t('m.errorText')} action={<Link to="/" className="btn">{t('nav.home')}</Link>} /></div>
  );
}

/* ---------- Телефон: камера (AI Live) + AI-генерация + каталог ---------- */
/**
 * Что сейчас делает нейросеть позы: версия, вычислитель, размер кадра, сколько расчётов и сколько раз человек найден.
 * Открывается нажатием на строку состояния и сама появляется, если человека долго не видно: по ней понятно,
 * нейросеть молчит или в кадре просто никого нет.
 */
function CamDiag({ engineRef }) {
  const { t } = useApp();
  const [d, setD] = useState(null);
  useEffect(() => {
    const tick = () => setD(engineRef.current && engineRef.current.diag ? engineRef.current.diag() : null);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [engineRef]);
  if (!d) return null;
  const f = d.perf, ms = (x) => Math.round(x || 0);
  return (
    <div className="cam-diag" data-diag={`${d.delegate}|${d.direct ? 'video' : 'copy'}|${d.calls}|${d.hits}|${d.errs}`} data-level={d.level} data-dim={d.dim ? 1 : 0} data-perf={f ? `${ms(f.frame)}|${ms(f.pose)}|${ms(f.mask)}|${ms(f.seg)}|${ms(f.draw)}|${d.cam}|${d.fps}` : ''}>
      {t('m.diag', { mp: d.mp || '—', dev: d.delegate || '—', inp: d.input, calls: d.calls, hits: d.hits, errs: d.errs })}
      {d.direct ? ` · ${t('m.diag.direct')}` : ''}{d.clock === 'stuck' ? ` · ${t('m.diag.clock')}` : ''}{d.err ? ` · ${d.err}` : ''}{d.crashes ? ` · ${t('m.diag.crash', { n: d.crashes })}: ${d.crash}` : ''}
      {f ? <span className="cam-diag-perf">{t('m.diag.perf', { cam: d.cam, fps: d.fps, lv: d.level, f: ms(f.frame), p: ms(f.pose), ph: ms(f.poseHz), m: ms(f.mask), mh: ms(f.maskHz), s: ms(f.seg), sh: ms(f.segHz), d: ms(f.draw), b: d.busy })}{d.dim ? ` · ${t('m.diag.dim')}` : ''}</span> : null}
    </div>
  );
}

export function MobileTryOn({ params }) {
  const { t, tr, addToCart, toast } = useApp();
  const { query } = useLocation();
  const st = useSession(params.token);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const engine = useRef(null);
  const [cam, setCam] = useState({ starting: true });
  const [stat, setStat] = useState({});
  const [product, setProduct] = useState(null);
  const [color, setColor] = useState(null);
  const [variant, setVariant] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  const [opts, setOpts] = useState({ skeleton: false, silhouette: false, fit: true });
  const [photoMode, setPhotoMode] = useState(query.mode === 'photo');
  const [custom, setCustom] = useState(null); // вещь с перетащенной картинки
  const [diag, setDiag] = useState(false); // строка диагностики нейросети позы: по нажатию на строку состояния
  const liveAI = useLiveAI({ engineRef: engine, facing: 'user' });
  const aiLook = useAiLook({ engineRef: engine });
  const gen = useAiGenerate();
  const vErr = useVtonError();
  const shutter = useShutter(engine); // поза и отсчёт 3-2-1 перед снимком для нейросети
  const garmentNow = () => (custom ? { custom } : product && color ? { product, color } : null);
  const drop = useGarmentDrop({
    onProduct: (p, c) => { setCustom(null); setProduct(p); setColor(c); setVariant(null); },
    onCustom: (g) => setCustom(g),
  });

  // товар из сессии
  useEffect(() => {
    if (!st.product) return;
    setProduct(st.product);
    setColor(st.product.colors.find((c) => String(c.id) === String(query.color)) || st.product.colors.find((c) => c.id === st.session.colorId) || st.product.colors[0]);
  }, [st.product]);

  // запуск камеры
  useEffect(() => {
    if (st.loading || st.error || photoMode) return undefined;
    const eng = new TryOnEngine(videoRef.current, canvasRef.current, (s) => {
      // камера уже показывает картинку — экран «оживает» сразу, а нейросеть позы догружается следом
      if (s.camera && engine.current === eng) setCam((c) => (c.error ? c : { ok: true }));
      setStat((x) => ({ ...x, ...s }));
    });
    engine.current = eng;
    eng.showSkeleton = opts.skeleton; eng.showSilhouette = opts.silhouette; eng.fit = opts.fit;
    (async () => {
      try {
        await eng.start('user');
        setCam({ ok: true });
        sendEvent(params.token, 'camera_on');
      } catch (e) {
        setCam({ error: e.code || 'CAMERA_FAILED' });
        sendEvent(params.token, 'camera_error', { code: e.code });
      }
    })();
    return () => eng.stop();
  }, [st.loading, photoMode]);

  // одежда для наложения
  useEffect(() => {
    if (!engine.current) return;
    if (custom) { engine.current.setGarment(custom.url, custom.type, '#777777', { productPhoto: true }).catch(() => {}); return; }
    if (!product || !color) return;
    const cut = (color.images || []).find((i) => i.kind === 'cutout');
    const official = !cut && (color.images || []).find((i) => i.kind === 'upload');
    engine.current.setGarment(cut ? cut.url : official ? official.url : media(`/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`), product.type, color.hex, { productPhoto: !!(cut || official), product }).catch(() => {});
  }, [product, color, cam.ok, custom, photoMode]);
  // AI-образ нарисован для конкретной вещи — при смене вещи снимаем его
  useEffect(() => { aiLook.stop(); }, [product?.id, color?.id, custom]);
  // живой AI: при смене вещи надеваем новую
  useEffect(() => { if (liveAI.live) liveAI.dress(garmentNow()); }, [product, color, custom]);
  useEffect(() => { if (engine.current) { engine.current.showSkeleton = opts.skeleton; engine.current.showSilhouette = opts.silhouette; engine.current.fit = opts.fit; } }, [opts]);

  if (st.loading) return <div className="m-page"><Spinner /></div>;
  if (st.error) return <SessionError error={st.error} />;
  if (photoMode) {
    if (!product) return <div className="m-page"><Spinner /></div>;
    return <PhotoTryOn token={params.token} product={product} onExit={() => navigate(`/m/${params.token}`)} onLive={() => { setCam({ starting: true }); setPhotoMode(false); }} />;
  }

  const choose = (p, c) => {
    setCustom(null); setProduct(p); setColor(c); setVariant(null);
    sendEvent(params.token, 'product', { productId: p.id, colorId: c.id });
  };
  const save = async () => {
    if (!engine.current) return;
    const image = liveAI.live ? liveAI.frame() : engine.current.snapshot();
    if (!image) return;
    setBusy('save');
    try {
      const r = await post(`/api/m/${params.token}/results`, { image, productId: product.id, colorId: color.id });
      setResult({ ...r, image, kind: liveAI.live ? 'ai' : 'ar', model: liveAI.live ? 'Decart' : null });
      toast(r.savedToAccount ? t('m.savedAccount') : t('m.savedSession'), 'ok');
    } catch (e) { toast(vErr(e), 'error'); } finally { setBusy(null); }
  };
  // AI-фото: кадр с камеры → нейросеть заново рисует вас в этой вещи
  const ai = async () => {
    if (!engine.current || gen.busy || shutter.busy) return;
    if (!st.ai && !custom && !aiSupports(product)) { toast(t('vton.onlyTops'), 'error'); return; }
    if (!(await shutter.arm()) || !engine.current) return;
    const facing = engine.current.facing;
    if (st.ai) {
      setBusy('ai');
      try {
        const [personImage, garmentImage] = [engine.current.rawFrame(), await garmentForAi(product, color)];
        const r = await post(`/api/m/${params.token}/ai`, { personImage, garmentImage, productId: product.id, colorId: color.id });
        setResult({ ...r, before: personImage, facing, kind: 'ai', model: r.model || 'FASHN AI' });
      } catch (e) { toast(vErr(e), 'error'); } finally { setBusy(null); }
      return;
    }
    const personSrc = engine.current.rawFrame();
    const r = await gen.run({ personSrc, product, color, custom, hint: engine.current.poseHint(), facing });
    if (r) await finishAi(r, facing);
  };
  const finishAi = async (r, facing) => {
    let saved = {};
    if (!r.remote) { try { saved = await post(`/api/m/${params.token}/results`, { image: r.image, productId: product.id, colorId: color.id }); } catch { /* показываем и без сохранения */ } }
    setResult({ ...saved, ...r, kind: 'ai', facing });
  };
  const buy = async () => {
    if (!variant) { setSheet(true); toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) {
      sendEvent(params.token, 'added_to_cart', { productId: product.id, size: variant.size });
      sendEvent(params.token, 'checkout');
      navigate('/checkout');
    }
  };
  const add = async () => {
    if (!variant) { setSheet(true); toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) { toast(t('toast.added'), 'ok'); sendEvent(params.token, 'added_to_cart', { productId: product.id, size: variant.size }); }
  };
  // бесплатный AI-образ: тот же снимок для нейросети — тоже с позой и отсчётом
  const freeLook = async () => {
    const g = garmentNow();
    if (!g) return;
    const grp = GROUP[g.custom ? g.custom.type : g.product.type] || 'top';
    if (grp !== 'top' && grp !== 'dress') { aiLook.start(g, { onPhoto: ai }); return; } // уйдёт в AI-фото, там свой отсчёт
    if (await shutter.arm()) aiLook.start(g, { onPhoto: ai });
  };
  const hint = cam.ok && !stat.model && stat.modelError ? t(`cam.${stat.modelError}`) : stat.hint ? t(`hint.${stat.hint}`) : null;
  const aiBusy = gen.busy || busy === 'ai' || shutter.busy;

  return (
    <div className={`cam-page ${drop.over ? 'drop-over' : ''}`} {...drop.bind}>
      <video ref={videoRef} className="cam-video" playsInline muted />
      <canvas ref={canvasRef} className="cam-canvas" />
      <LiveLayer ai={liveAI} />
      <div className="cam-top">
        <Link to={`/m/${params.token}`} className="cam-btn" aria-label={t('common.back')}><IconBack /></Link>
        <ModeSwitch mode="live" onChange={(m) => { if (m === 'photo') { liveAI.stop(false); aiLook.stop(); setPhotoMode(true); } }} />
        <button className="cam-btn" onClick={() => (liveAI.live ? liveAI.flip(garmentNow()) : engine.current?.switchCamera().catch((e) => setCam({ error: e.code })))} aria-label={t('m.switchCam')}><IconSwitch /></button>
      </div>
      {!liveAI.live && !aiLook.look && <div className="cam-status" role="button" tabIndex={0} aria-expanded={diag || !!stat.stuck} title={t('m.diag.show')} data-level={stat.lite || 0}
        onClick={() => setDiag((v) => !v)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDiag((v) => !v); } }}>
        <span className={`status-dot ${stat.tracking ? 'on' : ''}`} />
        {!cam.ok ? t('m.cameraStarting') : !stat.model ? (stat.modelError ? t('m.noModel') : t('m.loadingModel')) : stat.tracking ? t('m.tracking') : t('m.searching')}
        {stat.tracking && stat.fitted ? <span className="muted"> · {t('m.fitted')}</span> : null}
        {stat.fps ? <span className="muted"> · {stat.fps} FPS</span> : null}
        <span className="cam-mode">{t('tryon.kindAr')}</span>
      </div>}
      {!liveAI.live && !aiLook.look && cam.ok && (diag || stat.stuck) && <CamDiag engineRef={engine} />}

      {cam.error && (
        <div className="cam-error">
          <IconCamera size={36} />
          <h3>{t(`cam.${cam.error}`)}</h3>
          <p>{t(`cam.${cam.error}.help`)}</p>
          {isDemo() && <p className="small">{t('demo.camera')}</p>}
          <div className="row-gap center">
            <button className="btn btn-light" onClick={() => { setCam({ starting: true }); engine.current.start().then(() => setCam({ ok: true })).catch((e) => setCam({ error: e.code })); }}>{t('common.retry')}</button>
            <button className="btn btn-glass" onClick={() => setPhotoMode(true)}>{t('photo.toPhoto')}</button>
            <Link to={`/m/${params.token}`} className="btn btn-glass">{t('m.toProduct')}</Link>
          </div>
        </div>
      )}

      {!liveAI.live && !aiLook.look && (
        <div className="cam-toggles">
          <button className={opts.fit ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, fit: !o.fit }))} aria-pressed={opts.fit}>{t('m.fit')}</button>
          <button className={opts.skeleton ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, skeleton: !o.skeleton }))} aria-pressed={opts.skeleton}>{t('m.skeleton')}</button>
          <button className={opts.silhouette ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, silhouette: !o.silhouette }))} aria-pressed={opts.silhouette}>{t('m.silhouette')}</button>
        </div>
      )}

      {cam.ok && (
        <div className="cam-pills">
          {!liveAI.live && !aiLook.look && <LiveButton ai={liveAI} look={aiLook} garment={garmentNow} />}
          <DropPill drop={drop} />
        </div>
      )}
      <LiveSettings ai={liveAI} onReady={() => { aiLook.stop(); liveAI.start(garmentNow()); }} onFree={freeLook} />
      <ShutterLayer shutter={shutter} />
      <div className={`cam-sheet ${sheet ? 'open' : ''}`}>
        {hint && cam.ok && !liveAI.live && <div className="cam-hint"><IconBody size={18} /> {hint}</div>}
        <button className="sheet-handle" onClick={() => setSheet(!sheet)} aria-label={t('m.options')} aria-expanded={sheet}><span /></button>
        {product && <TryOnCatalog current={custom ? null : product} onPick={choose} compact={!sheet} />}
        {custom ? (
          <div className="cam-line"><span><small>NOIR FIT AI</small><strong>{t('drop.custom')}</strong></span></div>
        ) : product && color && (
          sheet
            ? <TryOnProduct product={product} color={color} setColor={(c) => { setColor(c); setVariant(null); sendEvent(params.token, 'color', { colorId: c.id }); }} variant={variant} setVariant={setVariant} onBuy={buy} onAdd={add} />
            : <button type="button" className="cam-line" onClick={() => setSheet(true)}>
              <span><small>{product.brand.name}</small><strong>{tr(product.name)}</strong></span>
              <Price price={product.price} oldPrice={product.oldPrice} />
              <em>{t('m.options')}</em>
            </button>
        )}
        <div className={`cam-actions ${liveAI.live ? 'is-live' : ''}`}>
          <button className="cam-action" onClick={save} disabled={!cam.ok || !!busy || aiBusy}><IconDownload /><span>{busy === 'save' ? '…' : t('m.save')}</span></button>
          {!liveAI.live && (
            <button className="cam-action ai" onClick={ai} disabled={!cam.ok || !!busy || aiBusy}>
              <IconSpark /><span>{aiBusy ? t('m.aiWorking') : t('m.aiTry')}</span>
            </button>
          )}
          <button className="cam-action buy" onClick={buy} disabled={!!busy || !!custom}><IconBag /><span>{t('m.buy')}</span></button>
        </div>
        {liveAI.live ? <p className="cam-note">{t('live.note')}</p> : aiLook.look && aiLook.look.on ? <p className="cam-note">{t('look.note')}</p> : sheet && !st.ai && <p className="cam-note">{t('vton.noteShort')}</p>}
      </div>

      {(gen.busy || busy === 'ai') && <AiProgress image={gen.shot || null} stage={gen.busy ? gen.stage : { stage: 'generating', model: 'FASHN AI', expected: 20 }} onCancel={gen.busy ? gen.cancel : null} />}
      <AiError gen={gen} onRetry={(r) => finishAi(r, (gen.lastParams() || {}).facing)} />
      {!liveAI.live && <AiLookLayer look={aiLook} ai={liveAI} garment={garmentNow} onRedo={freeLook} />}
      <AiResult result={result} product={product} onClose={() => setResult(null)} onBuy={custom ? null : buy}>
        {result && result.facing && !result.remote && ['top', 'dress'].includes(GROUP[custom ? custom.type : product.type]) && (
          <button className="btn btn-light btn-block look-animate" onClick={() => { aiLook.apply(result.image, result.facing, { before: result.before, model: result.model }); setResult(null); }}><IconSpark size={16} /> {t('look.animate')}</button>
        )}
      </AiResult>
    </div>
  );
}
