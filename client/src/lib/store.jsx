import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, patch, del } from './api.js';
import { dictionaries } from '../i18n/index.js';
import { LANGS, pick, money } from './format.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function pluralPick(forms, n, lang) {
  const a = Math.abs(n);
  if (lang === 'ru') {
    const i = a % 10 === 1 && a % 100 !== 11 ? 0 : a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14) ? 1 : 2;
    return forms[Math.min(i, forms.length - 1)];
  }
  if (lang === 'en') return forms[a === 1 ? 0 : Math.min(1, forms.length - 1)];
  return forms[forms.length - 1]; // в кыргызском существительное после числа не меняется
}

function initialLang() {
  try {
    const s = localStorage.getItem('noir_lang');
    if (LANGS.includes(s)) return s;
  } catch { /* storage недоступен */ }
  const n = (navigator.language || 'ru').slice(0, 2);
  return n === 'ky' ? 'ky' : n === 'en' ? 'en' : 'ru';
}

export function AppProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);
  const [meta, setMeta] = useState(null);
  const [user, setUser] = useState(undefined); // undefined = ещё загружается
  const [cart, setCart] = useState({ items: [], count: 0, subtotal: 0, discount: 0, delivery: 0, total: 0 });
  const [favIds, setFavIds] = useState(new Set());
  const [toasts, setToasts] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const tid = useRef(0);

  const dict = dictionaries[lang];
  const t = useCallback((key, vars) => {
    let s = dict[key] ?? dictionaries.ru[key] ?? key;
    // формы множественного числа: «{n} товар|{n} товара|{n} товаров» (ru), «{n} item|{n} items» (en)
    if (vars && vars.n !== undefined && s.includes('|')) s = pluralPick(s.split('|'), Number(vars.n), lang);
    if (vars) Object.entries(vars).forEach(([k, v]) => { s = s.split(`{${k}}`).join(String(v)); });
    return s;
  }, [dict, lang]);
  const tr = useCallback((obj) => pick(obj, lang), [lang]);
  const fmt = useCallback((n) => money(n, lang), [lang]);
  const errText = useCallback((e) => {
    const code = e?.code || e;
    return dict[`err.${code}`] || dictionaries.ru[`err.${code}`] || dict['err.SERVER_ERROR'];
  }, [dict]);

  const setLang = (l) => {
    if (!LANGS.includes(l)) return;
    setLangState(l);
    try { localStorage.setItem('noir_lang', l); } catch { /* ignore */ }
  };
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const toast = useCallback((text, kind = 'info') => {
    const id = ++tid.current;
    setToasts((x) => [...x, { id, text, kind }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 3800);
  }, []);

  const refreshCart = useCallback(() => get('/api/cart').then(setCart).catch(() => {}), []);
  const refreshUser = useCallback(() => get('/api/auth/me').then((d) => setUser(d.user)).catch(() => setUser(null)), []);
  const refreshFavs = useCallback(() => get('/api/account/favorite-ids').then((ids) => setFavIds(new Set(ids))).catch(() => {}), []);
  const refreshMeta = useCallback(() => get('/api/meta').then(setMeta).catch(() => {}), []);

  useEffect(() => { refreshMeta(); refreshUser(); refreshCart(); }, []);
  useEffect(() => { if (user) refreshFavs(); else setFavIds(new Set()); }, [user]);

  const addToCart = async (variantId, qty = 1, { silent } = {}) => {
    try {
      const c = await post('/api/cart/items', { variantId, qty });
      setCart(c);
      if (!silent) { toast(t('toast.added'), 'ok'); setCartOpen(true); }
      return true;
    } catch (e) { toast(errText(e), 'error'); return false; }
  };
  const updateItem = async (id, data) => {
    try { setCart(await patch(`/api/cart/items/${id}`, data)); return true; } catch (e) { toast(errText(e), 'error'); return false; }
  };
  const removeItem = async (id) => {
    try { setCart(await del(`/api/cart/items/${id}`)); toast(t('toast.removed')); } catch (e) { toast(errText(e), 'error'); }
  };
  const toggleFav = async (productId) => {
    if (!user) { toast(t('toast.loginForFav')); return null; }
    try {
      const r = await post(`/api/account/favorites/${productId}`);
      setFavIds((s) => { const n = new Set(s); r.favorite ? n.add(productId) : n.delete(productId); return n; });
      toast(r.favorite ? t('toast.favAdded') : t('toast.favRemoved'), 'ok');
      return r.favorite;
    } catch (e) { toast(errText(e), 'error'); return null; }
  };
  const login = async (email, password) => {
    const r = await post('/api/auth/login', { email, password });
    setUser(r.user);
    if (r.user.lang && LANGS.includes(r.user.lang)) setLang(r.user.lang);
    refreshCart();
    return r.user;
  };
  const register = async (data) => {
    const r = await post('/api/auth/register', { ...data, lang });
    setUser(r.user); refreshCart();
    return r.user;
  };
  const logout = async () => {
    await post('/api/auth/logout').catch(() => {});
    setUser(null); refreshCart();
    toast(t('toast.loggedOut'));
  };

  const value = useMemo(() => ({
    lang, setLang, t, tr, fmt, errText, meta, refreshMeta, user, setUser, refreshUser,
    cart, setCart, refreshCart, addToCart, updateItem, removeItem, cartOpen, setCartOpen,
    favIds, toggleFav, toast, toasts, login, register, logout,
  }), [lang, t, tr, fmt, errText, meta, user, cart, favIds, toasts, cartOpen]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
