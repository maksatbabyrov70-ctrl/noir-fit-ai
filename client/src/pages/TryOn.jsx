import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation, useDebounced } from '../lib/router.jsx';
import { get, post } from '../lib/api.js';
import { Spinner, Empty, Price, ColorDot } from '../components/Ui.jsx';
import { QrModal } from '../components/QrModal.jsx';
import { ColorSizePicker } from './Product.jsx';
import { TryOnEngine, garmentForAi, GROUP } from '../lib/tryon-engine.js';
import { media, isDemo } from '../lib/format.js';
import { startTryOnHere } from '../lib/tryon-start.js';
import { freeTryOn, vtonSupports } from '../lib/vton.js';
import AiProgress, { Compare } from '../components/AiProgress.jsx';
import { useLiveAI, LiveLayer, LiveSettings, LiveButton, useGarmentDrop, DropPill, useAiLook, AiLookLayer } from '../components/LiveAI.jsx';
import PhotoTryOn from './PhotoTryOn.jsx';
import { LangMenu } from '../components/Layout.jsx';
import { IconSpark, IconQr, IconBody, IconCamera, IconSwitch, IconBack, IconBag, IconDownload, IconCheck, IconSearch, IconClose, IconShield } from '../components/Icons.jsx';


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
        {!list ? <Spinner /> : list.length === 0 ? <p className="muted">{t('search.nothing')}</p> : (
          <div className="pick-grid">
            {list.map((p) => (
              <div key={p.id} className={`pick-card ${selected?.id === p.id ? 'active' : ''}`}>
                <button className="pick-main" onClick={() => start(p)} disabled={busy === p.id}>
                  <span className="pick-img"><img src={media(pic(p))} alt="" loading="lazy" /></span>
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
          <div className="card">
            <span className="tag tag-light">{t('tryon.kindAi')}</span>
            <h3>{t('tryon.aiTitle')}</h3>
            <p>{t('tryon.aiText')}</p>
            <div className={`ai-state ${meta?.features?.ai ? 'on' : ''}`}><span className={`status-dot ${meta?.features?.ai ? 'on' : ''}`} /> {meta?.features?.ai ? t('tryon.aiOn') : t('tryon.aiOff')}</div>
          </div>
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
  const { t, tr, addToCart, toast, refreshCart } = useApp();
  const st = useSession(params.token);
  const [color, setColor] = useState(null);
  const [variant, setVariant] = useState(null);
  useEffect(() => { if (st.product) { setColor(st.product.colors.find((c) => c.id === st.session.colorId) || st.product.colors[0]); refreshCart(); } }, [st.product]);
  if (st.loading) return <div className="m-page"><Spinner /></div>;
  if (st.error) return <SessionError error={st.error} />;
  const p = st.product;
  if (!color) return null;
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
        <div className="m-actions">
          <button className="btn btn-outline" onClick={add}><IconBag size={18} /> {t('product.addToCart')}</button>
          <button className="btn" onClick={async () => { if (await add()) { sendEvent(params.token, 'checkout'); navigate('/checkout'); } }}>{t('m.buyNow')}</button>
        </div>
        {!st.session.linkedAccount && <p className="muted small">{t('m.guestNote')} <Link to={`/login?next=/m/${params.token}`}>{t('auth.login')}</Link></p>}
        <p className="muted small">{tr(p.description)}</p>
        {st.more.length > 0 && (
          <>
            <h3 className="m-h">{t('m.more')}</h3>
            <div className="m-scroller">
              {st.more.map((x) => (
                <button key={x.id} className="m-mini" onClick={async () => { await sendEvent(params.token, 'product', { productId: x.id }); window.location.reload(); }}>
                  <img src={x.image} alt="" /><small>{x.brand.name}</small><span>{tr(x.name)}</span>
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

/* ---------- Телефон: камера + AR-примерка + AI ---------- */
export function MobileTryOn({ params }) {
  const { t, tr, addToCart, toast, errText, user } = useApp();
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
  const [aiStage, setAiStage] = useState(null);
  const [aiShot, setAiShot] = useState(null);
  const [opts, setOpts] = useState({ skeleton: false, silhouette: false, fit: true });
  const [photoMode, setPhotoMode] = useState(false);
  const [custom, setCustom] = useState(null); // вещь с перетащенной картинки
  const liveAI = useLiveAI({ engineRef: engine, facing: 'user' });
  const aiLook = useAiLook({ engineRef: engine });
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
    const eng = new TryOnEngine(videoRef.current, canvasRef.current, (s) => setStat((x) => ({ ...x, ...s })));
    engine.current = eng;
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
  }, [product, color, cam.ok, custom]);
  // AI-образ нарисован для конкретной вещи — при смене вещи снимаем его
  useEffect(() => { aiLook.stop(); }, [product?.id, color?.id, custom]);
  // живой AI: при смене вещи надеваем новую
  useEffect(() => { if (liveAI.live) liveAI.dress(garmentNow()); }, [product, color, custom]);
  useEffect(() => { if (engine.current) { engine.current.showSkeleton = opts.skeleton; engine.current.showSilhouette = opts.silhouette; engine.current.fit = opts.fit; } }, [opts]);

  if (st.loading) return <div className="m-page"><Spinner /></div>;
  if (st.error) return <SessionError error={st.error} />;
  if (photoMode) {
    if (!product) return <div className="m-page"><Spinner /></div>;
    return <PhotoTryOn token={params.token} product={product} more={st.more || []} onExit={() => (isDemo() ? navigate(`/m/${params.token}`) : setPhotoMode(false))} />;
  }

  const switchProduct = async (pid) => {
    try {
      const d = await get(`/api/products/${pid}`);
      setProduct(d.product); setColor(d.product.colors[0]); setVariant(null);
      sendEvent(params.token, 'product', { productId: d.product.id, colorId: d.product.colors[0].id });
    } catch (e) { toast(errText(e), 'error'); }
  };
  const save = async () => {
    if (!engine.current) return;
    const image = liveAI.live ? liveAI.frame() : engine.current.snapshot();
    if (!image) return;
    setBusy('save');
    try {
      const r = await post(`/api/m/${params.token}/results`, { image, productId: product.id, colorId: color.id });
      setResult(liveAI.live ? { ...r, kind: 'ai' } : r);
      toast(r.savedToAccount ? t('m.savedAccount') : t('m.savedSession'), 'ok');
    } catch (e) { toast(errText(e), 'error'); } finally { setBusy(null); }
  };
  const ai = async () => {
    if (!engine.current) return;
    if (!st.ai && !custom && !vtonSupports(product)) { toast(t('vton.onlyTops'), 'error'); return; }
    setBusy('ai');
    try {
      if (st.ai) {
        const facing = engine.current.facing;
        const [personImage, garmentImage] = [engine.current.rawFrame(), await garmentForAi(product, color)];
        const r = await post(`/api/m/${params.token}/ai`, { personImage, garmentImage, productId: product.id, colorId: color.id });
        setResult({ ...r, before: personImage, facing });
      } else {
        // бесплатная генеративная примерка (IDM-VTON на Hugging Face)
        const facing = engine.current.facing;
        const personSrc = engine.current.rawFrame();
        setAiShot(personSrc);
        const r = await freeTryOn({ personSrc, product, color, custom, onStatus: setAiStage });
        let saved = {};
        if (!r.remote) { try { saved = await post(`/api/m/${params.token}/results`, { image: r.image, productId: product.id, colorId: color.id }); } catch { /* показываем и без сохранения */ } }
        setResult({ ...saved, image: r.image, before: r.before, kind: 'ai', facing, model: r.model, remote: r.remote });
      }
    } catch (e) { toast(errText(e), 'error'); } finally { setBusy(null); setAiStage(null); setAiShot(null); }
  };
  const aiText = aiStage ? (aiStage.stage === 'queue' ? t('vton.queue', { n: aiStage.position ?? '…' }) : aiStage.stage === 'generating' ? t('vton.generating') : t('vton.connect')) : null;
  const buy = async () => {
    if (!variant) { setSheet(true); toast(t('product.selectSizeFirst'), 'error'); return; }
    if (await addToCart(variant.id, 1, { silent: true })) {
      sendEvent(params.token, 'added_to_cart', { productId: product.id, size: variant.size });
      sendEvent(params.token, 'checkout');
      navigate('/checkout');
    }
  };
  const hint = cam.ok && !stat.model && stat.modelError ? t(`cam.${stat.modelError}`) : stat.hint ? t(`hint.${stat.hint}`) : null;
  const all = [product, ...(st.more || [])].filter(Boolean).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);

  return (
    <div className={`cam-page ${drop.over ? 'drop-over' : ''}`} {...drop.bind}>
      <video ref={videoRef} className="cam-video" playsInline muted />
      <canvas ref={canvasRef} className="cam-canvas" />
      <LiveLayer ai={liveAI} />
      <div className="cam-top">
        <Link to={`/m/${params.token}`} className="cam-btn" aria-label={t('common.back')}><IconBack /></Link>
        <div className="cam-title">{custom ? <><small>NOIR FIT AI</small><span>{t('drop.custom')}</span></> : product && <><small>{product.brand.name}</small><span>{tr(product.name)}</span></>}</div>
        <div className="cam-lang"><LangMenu /></div>
        <button className="cam-btn" onClick={() => (liveAI.live ? liveAI.flip(garmentNow()) : engine.current?.switchCamera().catch((e) => setCam({ error: e.code })))} aria-label={t('m.switchCam')}><IconSwitch /></button>
      </div>
      {!liveAI.live && !aiLook.look && <div className="cam-status">
        <span className={`status-dot ${stat.tracking ? 'on' : ''}`} />
        {!cam.ok ? t('m.cameraStarting') : !stat.model ? (stat.modelError ? t('m.noModel') : t('m.loadingModel')) : stat.tracking ? t('m.tracking') : t('m.searching')}
        {stat.tracking && stat.fitted ? <span className="muted"> · {t('m.fitted')}</span> : null}
        {stat.fps ? <span className="muted"> · {stat.fps} FPS</span> : null}
        <span className="cam-mode">{t('tryon.kindAr')}</span>
      </div>}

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
          <button className={opts.fit ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, fit: !o.fit }))}>{t('m.fit')}</button>
          <button className={opts.skeleton ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, skeleton: !o.skeleton }))}>{t('m.skeleton')}</button>
          <button className={opts.silhouette ? 'on' : ''} onClick={() => setOpts((o) => ({ ...o, silhouette: !o.silhouette }))}>{t('m.silhouette')}</button>
          <button onClick={() => setPhotoMode(true)}>{t('photo.toPhoto')}</button>
        </div>
      )}

      {cam.ok && (
        <div className="cam-pills">
          {!liveAI.live && !aiLook.look && <LiveButton ai={liveAI} look={aiLook} garment={garmentNow} />}
          <DropPill drop={drop} />
        </div>
      )}
      <LiveSettings ai={liveAI} onReady={() => { aiLook.stop(); liveAI.start(garmentNow()); }} onFree={() => aiLook.start(garmentNow(), { onPhoto: ai })} />
      <div className={`cam-sheet ${sheet ? 'open' : ''}`}>
        {hint && cam.ok && !liveAI.live && <div className="cam-hint"><IconBody size={18} /> {hint}</div>}
        <button className="sheet-handle" onClick={() => setSheet(!sheet)} aria-label={t('m.options')}><span /></button>
        <div className="cam-products">
          {all.map((x) => (
            <button key={x.id} className={`cam-prod ${!custom && product?.id === x.id ? 'active' : ''}`} onClick={() => { setCustom(null); switchProduct(x.id); }} aria-label={tr(x.name)}>
              <img src={x.image} alt="" />
            </button>
          ))}
        </div>
        {sheet && product && color && (
          <div className="cam-sheet-body">
            <ColorSizePicker product={product} color={color} compact setColor={(c) => { setColor(c); setVariant(null); sendEvent(params.token, 'color', { colorId: c.id }); }} variant={variant} setVariant={setVariant} />
            <Price price={product.price} oldPrice={product.oldPrice} />
            {GROUP[product.type] === 'bag' && <p className="muted small">{t('m.bagNote')}</p>}
          </div>
        )}
        <div className={`cam-actions ${liveAI.live ? 'is-live' : ''}`}>
          <button className="cam-action" onClick={save} disabled={!cam.ok || !!busy}><IconDownload /><span>{busy === 'save' ? '…' : t('m.save')}</span></button>
          {!liveAI.live && (
            <button className="cam-action ai" onClick={ai} disabled={!cam.ok || !!busy}>
              <IconSpark /><span>{busy === 'ai' ? t('m.aiWorking') : t('m.aiTry')}</span>
            </button>
          )}
          <button className="cam-action buy" onClick={buy} disabled={!!busy || !!custom}><IconBag /><span>{t('m.buy')}</span></button>
        </div>
        {liveAI.live ? <p className="cam-note">{t('live.note')}</p> : aiLook.look && aiLook.look.on ? <p className="cam-note">{t('look.note')}</p> : !st.ai && <p className="cam-note">{aiText || t('vton.note')}</p>}
      </div>

      {busy === 'ai' && !st.ai && <AiProgress image={aiShot} stage={aiStage} />}
      {!liveAI.live && <AiLookLayer look={aiLook} ai={liveAI} garment={garmentNow} />}
      {result && (
        <div className="cam-result">
          <div className="cam-result-inner">
            <div className="row-between"><span className="tag">{result.kind === 'ai' ? t('tryon.kindAi') : t('tryon.kindAr')}</span><button className="cam-btn" onClick={() => setResult(null)} aria-label={t('common.close')}><IconClose /></button></div>
            {result.before ? <Compare before={result.before} after={result.image} /> : <img src={result.image} alt="" />}
            <p className="small">{result.savedToAccount ? t('m.savedAccount') : user ? t('m.savedSession') : t('m.savedGuest')}</p>
            <div className="row-gap">
              <a className="btn btn-light" href={result.image} download><IconDownload size={16} /> {t('common.download')}</a>
              <button className="btn btn-glass" onClick={buy}><IconBag size={16} /> {t('m.buy')}</button>
            </div>
            {result.facing && !result.remote && ['top', 'dress'].includes(GROUP[custom ? custom.type : product.type]) && (
              <button className="btn btn-light btn-block look-animate" onClick={() => { aiLook.apply(result.image, result.facing, { before: result.before, model: result.model }); setResult(null); }}><IconSpark size={16} /> {t('look.animate')}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
