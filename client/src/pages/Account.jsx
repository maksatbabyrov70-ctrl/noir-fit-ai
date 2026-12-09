import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation } from '../lib/router.jsx';
import { get, post, put, del } from '../lib/api.js';
import { Spinner, Empty, Field, Modal } from '../components/Ui.jsx';
import { ProductGrid } from '../components/ProductCard.jsx';
import { OrderItems } from './Shop.jsx';
import { date } from '../lib/format.js';
import { IconTrash, IconEdit, IconPlus, IconDownload, IconSpark } from '../components/Icons.jsx';

export function AuthPage({ mode }) {
  const { t, login, register, errText, user } = useApp();
  const { query } = useLocation();
  const next = query.next && query.next.startsWith('/') ? query.next : '/account';
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = useRef(null); // куда вести после входа в один клик (администратора — сразу в админ-панель)
  useEffect(() => { if (user) navigate(go.current || next, { replace: true }); }, [user]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  // демо-версия (без сервера): учебные аккаунты открываются в один клик
  const demoAcc = (typeof window !== 'undefined' && window.__NOIR_DEMO_ACCOUNTS) || null;
  const quick = async (who) => {
    setErr(null); setErrors({}); setBusy(true);
    go.current = who === 'admin' && !query.next ? '/admin' : null;
    try { await login(demoAcc[who][0], demoAcc[who][1]); }
    catch (e2) { go.current = null; setErr(errText(e2)); } finally { setBusy(false); }
  };
  const submit = async (e) => {
    e.preventDefault(); setErr(null); setErrors({}); setBusy(true);
    try {
      if (mode === 'login') await login(f.email, f.password);
      else await register(f);
    } catch (e2) { setErrors(e2.details || {}); setErr(errText(e2)); } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-visual"><div className="logo logo-xl">NOIR<span>FIT</span><em>AI</em></div><p>{t('auth.visual')}</p></div>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>{mode === 'login' ? t('auth.login') : t('auth.register')}</h1>
        <p className="muted">{mode === 'login' ? t('auth.loginText') : t('auth.registerText')}</p>
        {mode === 'register' && <Field label={t('checkout.name')} error={errors.name}><input value={f.name} onChange={set('name')} autoComplete="name" /></Field>}
        <Field label="Email" error={errors.email}><input type="email" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
        {mode === 'register' && <Field label={t('checkout.phone')} error={errors.phone} hint={t('common.optional')}><input type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+996 700 123 456" /></Field>}
        <Field label={t('auth.password')} error={errors.password} hint={mode === 'register' ? t('auth.passwordHint') : null}><input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></Field>
        {err && <div className="alert alert-error">{err}</div>}
        <button className="btn btn-block" disabled={busy}>{busy ? t('common.wait') : mode === 'login' ? t('auth.login') : t('auth.create')}</button>
        <p className="center muted">
          {mode === 'login' ? <>{t('auth.noAccount')} <Link to={`/register${query.next ? `?next=${encodeURIComponent(next)}` : ''}`}>{t('auth.register')}</Link></> : <>{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></>}
        </p>
        {mode === 'login' && (demoAcc ? (
          <div className="demo-quick">
            <span className="small muted">{t('auth.demoQuick')}</span>
            <div className="demo-quick-row">
              <button type="button" className="btn btn-outline btn-sm" data-demo="customer" disabled={busy} onClick={() => quick('customer')}>{t('auth.asCustomer')}</button>
              <button type="button" className="btn btn-outline btn-sm" data-demo="admin" disabled={busy} onClick={() => quick('admin')}>{t('auth.asAdmin')}</button>
            </div>
          </div>
        ) : <p className="demo-hint muted small">{t('auth.demo')}: demo@noirfit.kg / demo12345</p>)}
      </form>
    </div>
  );
}

const TABS = ['profile', 'orders', 'favorites', 'addresses', 'tryons'];

export function AccountPage({ params }) {
  const { t, user, logout } = useApp();
  const tab = TABS.includes(params.tab) ? params.tab : 'profile';
  useEffect(() => { if (user === null) navigate(`/login?next=/account/${tab}`, { replace: true }); }, [user]);
  if (!user) return <div className="container page"><Spinner /></div>;
  return (
    <div className="container page">
      <div className="account-head">
        <div><span className="eyebrow">{t('nav.account')}</span><h1>{t('account.hello', { name: user.name })}</h1></div>
        <div className="row-gap">
          {user.role === 'admin' && <Link className="btn btn-sm" to="/admin">{t('nav.admin')}</Link>}
          <button className="btn btn-sm btn-outline" onClick={async () => { await logout(); navigate('/'); }}>{t('auth.logout')}</button>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((k) => <Link key={k} to={`/account/${k}`} className={tab === k ? 'active' : ''} role="tab" aria-selected={tab === k}>{t(`account.${k}`)}</Link>)}
      </div>
      <div className="tab-body">
        {tab === 'profile' && <Profile />}
        {tab === 'orders' && <Orders />}
        {tab === 'favorites' && <Favorites />}
        {tab === 'addresses' && <Addresses />}
        {tab === 'tryons' && <TryOns />}
      </div>
    </div>
  );
}

function Profile() {
  const { t, user, setUser, toast, errText, lang, setLang } = useApp();
  const [f, setF] = useState({ name: user.name, phone: user.phone || '', lang: user.lang || lang });
  const [errors, setErrors] = useState({});
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwErr, setPwErr] = useState({});
  const save = async (e) => {
    e.preventDefault(); setErrors({});
    try { const r = await put('/api/account/profile', f); setUser(r.user); setLang(f.lang); toast(t('toast.saved'), 'ok'); } catch (e2) { setErrors(e2.details || {}); toast(errText(e2), 'error'); }
  };
  const changePw = async (e) => {
    e.preventDefault(); setPwErr({});
    try { await put('/api/account/password', pw); setPw({ current: '', next: '' }); toast(t('toast.passwordChanged'), 'ok'); } catch (e2) { setPwErr(e2.details || {}); toast(errText(e2), 'error'); }
  };
  return (
    <div className="two-col">
      <form className="card" onSubmit={save}>
        <h3>{t('account.profile')}</h3>
        <Field label="Email"><input value={user.email} disabled /></Field>
        <Field label={t('checkout.name')} error={errors.name}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('checkout.phone')} error={errors.phone}><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} type="tel" /></Field>
        <Field label={t('nav.language')}>
          <select className="select" value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })}>
            <option value="ru">{t('lang.ru')}</option><option value="ky">{t('lang.ky')}</option><option value="en">{t('lang.en')}</option>
          </select>
        </Field>
        <button className="btn">{t('common.save')}</button>
      </form>
      <form className="card" onSubmit={changePw}>
        <h3>{t('account.password')}</h3>
        <Field label={t('account.currentPassword')} error={pwErr.current}><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
        <Field label={t('account.newPassword')} error={pwErr.next} hint={t('auth.passwordHint')}><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
        <button className="btn btn-outline">{t('account.changePassword')}</button>
        <p className="muted small">{t('account.since', { d: date(user.createdAt, lang) })}</p>
      </form>
    </div>
  );
}

function Orders() {
  const { t, fmt, lang } = useApp();
  const [list, setList] = useState(null);
  useEffect(() => { get('/api/account/orders').then(setList).catch(() => setList([])); }, []);
  if (!list) return <Spinner />;
  if (!list.length) return <Empty title={t('account.noOrders')} action={<Link to="/catalog" className="btn">{t('home.toCatalog')}</Link>} />;
  return (
    <div className="orders-list">
      {list.map((o) => (
        <details key={o.number} className="order-row">
          <summary>
            <span className="order-no">{o.number}</span>
            <span className="muted">{date(o.createdAt, lang)}</span>
            <span className={`status status-${o.status}`}>{t(`status.${o.status}`)}</span>
            <strong>{fmt(o.total)}</strong>
          </summary>
          <OrderItems items={o.items} />
          <div className="order-foot muted small">{t(`pay.${o.paymentMethod}`)} · {t(`paystatus.${o.paymentStatus}`)} · {o.city}, {o.address}{o.source === 'qr' && ' · QR'}</div>
          {o.paymentMethod === 'transfer' && o.paymentStatus === 'awaiting_transfer' && o.status !== 'cancelled' && (
            <Link to={`/order/${o.number}?k=${o.viewKey}`} className="btn btn-outline btn-sm" data-pay-again="1">{t('transfer.howTo')}</Link>
          )}
        </details>
      ))}
    </div>
  );
}

function Favorites() {
  const { t, favIds } = useApp();
  const [list, setList] = useState(null);
  useEffect(() => { get('/api/account/favorites').then(setList).catch(() => setList([])); }, [favIds.size]);
  if (!list) return <Spinner />;
  if (!list.length) return <Empty title={t('account.noFavorites')} text={t('account.noFavoritesText')} action={<Link to="/catalog" className="btn">{t('home.toCatalog')}</Link>} />;
  return <ProductGrid items={list} />;
}

const emptyAddr = { label: '', recipient: '', phone: '', city: 'Бишкек', street: '', apt: '', isDefault: false };
function Addresses() {
  const { t, toast, errText, user } = useApp();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [errors, setErrors] = useState({});
  const load = () => get('/api/account/addresses').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault(); setErrors({});
    try {
      if (edit.id) await put(`/api/account/addresses/${edit.id}`, edit); else await post('/api/account/addresses', edit);
      setEdit(null); load(); toast(t('toast.saved'), 'ok');
    } catch (e2) { setErrors(e2.details || {}); toast(errText(e2), 'error'); }
  };
  const remove = async (id) => { await del(`/api/account/addresses/${id}`); load(); toast(t('toast.removed')); };
  if (!list) return <Spinner />;
  const s = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <>
      <div className="addr-grid">
        {list.map((a) => (
          <div key={a.id} className="card addr-card">
            <div className="row-between"><strong>{a.label || a.city}</strong>{a.is_default ? <span className="tag">{t('account.default')}</span> : null}</div>
            <p>{a.recipient} · {a.phone}<br />{a.city}, {a.street}{a.apt && `, ${a.apt}`}</p>
            <div className="row-gap">
              <button className="btn btn-sm btn-outline" onClick={() => setEdit({ ...a, isDefault: !!a.is_default })}><IconEdit size={14} /> {t('common.edit')}</button>
              <button className="icon-btn sm" onClick={() => remove(a.id)} aria-label={t('common.delete')}><IconTrash size={16} /></button>
            </div>
          </div>
        ))}
        <button className="card addr-add" onClick={() => setEdit({ ...emptyAddr, recipient: user.name, phone: user.phone || '' })}><IconPlus /> {t('account.addAddress')}</button>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('common.edit') : t('account.addAddress')}>
        {edit && (
          <form onSubmit={save} className="form-grid">
            <Field label={t('account.addrLabel')} hint={t('common.optional')} className="span-2"><input value={edit.label} onChange={s('label')} placeholder={t('account.addrLabelPh')} /></Field>
            <Field label={t('account.recipient')} error={errors.recipient}><input value={edit.recipient} onChange={s('recipient')} /></Field>
            <Field label={t('checkout.phone')} error={errors.phone}><input value={edit.phone} onChange={s('phone')} type="tel" /></Field>
            <Field label={t('checkout.city')} error={errors.city}><input value={edit.city} onChange={s('city')} /></Field>
            <Field label={t('account.street')} error={errors.street}><input value={edit.street} onChange={s('street')} /></Field>
            <Field label={t('account.apt')} hint={t('common.optional')}><input value={edit.apt} onChange={s('apt')} /></Field>
            <label className="check span-2"><input type="checkbox" checked={edit.isDefault} onChange={s('isDefault')} /> <span>{t('account.makeDefault')}</span></label>
            <button className="btn span-2">{t('common.save')}</button>
          </form>
        )}
      </Modal>
    </>
  );
}

function TryOns() {
  const { t, tr, lang, toast } = useApp();
  const [list, setList] = useState(null);
  const load = () => get('/api/account/tryons').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!list) return <Spinner />;
  if (!list.length) return <Empty title={t('account.noTryons')} text={t('account.noTryonsText')} action={<Link to="/tryon" className="btn"><IconSpark size={16} /> {t('nav.tryon')}</Link>} />;
  return (
    <div className="tryon-grid">
      {list.map((r) => (
        <div key={r.id} className="tryon-card">
          <a href={r.image} target="_blank" rel="noreferrer" className="tryon-img"><img src={r.image} alt="" loading="lazy" /><span className="tag">{r.kind === 'ai' ? t('tryon.kindAi') : t('tryon.kindAr')}</span></a>
          <div className="tryon-body">
            {r.product ? <Link to={`/product/${r.product.slug}`}><small>{r.product.brand.name}</small>{tr(r.product.name)}</Link> : <span className="muted">—</span>}
            <span className="muted small">{r.color && tr(r.color.name)} · {date(r.createdAt, lang)}</span>
            <div className="row-gap">
              <a className="btn btn-sm btn-outline" href={r.image} download><IconDownload size={14} /> {t('common.download')}</a>
              <button className="icon-btn sm" onClick={async () => { await del(`/api/account/tryons/${r.id}`); toast(t('toast.removed')); load(); }} aria-label={t('common.delete')}><IconTrash size={16} /></button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
