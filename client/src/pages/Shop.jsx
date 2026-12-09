import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get, post, del } from '../lib/api.js';
import { Spinner, Empty, Field, QtyStepper, Breadcrumbs } from '../components/Ui.jsx';
import { IconTrash, IconArrow, IconCheck, IconShield } from '../components/Icons.jsx';
import { parseJson, date, sized } from '../lib/format.js';

export function Summary({ cart, children }) {
  const { t, fmt } = useApp();
  const left = cart.freeDeliveryFrom - (cart.subtotal - cart.discount);
  return (
    <div className="summary">
      <h3>{t('cart.summary')}</h3>
      <div className="row-between"><span>{t('cart.subtotal')} ({cart.count})</span><span>{fmt(cart.subtotal)}</span></div>
      {cart.discount > 0 && <div className="row-between accent"><span>{t('cart.discount')} {cart.promo && `(${cart.promo.code})`}</span><span>−{fmt(cart.discount)}</span></div>}
      <div className="row-between"><span>{t('cart.delivery')}</span><span>{cart.delivery ? fmt(cart.delivery) : t('cart.free')}</span></div>
      {cart.delivery > 0 && left > 0 && (
        <div className="free-bar"><div style={{ width: `${Math.min(100, ((cart.subtotal - cart.discount) / cart.freeDeliveryFrom) * 100)}%` }} /><small>{t('cart.toFree', { sum: fmt(left) })}</small></div>
      )}
      <div className="row-between total"><span>{t('cart.total')}</span><strong>{fmt(cart.total)}</strong></div>
      {children}
    </div>
  );
}

function PromoBox() {
  const { t, cart, setCart, errText, toast, fmt } = useApp();
  const [code, setCode] = useState('');
  const [err, setErr] = useState(null);
  const apply = async (e) => {
    e.preventDefault(); setErr(null);
    try {
      const c = await post('/api/cart/promo', { code });
      setCart(c); setCode(''); toast(t('cart.promoApplied'), 'ok');
    } catch (e2) { setErr(e2.code === 'PROMO_MIN_TOTAL' ? t('err.PROMO_MIN_TOTAL_SUM', { sum: fmt(e2.details?.minTotal || 0) }) : errText(e2)); }
  };
  const remove = async () => setCart(await del('/api/cart/promo'));
  if (cart.promo) {
    return (
      <div className="promo-applied">
        <IconCheck size={16} /> <span>{t('cart.promo')}: <strong>{cart.promo.code}</strong></span>
        {cart.promo.error && <span className="field-error">{errText(cart.promo.error)}</span>}
        <button className="link-muted" onClick={remove}>{t('cart.remove')}</button>
      </div>
    );
  }
  return (
    <form className="promo-form" onSubmit={apply}>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('cart.promoPlaceholder')} aria-label={t('cart.promo')} />
      <button className="btn btn-outline btn-sm" disabled={!code.trim()}>{t('cart.apply')}</button>
      {err && <span className="field-error block">{err}</span>}
    </form>
  );
}

export function CartPage() {
  const { t, tr, cart, updateItem, removeItem, fmt } = useApp();
  return (
    <div className="container page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { label: t('cart.title') }]} />
      <h1>{t('cart.title')}{cart.count > 0 && <span className="h-count"> ({cart.count})</span>}</h1>
      {cart.items.length === 0 ? (
        <Empty title={t('cart.empty')} text={t('cart.emptyText')} action={<Link to="/catalog" className="btn">{t('home.toCatalog')}</Link>} />
      ) : (
        <div className="cart-layout">
          <div className="cart-list">
            {cart.items.map((it) => {
              const color = it.product.colors.find((c) => c.id === it.color.id);
              return (
                <div key={it.id} className="cart-item">
                  <Link to={`/product/${it.product.slug}?color=${it.color.code}`} className="cart-img"><img src={sized(it.image, 120)} alt="" decoding="async" /></Link>
                  <div className="cart-info">
                    <small className="pcard-brand">{it.product.brand.name}</small>
                    <Link to={`/product/${it.product.slug}?color=${it.color.code}`} className="cart-title">{tr(it.product.name)}</Link>
                    <div className="cart-selects">
                      <label><span>{t('product.color')}</span>
                        <select className="select sm" value={it.color.id} onChange={(e) => {
                          const c = it.product.colors.find((x) => x.id === Number(e.target.value));
                          const v = c.variants.find((x) => x.size === it.size && x.stock > 0) || c.variants.find((x) => x.stock > 0);
                          if (v) updateItem(it.id, { variantId: v.id });
                        }}>
                          {it.product.colors.map((c) => <option key={c.id} value={c.id} disabled={!c.variants.some((v) => v.stock > 0)}>{tr(c.name)}</option>)}
                        </select>
                      </label>
                      <label><span>{t('product.size')}</span>
                        <select className="select sm" value={it.variantId} onChange={(e) => updateItem(it.id, { variantId: Number(e.target.value) })}>
                          {color.variants.map((v) => <option key={v.id} value={v.id} disabled={v.stock <= 0 && v.id !== it.variantId}>{v.size}{v.stock <= 0 ? ` — ${t('product.outOfStock')}` : ''}</option>)}
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="cart-qty">
                    <QtyStepper value={it.qty} max={Math.max(1, Math.min(20, it.stock))} onChange={(q) => updateItem(it.id, { qty: q })} />
                    <span className="muted small">{fmt(it.product.price)} / {t('cart.pcs')}</span>
                  </div>
                  <div className="cart-sum">
                    <strong>{fmt(it.lineTotal)}</strong>
                    <button className="icon-btn sm" onClick={() => removeItem(it.id)} aria-label={t('cart.remove')}><IconTrash size={18} /></button>
                  </div>
                </div>
              );
            })}
            <Link to="/catalog" className="link-arrow">{t('cart.continue')} <IconArrow size={16} /></Link>
          </div>
          <aside>
            <Summary cart={cart}>
              <PromoBox />
              <Link to="/checkout" className="btn btn-block">{t('cart.checkout')} <IconArrow size={18} /></Link>
            </Summary>
          </aside>
        </div>
      )}
    </div>
  );
}

const CITIES = ['Бишкек', 'Ош', 'Жалал-Абад', 'Каракол', 'Токмок', 'Нарын', 'Талас', 'Баткен', 'Кара-Балта', 'Чолпон-Ата'];

export function CheckoutPage() {
  const { t, tr, cart, user, meta, refreshCart, errText, lang, fmt } = useApp();
  const [f, setF] = useState({ name: '', phone: '', email: '', city: 'Бишкек', address: '', comment: '', paymentMethod: 'cash', saveAddress: true });
  const [addresses, setAddresses] = useState([]);
  const [errors, setErrors] = useState({});
  const [formErr, setFormErr] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setF((x) => ({ ...x, name: x.name || user.name, phone: x.phone || user.phone || '', email: x.email || user.email }));
    get('/api/account/addresses').then((list) => {
      setAddresses(list);
      const d = list.find((a) => a.is_default) || list[0];
      if (d) applyAddress(d);
    }).catch(() => {});
  }, [user]);
  const applyAddress = (a) => setF((x) => ({ ...x, name: a.recipient, phone: a.phone, city: a.city, address: [a.street, a.apt].filter(Boolean).join(', ') }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setErrors({}); setFormErr(null); setBusy(true);
    try {
      let source = 'web';
      try { source = sessionStorage.getItem('noir_source') === 'qr' ? 'qr' : 'web'; } catch { /* ignore */ }
      const r = await post('/api/orders', { ...f, lang, source });
      await refreshCart();
      navigate(`/order/${r.number}?k=${r.viewKey}`);
    } catch (e2) {
      if (e2.code === 'VALIDATION_ERROR' || e2.code === 'PAYMENT_NOT_CONFIGURED' || e2.code === 'TRANSFER_NOT_CONFIGURED') setErrors(e2.details || {});
      setFormErr(errText(e2));
      await refreshCart();
    } finally { setBusy(false); }
  };

  if (!cart.items.length) {
    return <div className="container page"><Empty title={t('cart.empty')} action={<Link to="/catalog" className="btn">{t('home.toCatalog')}</Link>} /></div>;
  }
  const online = meta?.features?.onlinePayment;
  // перевод по QR — только когда продавец включил его и указал реквизиты в админке
  const pay = meta?.transfer || null;
  const payOptions = [
    ['cash', t('pay.cash'), t('pay.cashText')], ['card_courier', t('pay.card_courier'), t('pay.cardText')],
    ...(pay ? [['transfer', t('pay.transferVia', { bank: pay.bank }), t('pay.transferText')]] : []),
    ['online', t('pay.online'), online ? t('pay.onlineText') : t('pay.onlineOff')],
  ];
  return (
    <div className="container page">
      <Breadcrumbs items={[{ to: '/', label: t('nav.home') }, { to: '/cart', label: t('cart.title') }, { label: t('checkout.title') }]} />
      <h1>{t('checkout.title')}</h1>
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="checkout-form">
          {!user && <div className="alert">{t('checkout.guest')} <Link to="/login?next=/checkout">{t('auth.login')}</Link></div>}
          <section>
            <h3><span className="step-num">1</span>{t('checkout.contacts')}</h3>
            <div className="form-grid">
              <Field label={t('checkout.name')} error={errors.name}><input value={f.name} onChange={set('name')} autoComplete="name" required /></Field>
              <Field label={t('checkout.phone')} error={errors.phone}><input value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" placeholder="+996 700 123 456" autoComplete="tel" required /></Field>
              <Field label={t('checkout.email')} error={errors.email} hint={t('common.optional')} className="span-2"><input value={f.email} onChange={set('email')} type="email" autoComplete="email" /></Field>
            </div>
          </section>
          <section>
            <h3><span className="step-num">2</span>{t('checkout.delivery')}</h3>
            {addresses.length > 0 && (
              <div className="addr-pick">
                {addresses.map((a) => (
                  <button type="button" key={a.id} className="chip" onClick={() => applyAddress(a)}>{a.label || a.city}: {a.street}</button>
                ))}
              </div>
            )}
            <div className="form-grid">
              <Field label={t('checkout.city')} error={errors.city}>
                <input list="kg-cities" value={f.city} onChange={set('city')} autoComplete="address-level2" required />
                <datalist id="kg-cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label={t('checkout.address')} error={errors.address}><input value={f.address} onChange={set('address')} placeholder={t('checkout.addressPh')} autoComplete="street-address" required /></Field>
              <Field label={t('checkout.comment')} hint={t('common.optional')} className="span-2"><textarea rows="2" value={f.comment} onChange={set('comment')} /></Field>
            </div>
            {user && <label className="check"><input type="checkbox" checked={f.saveAddress} onChange={set('saveAddress')} /> <span>{t('checkout.saveAddress')}</span></label>}
          </section>
          <section>
            <h3><span className="step-num">3</span>{t('checkout.payment')}</h3>
            <div className="pay-options">
              {payOptions.map(([v, l, d]) => (
                <label key={v} className={`pay-opt ${f.paymentMethod === v ? 'active' : ''} ${v === 'online' && !online ? 'disabled' : ''}`}>
                  <input type="radio" name="pay" value={v} checked={f.paymentMethod === v} disabled={v === 'online' && !online} onChange={set('paymentMethod')} />
                  <span><strong>{l}</strong><small>{d}</small></span>
                </label>
              ))}
            </div>
            {errors.paymentMethod && <span className="field-error">{errText(errors.paymentMethod)}</span>}
          </section>
        </div>
        <aside>
          <Summary cart={cart}>
            <div className="mini-lines">
              {cart.items.map((it) => (
                <div key={it.id} className="mini-line"><img src={sized(it.image, 72)} alt="" decoding="async" /><span>{tr(it.product.name)}<small>{tr(it.color.name)} · {it.size} × {it.qty}</small></span><span>{fmt(it.lineTotal)}</span></div>
              ))}
            </div>
            {formErr && <div className="alert alert-error">{formErr}</div>}
            <button className="btn btn-block" disabled={busy}>{busy ? t('common.wait') : t('checkout.confirm')}</button>
            <p className="muted small center"><IconShield size={14} /> {f.paymentMethod === 'transfer' ? t('checkout.transferNote') : t('checkout.noPrepay')}</p>
          </Summary>
        </aside>
      </form>
    </div>
  );
}

export function OrderItems({ items }) {
  const { tr, fmt } = useApp();
  return (
    <div className="order-items">
      {items.map((it) => (
        <div key={it.id} className="mini-line"><img src={sized(it.image, 72)} alt="" decoding="async" /><span>{tr(parseJson(it.title))}<small>{it.brand} · {tr(parseJson(it.color))} · {it.size} × {it.qty}</small></span><span>{fmt(it.price * it.qty)}</span></div>
      ))}
    </div>
  );
}

/**
 * Оплата переводом по QR. Сайт деньги не принимает: покупатель сам переводит сумму в приложении банка
 * (по QR, по ссылке из QR или по номеру), а «оплачен» ставит продавец, когда увидит перевод.
 */
function TransferPay({ order, pay, demo }) {
  const { t, fmt, toast } = useApp();
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast(t('transfer.copied'), 'ok'); } catch { toast(text); }
  };
  const Line = ({ label, value, sub, copyText }) => (
    <div className="pay-line">
      <small>{label}</small>
      <span><strong>{value}</strong>{sub && <span className="muted small"> · {sub}</span>}</span>
      {copyText && <button type="button" className="chip" onClick={() => copy(copyText)}>{t('transfer.copy')}</button>}
    </div>
  );
  return (
    <section className="pay-card" data-pay="transfer">
      <h2>{t('transfer.title')}</h2>
      {demo && <p className="alert pay-demo" data-pay-demo="1">{t('transfer.demo')}</p>}
      <div className="pay-grid">
        {pay.qrSvg && (
          <div className="pay-qr">
            <div className="pay-qr-img" role="img" aria-label={t('transfer.qrAlt', { bank: pay.bank })} dangerouslySetInnerHTML={{ __html: pay.qrSvg }} />
            <small className="muted">{t('transfer.scan')}</small>
          </div>
        )}
        <div className="pay-info">
          <Line label={t('transfer.amount')} value={<span className="pay-sum">{fmt(order.total)}</span>} copyText={String(order.total)} />
          <Line label={t('transfer.to')} value={pay.name} sub={pay.bank} />
          <Line label={t('transfer.phone')} value={pay.phone} copyText={pay.phone.replace(/[^\d+]/g, '')} />
          <Line label={t('transfer.comment')} value={order.number} copyText={order.number} />
          {pay.link && <a className="btn btn-block" href={pay.link} target="_blank" rel="noopener noreferrer" data-pay-link="1">{t('transfer.open')}</a>}
        </div>
      </div>
      <ol className="pay-steps">
        <li>{pay.qrSvg ? t('transfer.step1') : t('transfer.step1phone', { bank: pay.bank })}</li>
        <li>{t('transfer.step2', { sum: fmt(order.total) })}</li>
        <li>{t('transfer.step3', { n: order.number })}</li>
      </ol>
      <p className="muted small">{t('transfer.manual')}</p>
    </section>
  );
}

export function OrderPage({ params }) {
  const { t, fmt, lang, errText, meta } = useApp();
  const { query } = useLocation();
  const [o, setO] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { get(`/api/orders/${encodeURIComponent(params.number)}?k=${encodeURIComponent(query.k || '')}`).then(setO).catch(setErr); }, [params.number]);
  if (err) return <div className="container page"><Empty title={errText(err)} action={<Link to="/" className="btn">{t('nav.home')}</Link>} /></div>;
  if (!o) return <div className="container page"><Spinner /></div>;
  return (
    <div className="container page order-done">
      <div className="done-mark"><IconCheck size={34} /></div>
      <span className="eyebrow">{t('order.thanks')}</span>
      <h1>{t('order.number')} <span className="order-no">{o.number}</span></h1>
      <p className="muted">{t('order.text')}</p>
      {o.paymentMethod === 'transfer' && o.paymentStatus === 'awaiting_transfer' && o.status !== 'cancelled' && meta?.transfer && <TransferPay order={o} pay={meta.transfer} demo={!!meta.features?.demo} />}
      {o.paymentMethod === 'transfer' && o.paymentStatus === 'paid' && <p className="alert pay-ok" data-pay="paid">{t('transfer.paid')}</p>}
      <div className="order-card">
        <div className="order-meta">
          <div><small>{t('order.status')}</small><strong>{t(`status.${o.status}`)}</strong></div>
          <div><small>{t('order.date')}</small><strong>{date(o.createdAt, lang)}</strong></div>
          <div><small>{t('checkout.payment')}</small><strong>{t(`pay.${o.paymentMethod}`)}</strong><span className="muted small">{t(`paystatus.${o.paymentStatus}`)}</span></div>
          <div><small>{t('checkout.delivery')}</small><strong>{o.city}</strong><span className="muted small">{o.address}</span></div>
        </div>
        <OrderItems items={o.items} />
        <div className="order-totals">
          <div className="row-between"><span>{t('cart.subtotal')}</span><span>{fmt(o.subtotal)}</span></div>
          {o.discount > 0 && <div className="row-between"><span>{t('cart.discount')} ({o.promoCode})</span><span>−{fmt(o.discount)}</span></div>}
          <div className="row-between"><span>{t('cart.delivery')}</span><span>{o.delivery ? fmt(o.delivery) : t('cart.free')}</span></div>
          <div className="row-between total"><span>{t('cart.total')}</span><strong>{fmt(o.total)}</strong></div>
        </div>
      </div>
      <div className="row-gap center">
        <Link to="/catalog" className="btn">{t('cart.continue')}</Link>
        <Link to="/account/orders" className="btn btn-outline">{t('account.orders')}</Link>
      </div>
    </div>
  );
}
