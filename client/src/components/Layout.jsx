import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation, useDebounced } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { IconSearch, IconBag, IconUser, IconHeart, IconMenu, IconClose, IconSpark, IconArrow, IconTrash, IconGlobe, IconCheck } from './Icons.jsx';
import { Price, QtyStepper } from './Ui.jsx';

export function LangSwitch({ compact }) {
  const { lang, setLang, t } = useApp();
  return (
    <div className={`lang-switch ${compact ? 'compact' : ''}`} role="group" aria-label={t('nav.language')}>
      {[['ru', 'RU'], ['ky', 'KG'], ['en', 'EN']].map(([l, label]) => (
        <button key={l} type="button" className={lang === l ? 'active' : ''} onClick={() => setLang(l)} aria-pressed={lang === l} title={t(`lang.${l}`)}>{compact ? label : t(`lang.${l}`)}</button>
      ))}
    </div>
  );
}

const LANG_LABEL = { ru: 'RU', ky: 'KG', en: 'EN' };

/** Переключатель языка в шапке: кнопка с текущим языком и меню с полными названиями */
export function LangMenu() {
  const { lang, setLang, t } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="lang-menu" ref={ref}>
      <button type="button" className="lang-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={`${t('nav.language')}: ${t(`lang.${lang}`)}`}>
        <IconGlobe size={17} /><span>{LANG_LABEL[lang]}</span><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      </button>
      {open && (
        <div className="lang-pop" role="menu">
          <span className="lang-pop-title">{t('nav.language')}</span>
          {['ru', 'ky', 'en'].map((l) => (
            <button key={l} type="button" role="menuitemradio" aria-checked={lang === l} className={lang === l ? 'active' : ''} data-lang={l}
              onClick={() => { setLang(l); setOpen(false); }}>
              <span className="lang-code">{LANG_LABEL[l]}</span><span className="lang-name">{t(`lang.${l}`)}</span>{lang === l && <IconCheck size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { t, cart, user, setCartOpen, favIds } = useApp();
  const { path } = useLocation();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { setMenu(false); setSearch(false); }, [path]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const dark = false;
  const nav = [
    ['/catalog?gender=women', t('nav.women')],
    ['/catalog?gender=men', t('nav.men')],
    ['/catalog?new=1', t('nav.new')],
    ['/brands', t('nav.brands')],
    ['/catalog', t('nav.catalog')],
  ];
  return (
    <>
      <header className={`header ${dark ? 'header-dark' : ''} ${scrolled ? 'scrolled' : ''}`}>
        <div className="header-inner">
          <button className="icon-btn only-mobile" onClick={() => setMenu(true)} aria-label={t('nav.menu')}><IconMenu /></button>
          <Link to="/" className="logo" aria-label="NOIR FIT AI">NOIR<span>FIT</span><em>AI</em></Link>
          <nav className="main-nav only-desktop">
            {nav.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
            <Link to="/tryon" className="nav-ai"><IconSpark size={14} /> {t('nav.tryon')}</Link>
          </nav>
          <div className="header-actions">
            <LangMenu />
            <button className="icon-btn" onClick={() => setSearch(true)} aria-label={t('nav.search')}><IconSearch /></button>
            <Link to={user ? '/account/favorites' : '/login'} className="icon-btn only-desktop" aria-label={t('nav.favorites')}>
              <IconHeart />{favIds.size > 0 && <span className="badge">{favIds.size}</span>}
            </Link>
            <Link to={user ? (user.role === 'admin' ? '/account' : '/account') : '/login'} className="icon-btn" aria-label={t('nav.account')}><IconUser /></Link>
            <button className="icon-btn" onClick={() => setCartOpen(true)} aria-label={t('nav.cart')}>
              <IconBag />{cart.count > 0 && <span className="badge">{cart.count}</span>}
            </button>
          </div>
        </div>
      </header>
      {menu && createPortal(
        <div className="drawer-backdrop" onClick={() => setMenu(false)}>
          <aside className="drawer drawer-left" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <span className="logo">NOIR<span>FIT</span><em>AI</em></span>
              <button className="icon-btn" onClick={() => setMenu(false)} aria-label={t('common.close')}><IconClose /></button>
            </div>
            <nav className="drawer-nav">
              {nav.map(([to, label]) => <Link key={to} to={to}>{label}<IconArrow size={16} /></Link>)}
              <Link to="/tryon" className="nav-ai">{t('nav.tryon')}<IconSpark size={16} /></Link>
              <Link to={user ? '/account/favorites' : '/login'}>{t('nav.favorites')}<IconHeart size={16} /></Link>
              <Link to={user ? '/account' : '/login'}>{user ? t('nav.account') : t('auth.login')}<IconUser size={16} /></Link>
              {user && user.role === 'admin' && <Link to="/admin">{t('nav.admin')}<IconArrow size={16} /></Link>}
            </nav>
            <div className="drawer-foot"><span className="muted">{t('nav.language')}</span><LangSwitch /></div>
          </aside>
        </div>, document.body)}
      {search && <SearchOverlay onClose={() => setSearch(false)} />}
      <CartDrawer />
    </>
  );
}

function SearchOverlay({ onClose }) {
  const { t, tr, meta } = useApp();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [res, setRes] = useState(null);
  const inp = useRef(null);
  useEffect(() => { inp.current?.focus(); document.body.classList.add('no-scroll'); return () => document.body.classList.remove('no-scroll'); }, []);
  useEffect(() => {
    if (!dq.trim()) { setRes(null); return; }
    const ac = new AbortController();
    get(`/api/products?q=${encodeURIComponent(dq)}&limit=6`, { signal: ac.signal }).then(setRes).catch(() => {});
    return () => ac.abort();
  }, [dq]);
  const low = dq.trim().toLowerCase();
  const brands = low && meta ? meta.brands.filter((b) => b.name.toLowerCase().includes(low)).slice(0, 4) : [];
  const cats = low && meta ? meta.categories.filter((c) => Object.values(c.name).some((n) => n.toLowerCase().includes(low))).slice(0, 4) : [];
  const submit = (e) => { e.preventDefault(); if (q.trim()) { navigate(`/catalog?q=${encodeURIComponent(q.trim())}`); onClose(); } };
  return createPortal(
    <div className="search-overlay" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="search-inner">
        <form onSubmit={submit} className="search-form">
          <IconSearch size={22} />
          <input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><IconClose /></button>
        </form>
        {!dq && meta && (
          <div className="search-suggest">
            <span className="eyebrow">{t('search.popularBrands')}</span>
            <div className="chips">{meta.brands.slice(0, 8).map((b) => <Link key={b.slug} className="chip" to={`/brands/${b.slug}`} onClick={onClose}>{b.name}</Link>)}</div>
          </div>
        )}
        {(brands.length > 0 || cats.length > 0) && (
          <div className="search-suggest">
            {brands.length > 0 && <><span className="eyebrow">{t('nav.brands')}</span><div className="chips">{brands.map((b) => <Link key={b.slug} className="chip" to={`/brands/${b.slug}`} onClick={onClose}>{b.name}</Link>)}</div></>}
            {cats.length > 0 && <><span className="eyebrow">{t('catalog.categories')}</span><div className="chips">{cats.map((c) => <Link key={c.slug} className="chip" to={`/catalog?category=${c.slug}`} onClick={onClose}>{tr(c.name)}</Link>)}</div></>}
          </div>
        )}
        {res && (
          <div className="search-results">
            {res.items.length === 0 && <p className="muted">{t('search.nothing')}</p>}
            {res.items.map((p) => (
              <Link key={p.id} to={`/product/${p.slug}`} className="search-item" onClick={onClose}>
                <img src={p.image} alt="" />
                <span><small>{p.brand.name}</small>{tr(p.name)}</span>
                <Price price={p.price} oldPrice={p.oldPrice} />
              </Link>
            ))}
            {res.total > res.items.length && <button className="btn btn-ghost" onClick={submit}>{t('search.all', { n: res.total })} <IconArrow size={16} /></button>}
          </div>
        )}
      </div>
    </div>, document.body);
}

function CartDrawer() {
  const { t, tr, cart, cartOpen, setCartOpen, updateItem, removeItem, fmt } = useApp();
  const { path } = useLocation();
  useEffect(() => setCartOpen(false), [path]);
  if (!cartOpen) return null;
  return createPortal(
    <div className="drawer-backdrop" onClick={() => setCartOpen(false)}>
      <aside className="drawer drawer-right" onClick={(e) => e.stopPropagation()} aria-label={t('nav.cart')}>
        <div className="drawer-head">
          <h3>{t('cart.title')} <span className="muted">({cart.count})</span></h3>
          <button className="icon-btn" onClick={() => setCartOpen(false)} aria-label={t('common.close')}><IconClose /></button>
        </div>
        {cart.items.length === 0 ? (
          <div className="drawer-empty"><p>{t('cart.empty')}</p><Link to="/catalog" className="btn">{t('home.toCatalog')}</Link></div>
        ) : (
          <>
            <div className="mini-cart">
              {cart.items.map((it) => (
                <div key={it.id} className="mini-item">
                  <Link to={`/product/${it.product.slug}`}><img src={it.image} alt="" /></Link>
                  <div>
                    <small>{it.product.brand.name}</small>
                    <Link to={`/product/${it.product.slug}`} className="mini-title">{tr(it.product.name)}</Link>
                    <span className="muted">{tr(it.color.name)} · {it.size}</span>
                    <div className="mini-row">
                      <QtyStepper value={it.qty} max={Math.min(20, it.stock)} onChange={(q) => updateItem(it.id, { qty: q })} />
                      <span>{fmt(it.lineTotal)}</span>
                      <button className="icon-btn sm" onClick={() => removeItem(it.id)} aria-label={t('cart.remove')}><IconTrash size={16} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="drawer-foot col">
              <div className="row-between"><span>{t('cart.subtotal')}</span><strong>{fmt(cart.subtotal)}</strong></div>
              {cart.discount > 0 && <div className="row-between muted"><span>{t('cart.discount')}</span><span>−{fmt(cart.discount)}</span></div>}
              <Link to="/cart" className="btn btn-outline btn-block">{t('cart.open')}</Link>
              <Link to="/checkout" className="btn btn-block">{t('cart.checkout')}</Link>
            </div>
          </>
        )}
      </aside>
    </div>, document.body);
}

export function Footer() {
  const { t, meta, tr } = useApp();
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <div className="logo logo-lg">NOIR<span>FIT</span><em>AI</em></div>
          <p className="muted">{t('footer.tagline')}</p>
          <LangSwitch />
        </div>
        <div>
          <h4>{t('footer.shop')}</h4>
          <Link to="/catalog?gender=women">{t('nav.women')}</Link>
          <Link to="/catalog?gender=men">{t('nav.men')}</Link>
          <Link to="/catalog?new=1">{t('nav.new')}</Link>
          <Link to="/catalog?sale=1">{t('catalog.sale')}</Link>
        </div>
        <div>
          <h4>{t('catalog.categories')}</h4>
          {meta && meta.categories.slice(0, 6).map((c) => <Link key={c.slug} to={`/catalog?category=${c.slug}`}>{tr(c.name)}</Link>)}
        </div>
        <div>
          <h4>{t('footer.service')}</h4>
          <Link to="/tryon">{t('nav.tryon')}</Link>
          <Link to="/brands">{t('nav.brands')}</Link>
          <Link to="/account">{t('nav.account')}</Link>
          <Link to="/cart">{t('nav.cart')}</Link>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} NOIR FIT AI</span>
        <span className="muted">{t('footer.disclaimer')}</span>
      </div>
    </footer>
  );
}
