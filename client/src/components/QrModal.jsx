import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { get, post } from '../lib/api.js';
import { Modal, Spinner } from './Ui.jsx';
import { IconCheck, IconCamera, IconBag, IconSpark, IconShield } from './Icons.jsx';
import { Link } from '../lib/router.jsx';

/**
 * Защищённая сессия «компьютер ↔ телефон»:
 * сервер выдаёт одноразовую ссылку с токеном (хранится только хеш), QR открывает её на телефоне,
 * телефон подключается к той же корзине, а компьютер видит события в реальном времени.
 */
export function QrModal({ product, colorId, onClose }) {
  const { t, tr, setCart, errText } = useApp();
  const [s, setS] = useState(null);
  const [err, setErr] = useState(null);
  const [status, setStatus] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  const lastEvents = useRef(0);

  const create = async () => {
    setErr(null); setS(null); setStatus(null); lastEvents.current = 0;
    try { setS(await post('/api/tryon/sessions', { productId: product.id, colorId })); } catch (e) { setErr(errText(e)); }
  };
  useEffect(() => { create(); }, [product.id, colorId]);

  useEffect(() => {
    if (!s) return undefined;
    let stop = false;
    const tick = async () => {
      try {
        const st = await get(`/api/tryon/sessions/${s.id}`);
        if (stop) return;
        setStatus(st);
        if (st.events.length !== lastEvents.current) { lastEvents.current = st.events.length; setCart(st.cart); }
      } catch { /* сеть недоступна — повторим */ }
    };
    tick();
    const iv = setInterval(tick, 2000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { stop = true; clearInterval(iv); clearInterval(clock); };
  }, [s]);

  const left = s ? Math.max(0, Math.floor(((status?.expiresAt || s.expiresAt) - now) / 1000)) : 0;
  const expired = s && (left <= 0 || status?.status === 'expired');
  const evLabel = (e) => t(`qr.ev.${e.type}`);
  const copy = async () => {
    try { await navigator.clipboard.writeText(s.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* нет доступа к буферу */ }
  };

  return (
    <Modal open onClose={onClose} title={t('qr.title')} wide>
      <div className="qr-modal">
        <div className="qr-left">
          {err && <div className="alert alert-error">{err}</div>}
          {!s && !err && <Spinner />}
          {s && (
            <>
              <div className={`qr-box ${expired ? 'expired' : ''}`} dangerouslySetInnerHTML={{ __html: s.qrSvg }} aria-label="QR" />
              {expired ? (
                <button className="btn btn-block" onClick={create}>{t('qr.refresh')}</button>
              ) : (
                <p className="qr-timer">{t('qr.validFor', { m: Math.floor(left / 60), s: String(left % 60).padStart(2, '0') })}</p>
              )}
              <div className="qr-url">
                <code>{s.url}</code>
                <button className="btn btn-sm btn-outline" onClick={copy}>{copied ? t('common.copied') : t('common.copy')}</button>
              </div>
              {!s.secureContext && <div className="alert">{t('qr.httpsWarning')}</div>}
              {s.demo && <div className="alert">{t('demo.qr')}</div>}
            </>
          )}
        </div>
        <div className="qr-right">
          <div className="qr-product">
            <img src={(() => { const c = product.colors?.find((x) => x.id === colorId); return c?.image || c?.images?.[0]?.url || product.image; })()} alt="" />
            <div><small>{product.brand.name}</small><strong>{tr(product.name)}</strong></div>
          </div>
          <ol className="qr-steps">
            <li><IconCamera size={18} /> {t('qr.step1')}</li>
            <li><IconShield size={18} /> {t('qr.step2')}</li>
            <li><IconSpark size={18} /> {t('qr.step3')}</li>
            <li><IconBag size={18} /> {t('qr.step4')}</li>
          </ol>
          <div className="qr-status">
            <span className={`status-dot ${status?.status === 'connected' ? 'on' : ''}`} />
            {status?.status === 'connected' ? t('qr.connected') : expired ? t('qr.expired') : t('qr.waiting')}
          </div>
          {status && status.events.length > 0 && (
            <ul className="qr-events">
              {status.events.slice(-6).reverse().map((e, i) => <li key={i}><IconCheck size={14} /> {evLabel(e)} <span className="muted">{new Date(e.at).toLocaleTimeString()}</span></li>)}
            </ul>
          )}
          {status && status.results.length > 0 && (
            <div className="qr-results">
              <span className="eyebrow">{t('qr.results')}</span>
              <div className="thumbs">{status.results.map((r) => <a key={r.id} href={r.image} target="_blank" rel="noreferrer"><img src={r.image} alt="" /><span className="tag">{r.kind === 'ai' ? 'AI' : 'AR'}</span></a>)}</div>
            </div>
          )}
          {s && <Link to={`/m/${s.token}`} className="link-muted small" onClick={onClose}>{t('qr.openHere')}</Link>}
        </div>
      </div>
    </Modal>
  );
}
