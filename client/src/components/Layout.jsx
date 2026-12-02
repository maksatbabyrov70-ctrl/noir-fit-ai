import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/store.jsx';
import { Link, navigate, useLocation, useDebounced } from '../lib/router.jsx';
import { get } from '../lib/api.js';
import { IconSearch, IconBag, IconUser, IconHeart, IconMenu, IconClose, IconSpark, IconArrow, IconTrash } from './Icons.jsx';
import { Price, QtyStepper } from './Ui.jsx';
import { sized } from '../lib/format.js';

export function LangSwitch({ compact }) {
  const { lang, setLang, t } = useApp();
  return (
    <div className={`lang-switch ${compact ? 'compact' : ''}`} role="group" aria-label={t('nav.language')}>
      {[['ru', 'RU'], ['ky', 'KG'], ['en', 'EN']].map(([l, label]) => (
        <button key={l} type="button" className={lang === l ? 'active' : ''} onClick={() => setLang(l)} aria-pressed={lang === l} title={t(`lang.${l}`)}>{label}</button>
      ))}
    </div>
  );
}

/** true, если окно шире телефона: подвал на компьютере раскрыт, на телефоне — аккордеон */
export function useWide(query = '(min-width: 761px)') {
  const [wide, setWide] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : true));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    on(); mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return wide;
}

export function Header() {
  const { t, cart, user, setCartOpen, favIds, meta, fmt } = useApp();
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
  const dark = path === '/' && !scrolled && !menu; // на главной шапка прозрачная поверх тёмного первого экрана
  const nav = [
    ['/catalog?gender=women', t('nav.women')],
    ['/catalog?gender=men', t('nav.men')],
    ['/catalog?new=1', t('nav.new')],
    ['/brands', t('nav.brands')],
    ['/catalog', t('nav.catalog')],
  ];
  // условия — те же, что считает корзина на сервере: бесплатная доставка и промокод из базы
  const freeFrom = meta?.delivery?.freeFrom || cart.freeDeliveryFrom || 5000;
  return (
    <>
      <header className={`header ${dark ? 'header-dark' : ''} ${scrolled ? 'scrolled' : ''}`}>
        <p className="promo-bar">
          <span>{t('bar.freeShip', { sum: fmt(freeFrom) })}</span>
          <span className="promo-more">{t('bar.code', { code: 'NOIR10' })}</span>
        </p>
        <div className="header-inner">
          <div className="header-left">
            <button className="icon-btn" onClick={() => setMenu(true)} aria-label={t('nav.menu')}><IconMenu /></button>
            <button className="icon-btn" onClick={() => setSearch(true)} aria-label={t('nav.search')}><IconSearch /></button>
          </div>
          <Link to="/" className="logo" aria-label="NOIR FIT AI">NOIR<span>FIT</span><em>AI</em></Link>
          <nav className="main-nav only-desktop">
            {nav.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
            <Link to="/tryon" className="nav-ai"><IconSpark size={14} /> {t('nav.tryon')}</Link>
          </nav>
          <div className="header-actions">
            <LangSwitch compact />
            <button className="icon-btn only-desktop" onClick={() => setSearch(true)} aria-label={t('nav.search')}><IconSearch /></button>
            <Link to={user ? '/account/favorites' : '/login'} className="icon-btn only-desktop" aria-label={t('nav.favorites')}>
              <IconHeart />{favIds.size > 0 && <span key={favIds.size} className="badge bump">{favIds.size}</span>}
            </Link>
            <Link to={user ? (user.role === 'admin' ? '/account' : '/account') : '/login'} className="icon-btn" aria-label={t('nav.account')}><IconUser /></Link>
            <button className="icon-btn" onClick={() => setCartOpen(true)} aria-label={t('nav.cart')}>
              <IconBag />{cart.count > 0 && <span key={cart.count} className="badge bump">{cart.count}</span>}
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
                <img src={sized(p.image, 72)} alt="" loading="lazy" decoding="async" />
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
                  <Link to={`/product/${it.product.slug}`}><img src={sized(it.image, 96)} alt="" decoding="async" /></Link>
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

function FooterCol({ title, wide, children }) {
  // на компьютере колонка всегда раскрыта, на телефоне раскрывается по нажатию
  return (
    <details className="f-col" open={wide || undefined}>
      <summary onClick={(e) => { if (wide) e.preventDefault(); }}>{title}</summary>
      <div className="f-links">{children}</div>
    </details>
  );
}

export function Footer() {
  const { t, meta, tr, user } = useApp();
  const wide = useWide();
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="f-brand">
          <div className="logo logo-lg">NOIR<span>FIT</span><em>AI</em></div>
          <p className="muted">{t('footer.tagline')}</p>
          <LangSwitch />
        </div>
        <FooterCol title={t('footer.shop')} wide={wide}>
          <Link to="/catalog?gender=women">{t('nav.women')}</Link>
          <Link to="/catalog?gender=men">{t('nav.men')}</Link>
          <Link to="/catalog?new=1">{t('nav.new')}</Link>
          <Link to="/catalog?sale=1">{t('catalog.sale')}</Link>
          <Link to="/brands">{t('nav.brands')}</Link>
        </FooterCol>
        <FooterCol title={t('catalog.categories')} wide={wide}>
          {meta && meta.categories.map((c) => <Link key={c.slug} to={`/catalog?category=${c.slug}`}>{tr(c.name)}</Link>)}
        </FooterCol>
        <FooterCol title={t('footer.service')} wide={wide}>
          <Link to="/tryon">{t('nav.tryon')}</Link>
          <Link to={user ? '/account' : '/login'}>{t('nav.account')}</Link>
          <Link to={user ? '/account/orders' : '/login'}>{t('account.orders')}</Link>
          <Link to="/cart">{t('nav.cart')}</Link>
        </FooterCol>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} NOIR FIT AI</span>
        <span>{t('footer.pay')}</span>
        <span className="muted">{t('footer.disclaimer')}</span>
      </div>
    </footer>
  );
}
