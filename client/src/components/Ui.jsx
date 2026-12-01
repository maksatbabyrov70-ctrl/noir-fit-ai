import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconClose } from './Icons.jsx';
import { useApp } from '../lib/store.jsx';
import { Link } from '../lib/router.jsx';

export function Spinner({ label }) {
  return <div className="spinner-wrap" role="status"><span className="spinner" />{label && <span>{label}</span>}</div>;
}

/** Картинка, которая плавно проявляется после загрузки (пока грузится — под ней переливается заглушка). */
export function FadeImg({ className = '', src, ...rest }) {
  const ref = useRef(null);
  const [ok, setOk] = useState(false);
  useEffect(() => { const el = ref.current; setOk(!!(el && el.complete && el.naturalWidth)); }, [src]);
  return <img ref={ref} src={src} {...rest} className={`${className} fade-img ${ok ? 'in' : ''}`.trim()} onLoad={() => setOk(true)} onError={() => setOk(true)} />;
}

/** Заглушка сетки товаров на время загрузки: те же размеры, что у карточек, — страница не прыгает. */
export function GridSkeleton({ n = 4, cols = 4, pick = false }) {
  const { t } = useApp();
  return (
    <div className={pick ? 'pick-grid sk-grid' : `pgrid cols-${cols} sk-grid`} role="status" aria-label={t('common.loading')}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-card" aria-hidden="true"><span className="sk sk-img" /><span className="sk sk-line w40" /><span className="sk sk-line" /><span className="sk sk-line w30" /></div>
      ))}
    </div>
  );
}

export function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-mark">N</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Field({ label, error, hint, children, className = '' }) {
  const { errText } = useApp();
  return (
    <label className={`field ${error ? 'has-error' : ''} ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {error ? <span className="field-error">{errText(error)}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide, className = '' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('no-scroll'); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="close"><IconClose /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>, document.body);
}

export function Price({ price, oldPrice, className = '' }) {
  const { fmt } = useApp();
  return (
    <span className={`price ${className}`}>
      <span className={oldPrice ? 'price-sale' : ''}>{fmt(price)}</span>
      {oldPrice ? <s className="price-old">{fmt(oldPrice)}</s> : null}
    </span>
  );
}

export function ColorDot({ hex, active, title, onClick, size = 'md' }) {
  const Tag = onClick ? 'button' : 'span';
  return <Tag type={onClick ? 'button' : undefined} className={`color-dot ${size} ${active ? 'active' : ''}`} title={title} aria-label={title} onClick={onClick} style={{ '--c': hex }} />;
}

export function Breadcrumbs({ items }) {
  return (
    <nav className="crumbs" aria-label="breadcrumbs">
      {items.map((it, i) => (
        <span key={i}>{it.to ? <Link to={it.to}>{it.label}</Link> : <span>{it.label}</span>}{i < items.length - 1 && <span className="sep">/</span>}</span>
      ))}
    </nav>
  );
}

export function QtyStepper({ value, onChange, max = 20 }) {
  const { t } = useApp();
  return (
    <div className="qty">
      <button type="button" onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label={t('cart.decrease')}>−</button>
      <span>{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={t('cart.increase')}>+</button>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return createPortal(
    <div className="toasts" aria-live="polite">
      {toasts.map((x) => <div key={x.id} className={`toast toast-${x.kind}`}>{x.text}</div>)}
    </div>, document.body);
}
