/**
 * Демо-бэкенд NOIR FIT AI, работающий прямо в браузере.
 * Повторяет API настоящего сервера (server/routes/*), хранит данные в localStorage.
 * Используется только в однофайловой демо-версии (артефакт без сервера).
 */
import seed from '../../../server/seed-data.js';
import garments from '../../../server/lib/garments.js';
import qr from '../../../server/lib/qr.js';
import transfer from '../../../server/lib/transfer.js';

/** Доставка — как на сервере (server/services.js): 250 сом, бесплатно от 5 000 сом */
const DELIVERY_PRICE = 250;
const FREE_DELIVERY_FROM = 5000;

const KEY = 'noir_demo_db_v4_c' + seed.CATALOG_VERSION + '_' + ((typeof window !== 'undefined' && window.__NOIR_PHOTOS_SIG) || '0'); // новый каталог — новая база
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const slugify = (s) => String(s).toLowerCase().replace(/'/g, '').replace(/&/g, '-and-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rnd = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[b % 57]).join('');
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return 'h' + (h >>> 0).toString(36); };
class E extends Error { constructor(status, code, details) { super(code); this.status = status; this.code = code; this.details = details; } }
const fail = (s, c, d) => { throw new E(s, c, d); };
const tri = (o, max = 200) => ({ ru: String(o?.ru || '').trim().slice(0, max), ky: String(o?.ky || '').trim().slice(0, max), en: String(o?.en || '').trim().slice(0, max) });
const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
const PHONE_RE = /^\+?[0-9\s()-]{9,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ---------- медиа ---------- */
const mediaCache = new Map();
const svgUri = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
export function mediaUrl(u) {
  if (!u || typeof u !== 'string') return u;
  if (mediaCache.has(u)) return mediaCache.get(u);
  let out = u;
  let m = /^\/media\/garment\/([a-z]+)\/([0-9a-fA-F]{6})\.svg(?:\?view=(\w+))?/.exec(u);
  if (m) out = svgUri(garments.garmentSvg({ type: m[1], hex: m[2], view: m[3] || 'front' }));
  m = /^\/media\/brand\/([\w-]+)\.svg/.exec(u);
  if (m) { const b = db.brands.find((x) => x.slug === m[1]); out = svgUri(garments.brandMarkSvg(b ? b.name : m[1], b ? b.accent : '#fff')); }
  m = /^\/api\/qr\/product\/([\w-]+)/.exec(u);
  if (m) out = svgUri(qr.toSvg(`${base()}#product-${m[1]}`));
  mediaCache.set(u, out);
  return out;
}
const base = () => { try { return window.location.href.split('#')[0]; } catch { return 'https://noir-fit-ai.demo/'; } };

/* ---------- база ---------- */
let db;
const RESULTS_MAX = 12; // столько последних примерок хранит демо-версия: у браузера около 5 МБ на сайт
const storageWorks = () => { try { localStorage.setItem(KEY + '_probe', '1'); localStorage.removeItem(KEY + '_probe'); return true; } catch { return false; } };

/* Картинки сохранённых примерок лежат отдельно от базы — каждая под своим ключом. Иначе любое действие в магазине
 * (корзина, выбор размера, событие примерки) заново записывало бы в хранилище все примерки целиком — мегабайты,
 * и телефон заметно «залипал», а при переполнении переставало сохраняться вообще всё. */
const imgKey = (id) => `${KEY}_r${id}`;
const memImages = new Map(); // хранилище недоступно или переполнено — картинка живёт до закрытия вкладки
function resultImage(r) {
  if (r.image) return r.image;
  if (memImages.has(r.id)) return memImages.get(r.id);
  try { return localStorage.getItem(imgKey(r.id)) || ''; } catch { return ''; }
}
function dropImage(id) { memImages.delete(id); try { localStorage.removeItem(imgKey(id)); } catch { /* ignore */ } }
/** Убирает самую старую примерку (запись и картинку), кроме keepId. false — убирать нечего. */
function evictOldest(keepId = null) {
  const i = db.results ? db.results.findIndex((r) => r.id !== keepId) : -1;
  if (i < 0) return false;
  dropImage(db.results[i].id); db.results.splice(i, 1);
  return true;
}
function putImage(id, data) {
  for (let i = 0; i <= RESULTS_MAX + 1; i++) {
    try { localStorage.setItem(imgKey(id), data); memImages.delete(id); return true; } catch {
      if (!storageWorks() || !evictOldest(id)) break; // место кончилось — вытесняем самую старую примерку
    }
  }
  memImages.set(id, data);
  return false;
}
/**
 * Сохраняет базу в браузере. Если место кончилось, убирает самую старую примерку и пробует снова:
 * корзина, заказы и вход не должны теряться из-за картинок. Хранилище недоступно совсем (частный режим,
 * запрет) — работаем в памяти, ничего не удаляя.
 */
function save() {
  for (let i = 0; i <= RESULTS_MAX + 1; i++) {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch {
      if (!storageWorks() || !evictOldest()) return false;
    }
  }
  return false;
}
/** Порядок в хранилище: базы прежних версий каталога и картинки удалённых примерок только занимают место */
function tidyStorage() {
  try {
    const mine = new Set((db.results || []).map((r) => imgKey(r.id)));
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (!k.startsWith('noir_demo_db')) continue;
      if (k === KEY || mine.has(k)) continue;
      drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}
/** Прежний формат: картинки примерок лежали внутри базы. Выносим их по отдельным ключам. */
function migrateResults() {
  const inline = (db.results || []).filter((r) => r.image);
  if (!inline.length) return;
  const data = inline.map((r) => { const d = r.image; delete r.image; return [r.id, d]; });
  save(); // база без картинок — место освободилось
  data.forEach(([id, d]) => { if (db.results.some((r) => r.id === id)) putImage(id, d); });
  save();
}
/** Копия примерки для хранения: не больше 1024 px по длинной стороне, JPEG. Результат на экране остаётся в полном размере. */
async function compactImage(dataUrl, max = 1024, q = 0.82) {
  if (typeof document === 'undefined' || dataUrl.length < 200000) return dataUrl;
  try {
    const img = await new Promise((res, rej) => { const el = new Image(); el.onload = () => res(el); el.onerror = rej; el.src = dataUrl; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/jpeg', q);
    return out.length < dataUrl.length ? out : dataUrl;
  } catch { return dataUrl; }
}
const DEMO_ACCOUNTS = { customer: ['demo@noirfit.kg', 'demo12345'], admin: ['admin@noirfit.kg', 'NoirAdmin2026'] };
function fresh() {
  const d = { seq: 1, users: [], brands: [], categories: [], products: [], images: [], favorites: [], addresses: [], cart: { items: [], promo: null, userId: null }, promos: [], orders: [], sessions: [], results: [], userId: null };
  const id = () => d.seq++;
  seed.BRANDS.forEach((b) => d.brands.push({ id: id(), slug: b.slug, name: b.name, country: b.country, founded: b.founded, description: { ru: b.d[0], ky: b.d[1], en: b.d[2] }, logo_url: null, accent: b.accent, active: true }));
  seed.CATEGORIES.forEach((c, i) => d.categories.push({ id: id(), slug: c[0], name: { ru: c[1], ky: c[2], en: c[3] }, sort: i }));
  let k = 0;
  seed.PRODUCTS.forEach((p) => {
    const pid = id();
    const prod = { id: pid, slug: slugify(p.en), brandId: d.brands.find((b) => b.slug === p.brand).id, categoryId: d.categories.find((c) => c.slug === p.cat).id, gender: p.gender, type: p.type, name: { ru: p.ru, ky: p.ky, en: p.en }, description: seed.describe([p.en, p.ru, p.ky], p.mat), price: p.price, oldPrice: p.old || null, popularity: p.pop, isNew: !!p.isNew, active: true, createdAt: now(), colors: [] };
    const own = (typeof window !== 'undefined' && window.__NOIR_PHOTOS && window.__NOIR_PHOTOS[slugify(p.en)]) || [];
    p.colors.filter(([, photo], i) => photo || (p.own && i === 0)).forEach(([code, photo], ci) => {
      const [hex, cru, cky, cen] = seed.COLORS[code];
      const color = { id: id(), code, hex, name: { ru: cru, ky: cky, en: cen }, sort: ci, variants: [] };
      seed.SIZES[p.sizes].forEach((s, i) => color.variants.push({ id: id(), size: s, stock: (k++ * 7 + i * 3) % 11 === 0 ? 0 : 3 + ((k + i) % 9), sku: `NF-${pid}-${code}-${s}`.toUpperCase().replace(/\s+/g, '') }));
      prod.colors.push(color);
      if (ci === 0 && own.length) {
        // официальные фото из папки photos/ (встроены при сборке демо)
        own.forEach((ph, i) => d.images.push({ id: id(), productId: pid, colorId: color.id, url: ph.url, kind: ph.ar ? 'cutout' : 'upload', sort: i - 10, verified: true, credit: { source: 'official', match: 'exact' } }));
      } else if (!photo) {
        ['front', 'detail'].forEach((v, s) => d.images.push({ id: id(), productId: pid, colorId: color.id, url: `/media/garment/${p.type}/${hex}.svg?view=${v}`, kind: 'generated', sort: s, verified: true }));
      } else {
        d.images.push({ id: id(), productId: pid, colorId: color.id, url: seed.pexelsImage(photo.id, `/media/garment/${p.type}/${hex}.svg?view=front`), kind: 'photo', sort: -1, verified: true, credit: { source: 'Pexels', author: photo.author || '', page: seed.pexelsPage(photo.id), match: photo.match } });
      }
    });
    d.products.push(prod);
  });
  seed.PROMOS.forEach((p) => d.promos.push({ code: p.code, kind: p.kind, value: p.value, min_total: p.min_total, active: 1, expires_at: null, uses: 0, max_uses: null }));
  d.users.push({ id: id(), email: DEMO_ACCOUNTS.admin[0], pass: hash(DEMO_ACCOUNTS.admin[1]), name: 'Administrator', phone: '', role: 'admin', lang: 'ru', created_at: now() });
  d.users.push({ id: id(), email: DEMO_ACCOUNTS.customer[0], pass: hash(DEMO_ACCOUNTS.customer[1]), name: 'Demo Customer', phone: '+996 700 000 000', role: 'customer', lang: 'ru', created_at: now() });
  return d;
}
function load() {
  try {
    const s = localStorage.getItem(KEY);
    if (s) {
      db = JSON.parse(s);
      // давно закрытые сессии примерки только раздувают базу (каждое сохранение записывает её целиком)
      const day = Date.now() - 24 * 3600 * 1000;
      const live = new Set((db.results || []).map((r) => r.sessionId));
      db.sessions = (db.sessions || []).filter((x) => x.expires > day || live.has(x.id)).slice(-40);
      migrateResults(); tidyStorage();
      return;
    }
  } catch { /* ignore */ }
  db = fresh(); tidyStorage(); save();
}
const nextId = () => db.seq++;
const me = () => db.users.find((u) => u.id === db.userId) || null;
const publicUser = (u) => u && { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, lang: u.lang, createdAt: u.created_at };

/* ---------- каталог ---------- */
function shape(p, { unverified = false } = {}) {
  const b = db.brands.find((x) => x.id === p.brandId) || {};
  const c = db.categories.find((x) => x.id === p.categoryId) || {};
  const imgs = db.images.filter((i) => i.productId === p.id && (unverified || i.verified)).sort((a, z) => a.sort - z.sort || a.id - z.id);
  const cols = [...p.colors].sort((a, z) => a.sort - z.sort).map((col) => ({
    id: col.id, code: col.code, hex: '#' + col.hex, name: col.name,
    images: imgs.filter((i) => i.colorId === col.id).map((i) => ({ id: i.id, url: mediaUrl(i.url), kind: i.kind, credit: i.credit || null })),
    variants: col.variants.map((v) => ({ ...v })),
  }));
  const variants = p.colors.flatMap((x) => x.variants);
  const first = cols[0];
  return {
    id: p.id, slug: p.slug, name: p.name, description: p.description, brand: { slug: b.slug, name: b.name }, category: { slug: c.slug, name: c.name },
    gender: p.gender, type: p.type, price: p.price, oldPrice: p.oldPrice || null, popularity: p.popularity, isNew: !!p.isNew, active: !!p.active, createdAt: p.createdAt,
    colors: cols, sizes: [...new Set(variants.map((v) => v.size))], stock: variants.reduce((s, v) => s + v.stock, 0),
    availableSizes: [...new Set(variants.filter((v) => v.stock > 0).map((v) => v.size))],
    image: first?.images[0]?.url || null, image2: first?.images[1]?.url || null,
  };
}
function catalog({ all = false } = {}) {
  return db.products.filter((p) => all || (p.active && db.brands.find((b) => b.id === p.brandId)?.active)).map((p) => shape(p, { unverified: all }));
}
function card(p) {
  const { description, ...rest } = p;
  void description;
  return { ...rest, colors: p.colors.map((c) => ({ id: c.id, code: c.code, hex: c.hex, name: c.name, image: c.images[0]?.url || null, image2: c.images[1]?.url || null, variants: c.variants.map((v) => ({ id: v.id, size: v.size, stock: v.stock })) })) };
}
const csv = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);
const num = (v) => (v === undefined || v === '' || v === null || isNaN(Number(v)) ? null : Number(v));
function search(all, q) {
  const f = { q: String(q.q || '').trim().toLowerCase(), brands: csv(q.brand), cats: csv(q.category), colors: csv(q.color), sizes: csv(q.size), gender: q.gender, min: num(q.min), max: num(q.max) };
  let items = all.filter((p) => {
    if (f.q) {
      const hay = [p.name.ru, p.name.ky, p.name.en, p.brand.name, p.brand.slug, p.category.slug, p.category.name.ru, p.category.name.ky, p.category.name.en].join(' ').toLowerCase();
      if (!f.q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.brands.length && !f.brands.includes(p.brand.slug)) return false;
    if (f.cats.length && !f.cats.includes(p.category.slug)) return false;
    if (f.gender === 'men' && !['men', 'unisex'].includes(p.gender)) return false;
    if (f.gender === 'women' && !['women', 'unisex'].includes(p.gender)) return false;
    if (f.colors.length && !p.colors.some((c) => f.colors.includes(c.code))) return false;
    if (f.sizes.length && !p.availableSizes.some((s) => f.sizes.includes(s))) return false;
    if (f.min != null && p.price < f.min) return false;
    if (f.max != null && p.price > f.max) return false;
    if (q.new === '1' && !p.isNew) return false;
    if (q.sale === '1' && !p.oldPrice) return false;
    return true;
  });
  const sorters = { popular: (a, b) => b.popularity - a.popularity, new: (a, b) => (b.isNew - a.isNew) || b.id - a.id, price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price };
  items.sort(sorters[q.sort] || sorters.popular);
  // «Женщинам»/«Мужчинам»: сначала вещи именно для них, унисекс (кеды и т. п.) — после
  if ((f.gender === 'men' || f.gender === 'women') && !String(q.sort || '').startsWith('price')) items.sort((a, b) => (b.gender === f.gender) - (a.gender === f.gender));
  const total = items.length, limit = Math.min(60, Math.max(1, num(q.limit) || 24)), page = Math.max(1, num(q.page) || 1);
  items = items.slice((page - 1) * limit, page * limit);
  return { items: items.map(card), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}
const product = (key, opts) => { const p = db.products.find((x) => x.slug === key || String(x.id) === String(key)); return p && (opts?.all || p.active) ? shape(p, { unverified: opts?.all }) : null; };
const findVariant = (vid) => { for (const p of db.products) for (const c of p.colors) { const v = c.variants.find((x) => x.id === Number(vid)); if (v) return { p, c, v }; } return null; };

/* ---------- корзина ---------- */
function validPromo(code) {
  const p = db.promos.find((x) => x.code === String(code || '').trim().toUpperCase() && x.active);
  if (!p) return null;
  if (p.expires_at && new Date(p.expires_at) < new Date()) return null;
  if (p.max_uses != null && p.uses >= p.max_uses) return null;
  return p;
}
function totals(subtotal, promo) {
  let discount = 0, delivery = subtotal > 0 ? DELIVERY_PRICE : 0, promoError = null;
  if (promo) {
    if (subtotal < promo.min_total) promoError = 'PROMO_MIN_TOTAL';
    else if (promo.kind === 'percent') discount = Math.round((subtotal * promo.value) / 100);
    else if (promo.kind === 'fixed') discount = Math.min(promo.value, subtotal);
  }
  const after = subtotal - discount;
  if (after >= FREE_DELIVERY_FROM || (promo && !promoError && promo.kind === 'shipping') || subtotal === 0) delivery = 0;
  return { subtotal, discount, delivery, total: after + delivery, promoError, freeDeliveryFrom: FREE_DELIVERY_FROM };
}
function cartView() {
  const items = [];
  db.cart.items.forEach((ci) => {
    const f = findVariant(ci.variantId);
    if (!f || !f.p.active) return;
    const p = shape(f.p);
    const color = p.colors.find((c) => c.id === f.c.id);
    items.push({ id: ci.id, qty: ci.qty, variantId: f.v.id, size: f.v.size, stock: f.v.stock,
      product: { id: p.id, slug: p.slug, name: p.name, brand: p.brand, price: p.price, oldPrice: p.oldPrice, type: p.type, colors: p.colors.map((c) => ({ id: c.id, code: c.code, hex: c.hex, name: c.name, variants: c.variants })) },
      color: { id: color.id, code: color.code, hex: color.hex, name: color.name }, image: color.images[0]?.url || p.image, lineTotal: p.price * ci.qty });
  });
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const promo = db.cart.promo ? validPromo(db.cart.promo) : null;
  const t = totals(subtotal, promo);
  return { id: 'demo', items, count: items.reduce((s, i) => s + i.qty, 0), promo: promo ? { code: promo.code, kind: promo.kind, value: promo.value, minTotal: promo.min_total, error: t.promoError } : null, ...t };
}
function addToCart(vid, qty = 1) {
  const f = findVariant(vid);
  if (!f || !f.p.active) fail(404, 'VARIANT_NOT_FOUND');
  qty = Math.max(1, Math.min(20, Number(qty) || 1));
  const cur = db.cart.items.find((i) => i.variantId === f.v.id);
  const next = (cur ? cur.qty : 0) + qty;
  if (next > f.v.stock) fail(409, f.v.stock > 0 ? 'NOT_ENOUGH_STOCK' : 'OUT_OF_STOCK');
  if (cur) cur.qty = next; else db.cart.items.push({ id: nextId(), variantId: f.v.id, qty: next });
}

/* ---------- оплата переводом по QR: реквизиты продавца (как на сервере, см. server/lib/transfer.js) ---------- */
// пока администратор в этом браузере ничего не менял — реквизиты из seed-data.js
const payTransfer = () => transfer.parse(db.payTransfer === undefined ? null : db.payTransfer, seed.PAY_TRANSFER);

/* ---------- заказы ---------- */
const orderPublic = (o) => ({ number: o.number, viewKey: o.view_key, status: o.status, paymentMethod: o.payment_method, paymentStatus: o.payment_status, name: o.name, phone: o.phone, email: o.email, city: o.city, address: o.address, comment: o.comment, subtotal: o.subtotal, discount: o.discount, delivery: o.delivery, total: o.total, promoCode: o.promo_code, source: o.source, createdAt: o.created_at, items: o.items });
function orderNumber() {
  const dt = new Date();
  const ymd = `${String(dt.getFullYear()).slice(2)}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
  for (;;) { const n = `NF-${ymd}-${rnd(5).toUpperCase().replace(/[^A-Z0-9]/g, '7')}`; if (!db.orders.some((o) => o.number === n)) return n; }
}

/* ---------- маршруты ---------- */
const routes = [];
const on = (method, pattern, fn) => {
  const keys = [];
  routes.push({ method, keys, fn, re: new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$') });
};
const needUser = () => { if (!me()) fail(401, 'AUTH_REQUIRED'); return me(); };
const needAdmin = () => { const u = needUser(); if (u.role !== 'admin') fail(403, 'FORBIDDEN'); return u; };

on('GET', '/api/meta', () => {
  const all = catalog();
  const colorMap = {};
  all.forEach((p) => p.colors.forEach((c) => { colorMap[c.code] ||= { code: c.code, hex: c.hex, name: c.name }; }));
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36', '38', '39', '40', '41', '42', '43', '44', '45', 'ONE SIZE'];
  const rank = (s) => (order.includes(s) ? order.indexOf(s) : 100);
  const prices = all.map((p) => p.price);
  return {
    brands: db.brands.filter((b) => b.active).sort((a, b) => a.name.localeCompare(b.name)).map((b) => ({ slug: b.slug, name: b.name, logo: b.logo_url, country: b.country, count: all.filter((p) => p.brand.slug === b.slug).length })),
    categories: [...db.categories].sort((a, b) => a.sort - b.sort).map((c) => ({ slug: c.slug, name: c.name, count: all.filter((p) => p.category.slug === c.slug).length })),
    colors: Object.values(colorMap), sizes: [...new Set(all.flatMap((p) => p.sizes))].sort((a, b) => rank(a) - rank(b)),
    priceRange: { min: Math.min(...prices, 0), max: Math.max(...prices, 0) },
    features: { ai: false, onlinePayment: false, paymentProvider: null, demo: true, transfer: payTransfer().enabled }, publicUrl: base(),
    transfer: transfer.publicView(payTransfer()),
    delivery: { price: DELIVERY_PRICE, freeFrom: FREE_DELIVERY_FROM },
  };
});
on('GET', '/api/products', (q) => search(catalog(), q));
on('GET', '/api/products/:slug', (q, b, p) => {
  const pr = product(p.slug);
  if (!pr) fail(404, 'PRODUCT_NOT_FOUND');
  const related = catalog().filter((x) => x.id !== pr.id && (x.category.slug === pr.category.slug || x.brand.slug === pr.brand.slug)).sort((a, z) => z.popularity - a.popularity).slice(0, 8).map(card);
  return { product: pr, related, favorite: !!(me() && db.favorites.some((f) => f.userId === db.userId && f.productId === pr.id)) };
});
on('GET', '/api/brands', () => db.brands.filter((b) => b.active).sort((a, z) => a.name.localeCompare(z.name)).map((b) => {
  const items = catalog().filter((p) => p.brand.slug === b.slug);
  return { slug: b.slug, name: b.name, country: b.country, founded: b.founded, description: b.description, logo: b.logo_url, accent: b.accent, count: items.length, cover: items[0]?.image || null };
}));
on('GET', '/api/brands/:slug', (q, body, p) => {
  const b = db.brands.find((x) => x.slug === p.slug && x.active);
  if (!b) fail(404, 'BRAND_NOT_FOUND');
  return { brand: { slug: b.slug, name: b.name, country: b.country, founded: b.founded, description: b.description, logo: b.logo_url, accent: b.accent }, ...search(catalog(), { ...q, brand: b.slug, limit: 60 }) };
});
on('GET', '/api/qr/product/:slug', (q, b, p) => {
  const pr = product(p.slug);
  if (!pr) fail(404, 'PRODUCT_NOT_FOUND');
  const url = `${base()}#product-${pr.slug}`;
  return { url, svg: qr.toSvg(url) };
});

/* авторизация и кабинет */
on('POST', '/api/auth/register', (q, b) => {
  const email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim(), phone = String(b.phone || '').trim();
  const errors = {};
  if (name.length < 2) errors.name = 'REQUIRED';
  if (!EMAIL_RE.test(email)) errors.email = 'INVALID_EMAIL';
  if (String(b.password || '').length < 8) errors.password = 'PASSWORD_SHORT';
  if (phone && !PHONE_RE.test(phone)) errors.phone = 'INVALID_PHONE';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  if (db.users.some((u) => u.email === email)) fail(409, 'EMAIL_TAKEN', { email: 'EMAIL_TAKEN' });
  const u = { id: nextId(), email, pass: hash(b.password), name, phone, role: 'customer', lang: b.lang || 'ru', created_at: now() };
  db.users.push(u); db.userId = u.id; db.cart.userId = u.id;
  return { user: publicUser(u) };
});
on('POST', '/api/auth/login', (q, b) => {
  const u = db.users.find((x) => x.email === String(b.email || '').trim().toLowerCase());
  if (!u || u.pass !== hash(b.password || '')) fail(401, 'INVALID_CREDENTIALS');
  db.userId = u.id; db.cart.userId = u.id;
  db.results.forEach((r) => { if (!r.userId) r.userId = u.id; });
  return { user: publicUser(u) };
});
on('POST', '/api/auth/logout', () => { db.userId = null; db.cart = { items: [], promo: null, userId: null }; return { ok: true }; });
on('GET', '/api/auth/me', () => ({ user: publicUser(me()) }));
on('PUT', '/api/account/profile', (q, b) => {
  const u = needUser();
  const name = String(b.name || '').trim(), phone = String(b.phone || '').trim();
  const errors = {};
  if (name.length < 2) errors.name = 'REQUIRED';
  if (phone && !PHONE_RE.test(phone)) errors.phone = 'INVALID_PHONE';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  Object.assign(u, { name, phone, lang: ['ru', 'ky', 'en'].includes(b.lang) ? b.lang : u.lang });
  return { user: publicUser(u) };
});
on('PUT', '/api/account/password', (q, b) => {
  const u = needUser();
  if (u.pass !== hash(b.current || '')) fail(422, 'VALIDATION_ERROR', { current: 'WRONG_PASSWORD' });
  if (String(b.next || '').length < 8) fail(422, 'VALIDATION_ERROR', { next: 'PASSWORD_SHORT' });
  u.pass = hash(b.next);
  return { ok: true };
});
const cleanAddr = (b) => {
  const a = { label: String(b.label || '').trim(), recipient: String(b.recipient || '').trim(), phone: String(b.phone || '').trim(), city: String(b.city || '').trim(), street: String(b.street || '').trim(), apt: String(b.apt || '').trim() };
  const errors = {};
  if (a.recipient.length < 2) errors.recipient = 'REQUIRED';
  if (!PHONE_RE.test(a.phone)) errors.phone = 'INVALID_PHONE';
  if (a.city.length < 2) errors.city = 'REQUIRED';
  if (a.street.length < 3) errors.street = 'REQUIRED';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  return a;
};
on('GET', '/api/account/addresses', () => { const u = needUser(); return db.addresses.filter((a) => a.user_id === u.id).sort((a, b) => b.is_default - a.is_default || b.id - a.id); });
on('POST', '/api/account/addresses', (q, b) => {
  const u = needUser(); const a = cleanAddr(b);
  const mine = db.addresses.filter((x) => x.user_id === u.id);
  if (mine.length >= 10) fail(422, 'TOO_MANY_ADDRESSES');
  const def = b.isDefault || !mine.length ? 1 : 0;
  if (def) mine.forEach((x) => { x.is_default = 0; });
  const row = { id: nextId(), user_id: u.id, ...a, is_default: def };
  db.addresses.push(row); return row;
});
on('PUT', '/api/account/addresses/:id', (q, b, p) => {
  const u = needUser(); const cur = db.addresses.find((x) => x.id === Number(p.id) && x.user_id === u.id);
  if (!cur) fail(404, 'NOT_FOUND');
  const a = cleanAddr(b);
  if (b.isDefault) db.addresses.filter((x) => x.user_id === u.id).forEach((x) => { x.is_default = 0; });
  Object.assign(cur, a, { is_default: b.isDefault ? 1 : cur.is_default });
  return cur;
});
on('DELETE', '/api/account/addresses/:id', (q, b, p) => { const u = needUser(); db.addresses = db.addresses.filter((x) => !(x.id === Number(p.id) && x.user_id === u.id)); return { ok: true }; });
on('GET', '/api/account/favorites', () => { const u = needUser(); const all = catalog(); return db.favorites.filter((f) => f.userId === u.id).reverse().map((f) => all.find((x) => x.id === f.productId)).filter(Boolean).map(card); });
on('GET', '/api/account/favorite-ids', () => (me() ? db.favorites.filter((f) => f.userId === db.userId).map((f) => f.productId) : []));
on('POST', '/api/account/favorites/:id', (q, b, p) => {
  const u = needUser(); const pid = Number(p.id);
  const has = db.favorites.find((f) => f.userId === u.id && f.productId === pid);
  if (has) db.favorites = db.favorites.filter((f) => f !== has); else db.favorites.push({ userId: u.id, productId: pid });
  return { favorite: !has };
});
on('GET', '/api/account/orders', () => { const u = needUser(); return db.orders.filter((o) => o.user_id === u.id).slice().reverse().map(orderPublic); });
on('GET', '/api/account/tryons', () => {
  const u = needUser(); const all = catalog({ all: true });
  return db.results.filter((r) => r.userId === u.id).slice().reverse().map((r) => {
    const p = all.find((x) => x.id === r.productId); const c = p && p.colors.find((x) => x.id === r.colorId);
    return { id: r.id, kind: r.kind, image: resultImage(r), createdAt: r.created_at, product: p ? { slug: p.slug, name: p.name, brand: p.brand, price: p.price } : null, color: c ? { name: c.name, hex: c.hex } : null };
  }).filter((r) => r.image); // картинку могла вытеснить другая вкладка — пустые карточки не показываем
});
on('DELETE', '/api/account/tryons/:id', (q, b, p) => {
  const u = needUser();
  db.results.filter((r) => r.id === Number(p.id) && r.userId === u.id).forEach((r) => dropImage(r.id));
  db.results = db.results.filter((r) => !(r.id === Number(p.id) && r.userId === u.id));
  return { ok: true };
});

/* корзина */
on('GET', '/api/cart', () => cartView());
on('POST', '/api/cart/items', (q, b) => { addToCart(b.variantId, b.qty); return cartView(); });
on('PATCH', '/api/cart/items/:id', (q, b, p) => {
  const it = db.cart.items.find((x) => x.id === Number(p.id));
  if (!it) fail(404, 'CART_ITEM_NOT_FOUND');
  let vid = it.variantId;
  if (b.variantId && Number(b.variantId) !== it.variantId) {
    const cur = findVariant(it.variantId), nv = findVariant(b.variantId);
    if (!nv || nv.p.id !== cur.p.id) fail(404, 'VARIANT_NOT_FOUND');
    vid = nv.v.id;
  }
  const v = findVariant(vid).v;
  const qty = Math.max(1, Math.min(20, Number(b.qty ?? it.qty) || 1));
  if (qty > v.stock) fail(409, v.stock > 0 ? 'NOT_ENOUGH_STOCK' : 'OUT_OF_STOCK');
  const dup = vid !== it.variantId && db.cart.items.find((x) => x.variantId === vid);
  if (dup) { dup.qty = Math.min(v.stock, dup.qty + qty); db.cart.items = db.cart.items.filter((x) => x !== it); } else Object.assign(it, { variantId: vid, qty });
  return cartView();
});
on('DELETE', '/api/cart/items/:id', (q, b, p) => { db.cart.items = db.cart.items.filter((x) => x.id !== Number(p.id)); return cartView(); });
on('POST', '/api/cart/promo', (q, b) => {
  const pr = validPromo(b.code);
  if (!pr) fail(404, 'PROMO_INVALID');
  if (cartView().subtotal < pr.min_total) fail(422, 'PROMO_MIN_TOTAL', { minTotal: pr.min_total });
  db.cart.promo = pr.code; return cartView();
});
on('DELETE', '/api/cart/promo', () => { db.cart.promo = null; return cartView(); });

/* заказы */
on('POST', '/api/orders', (q, b) => {
  const cart = cartView();
  if (!cart.items.length) fail(422, 'CART_EMPTY');
  if (cart.promo?.error) fail(422, cart.promo.error);
  const f = { name: String(b.name || '').trim(), phone: String(b.phone || '').trim(), email: String(b.email || '').trim().toLowerCase(), city: String(b.city || '').trim(), address: String(b.address || '').trim(), comment: String(b.comment || '').trim(), payment: String(b.paymentMethod || '') };
  const errors = {};
  if (f.name.length < 2) errors.name = 'REQUIRED';
  if (!PHONE_RE.test(f.phone)) errors.phone = 'INVALID_PHONE';
  if (f.email && !EMAIL_RE.test(f.email)) errors.email = 'INVALID_EMAIL';
  if (f.city.length < 2) errors.city = 'REQUIRED';
  if (f.address.length < 5) errors.address = 'REQUIRED';
  if (!['cash', 'card_courier', 'online', 'transfer'].includes(f.payment)) errors.paymentMethod = 'REQUIRED';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  if (f.payment === 'online') fail(422, 'PAYMENT_NOT_CONFIGURED', { paymentMethod: 'PAYMENT_NOT_CONFIGURED' });
  if (f.payment === 'transfer' && !payTransfer().enabled) fail(422, 'TRANSFER_NOT_CONFIGURED', { paymentMethod: 'TRANSFER_NOT_CONFIGURED' });
  for (const it of cart.items) { const v = findVariant(it.variantId)?.v; if (!v || v.stock < it.qty) fail(409, 'NOT_ENOUGH_STOCK'); }
  const number = orderNumber(), viewKey = rnd(12);
  const o = { id: nextId(), number, view_key: viewKey, user_id: db.userId || null, name: f.name, phone: f.phone, email: f.email, city: f.city, address: f.address, comment: f.comment,
    payment_method: f.payment, payment_status: f.payment === 'transfer' ? 'awaiting_transfer' : 'pay_on_delivery', status: 'new', subtotal: cart.subtotal, discount: cart.discount, delivery: cart.delivery, total: cart.total,
    promo_code: cart.promo?.code || null, source: b.source === 'qr' ? 'qr' : 'web', created_at: now(),
    items: cart.items.map((it) => ({ id: nextId(), product_id: it.product.id, variant_id: it.variantId, title: JSON.stringify(it.product.name), brand: it.product.brand.name, color: JSON.stringify(it.color.name), size: it.size, qty: it.qty, price: it.product.price, image: it.image })) };
  cart.items.forEach((it) => { const fv = findVariant(it.variantId); fv.v.stock -= it.qty; fv.p.popularity = Math.min(100, fv.p.popularity + 1); });
  if (cart.promo) { const pr = db.promos.find((x) => x.code === cart.promo.code); if (pr) pr.uses++; }
  db.orders.push(o); db.cart.items = []; db.cart.promo = null;
  if (me() && b.saveAddress && !db.addresses.some((a) => a.user_id === db.userId && a.city === f.city && a.street === f.address)) {
    const cnt = db.addresses.filter((a) => a.user_id === db.userId).length;
    db.addresses.push({ id: nextId(), user_id: db.userId, label: '', recipient: f.name, phone: f.phone, city: f.city, street: f.address, apt: '', is_default: cnt ? 0 : 1 });
  }
  return { number, viewKey };
});
on('GET', '/api/orders/:number', (q, b, p) => {
  const o = db.orders.find((x) => x.number === p.number);
  if (!o || (q.k !== o.view_key && !(me() && (me().id === o.user_id || me().role === 'admin')))) fail(404, 'ORDER_NOT_FOUND');
  return orderPublic(o);
});

/* QR-сессии примерки (в демо телефон и компьютер — одно устройство) */
on('POST', '/api/tryon/sessions', (q, b) => {
  const pr = product(b.productId);
  if (!pr) fail(404, 'PRODUCT_NOT_FOUND');
  const c = pr.colors.find((x) => x.id === Number(b.colorId)) || pr.colors[0];
  const token = rnd(32), id = rnd(12), t = Date.now();
  db.sessions.push({ id, token, productId: pr.id, colorId: c.id, status: 'pending', created: t, expires: t + 30 * 60000, events: [] });
  // товар и цвет зашиты в ссылку: телефон без общего сервера сам откроет примерочную этой вещи
  const url = `${base()}#tryon-${token}_${pr.id}_${c.id}`;
  return { id, token, url, qrSvg: qr.toSvg(url), expiresAt: t + 30 * 60000, secureContext: true, demo: true };
});
const sess = (token) => {
  let s = db.sessions.find((x) => x.token === token);
  const m = !s && /^[A-Za-z0-9]{16,64}_(\d+)_(\d+)$/.exec(String(token));
  if (m && product(Number(m[1]))) {
    // QR отсканирован другим устройством: создаём здесь свою сессию для этой вещи
    const t = Date.now();
    s = { id: rnd(12), token, productId: Number(m[1]), colorId: Number(m[2]), status: 'pending', created: t, expires: t + 30 * 60000, events: [] };
    db.sessions.push(s);
  }
  if (!s) fail(404, 'SESSION_NOT_FOUND');
  if (Date.now() > s.expires) {
    // В демо-версии нет сервера, который выдал бы новую ссылку: старая (из истории, из чата, со слайда, вкладка открыта
    // больше получаса) должна просто открыть примерочную снова, а не упираться в «срок действия истёк».
    // В полной версии (npm start) срок жизни ссылки проверяет сервер — там всё строго.
    const t = Date.now();
    Object.assign(s, { created: t, expires: t + 30 * 60000, status: 'pending', events: [] });
  }
  return s;
};
const ev = (s, type, data = {}) => { s.events.push({ type, data, at: Date.now() }); s.events = s.events.slice(-40); };
on('GET', '/api/tryon/sessions/:id', (q, b, p) => {
  const s = db.sessions.find((x) => x.id === p.id);
  if (!s) fail(404, 'SESSION_NOT_FOUND');
  return { id: s.id, status: Date.now() > s.expires ? 'expired' : s.status, expiresAt: s.expires, events: s.events, results: db.results.filter((r) => r.sessionId === s.id).slice().reverse().map((r) => ({ id: r.id, kind: r.kind, image: resultImage(r) })).filter((r) => r.image), cart: cartView() };
});
on('GET', '/api/m/:token', (q, b, p) => {
  const s = sess(p.token);
  if (s.status === 'pending') { s.status = 'connected'; ev(s, 'connected'); }
  const pr = product(s.productId);
  if (!pr) fail(404, 'PRODUCT_NOT_FOUND');
  return { session: { id: s.id, expiresAt: s.expires, linkedAccount: !!me(), colorId: s.colorId }, product: pr, more: catalog().filter((x) => x.id !== pr.id && x.category.slug === pr.category.slug).slice(0, 12).map(card), ai: false, results: [] };
});
on('POST', '/api/m/:token/event', (q, b, p) => {
  const s = sess(p.token); ev(s, b.type, b.data || {});
  if (b.type === 'product' && b.data?.productId) { s.productId = Number(b.data.productId); s.colorId = b.data.colorId || null; }
  return { ok: true };
});
on('POST', '/api/m/:token/results', async (q, b, p) => {
  const s = sess(p.token);
  if (!/^data:image\//.test(String(b.image || ''))) fail(400, 'INVALID_IMAGE');
  const image = await compactImage(b.image);
  const r = { id: nextId(), userId: db.userId || null, sessionId: s.id, productId: Number(b.productId), colorId: Number(b.colorId), kind: 'ar', created_at: now() };
  db.results.push(r);
  while (db.results.length > RESULTS_MAX) evictOldest(r.id);
  putImage(r.id, image);
  return { id: r.id, image, kind: 'ar', savedToAccount: !!r.userId };
});
on('POST', '/api/m/:token/ai', () => fail(503, 'AI_NOT_CONFIGURED'));
on('POST', '/api/tryon/live-token', () => fail(503, 'LIVE_NOT_CONFIGURED'));

/* админ-панель */
on('GET', '/api/admin/stats', () => {
  needAdmin();
  const low = [];
  db.products.filter((p) => p.active).forEach((p) => p.colors.forEach((c) => c.variants.forEach((v) => { if (v.stock <= 2) low.push({ id: v.id, size: v.size, stock: v.stock, name: p.name, productId: p.id, color: c.name }); })));
  return {
    products: db.products.filter((p) => p.active).length, brands: db.brands.length, orders: db.orders.length, newOrders: db.orders.filter((o) => o.status === 'new').length,
    revenue: db.orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0), users: db.users.filter((u) => u.role === 'customer').length,
    lowStock: low.sort((a, z) => a.stock - z.stock).slice(0, 12), tryons: db.results.length, qrSessions: db.sessions.length,
    recentOrders: db.orders.slice(-6).reverse().map(orderPublic),
  };
});
on('GET', '/api/admin/products', () => { needAdmin(); return catalog({ all: true }).sort((a, z) => z.id - a.id).map((p) => ({ ...card(p), active: p.active, stock: p.stock, colorsCount: p.colors.length })); });
const adminProduct = (id) => {
  const raw = db.products.find((x) => x.id === Number(id));
  if (!raw) fail(404, 'PRODUCT_NOT_FOUND');
  return { ...shape(raw, { unverified: true }), brandId: raw.brandId, categoryId: raw.categoryId, allImages: db.images.filter((i) => i.productId === raw.id).sort((a, z) => (a.colorId - z.colorId) || a.sort - z.sort || a.id - z.id).map((i) => ({ id: i.id, colorId: i.colorId, url: mediaUrl(i.url), kind: i.kind, sort: i.sort, verified: i.verified })) };
};
on('GET', '/api/admin/products/:id', (q, b, p) => { needAdmin(); return adminProduct(p.id); });
function validateProduct(b) {
  const errors = {};
  const name = tri(b.name, 160), description = tri(b.description, 2000);
  if (!name.ru || !name.en || !name.ky) errors.name = 'ALL_LANGS_REQUIRED';
  const brand = db.brands.find((x) => x.id === int(b.brandId));
  if (!brand) errors.brandId = 'REQUIRED';
  if (!db.categories.some((x) => x.id === int(b.categoryId))) errors.categoryId = 'REQUIRED';
  if (!['men', 'women', 'unisex'].includes(b.gender)) errors.gender = 'REQUIRED';
  if (!garments.TYPES.includes(b.type)) errors.type = 'REQUIRED';
  const price = int(b.price, -1);
  if (price <= 0) errors.price = 'INVALID';
  const oldPrice = b.oldPrice ? int(b.oldPrice) : null;
  if (oldPrice != null && oldPrice <= price) errors.oldPrice = 'OLD_PRICE_LOWER';
  const colors = Array.isArray(b.colors) ? b.colors : [];
  if (!colors.length) errors.colors = 'REQUIRED';
  colors.forEach((c, i) => {
    if (!/^#?[0-9a-fA-F]{6}$/.test(c.hex || '')) errors[`colors.${i}.hex`] = 'INVALID';
    if (!c.variants?.length) errors[`colors.${i}.variants`] = 'REQUIRED';
  });
  if (brand && name.en) {
    const low = name.en.toLowerCase();
    const foreign = db.brands.filter((x) => x.id !== brand.id).find((o) => o.name.length > 2 && new RegExp(`(^|[^a-z])${o.name.toLowerCase().replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}([^a-z]|$)`).test(low));
    if (foreign && !low.includes(brand.name.toLowerCase())) errors.name = 'NAME_BRAND_MISMATCH';
  }
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  return { name, description, brandId: brand.id, categoryId: int(b.categoryId), gender: b.gender, type: b.type, price, oldPrice, popularity: Math.max(0, Math.min(100, int(b.popularity, 50))), isNew: !!b.isNew, active: b.active !== false, colors };
}
function saveColors(p, colors) {
  const keep = [];
  p.colors = colors.map((c, i) => {
    const hex = garments.clampHex(c.hex);
    const prev = c.id ? p.colors.find((x) => x.id === int(c.id)) : null;
    const col = prev || { id: nextId(), variants: [] };
    if (!prev) ['front', 'detail'].forEach((v, s) => db.images.push({ id: nextId(), productId: p.id, colorId: col.id, url: `/media/garment/${p.type}/${hex}.svg?view=${v}`, kind: 'generated', sort: s, verified: true }));
    Object.assign(col, { code: slugify(c.code || c.name?.en || `c${i}`), hex, name: tri(c.name, 40), sort: i });
    col.variants = c.variants.filter((v) => String(v.size || '').trim()).map((v) => {
      const size = String(v.size).trim().toUpperCase();
      const ex = col.variants.find((x) => x.size === size);
      return { id: ex ? ex.id : nextId(), size, stock: Math.max(0, int(v.stock)), sku: ex ? ex.sku : `NF-${p.id}-${col.code}-${size}`.toUpperCase() };
    });
    keep.push(col.id);
    return col;
  });
  db.images = db.images.filter((im) => im.productId !== p.id || keep.includes(im.colorId));
  db.images.forEach((im) => {
    if (im.productId === p.id && im.kind === 'generated') {
      const col = p.colors.find((x) => x.id === im.colorId);
      im.url = im.url.replace(/\/garment\/[a-z]+\/[0-9a-f]{6}\.svg/, `/garment/${p.type}/${col.hex}.svg`);
    }
  });
}
on('POST', '/api/admin/products', (q, b) => {
  needAdmin(); const v = validateProduct(b);
  let slug = slugify(b.slug || v.name.en);
  if (db.products.some((x) => x.slug === slug)) slug += '-' + Date.now().toString(36);
  const p = { id: nextId(), slug, createdAt: now(), colors: [], ...v, colors2: undefined };
  delete p.colors2; p.colors = [];
  db.products.push(p); saveColors(p, v.colors);
  return adminProduct(p.id);
});
on('PUT', '/api/admin/products/:id', (q, b, prm) => {
  needAdmin(); const p = db.products.find((x) => x.id === int(prm.id));
  if (!p) fail(404, 'PRODUCT_NOT_FOUND');
  const v = validateProduct(b); const { colors, ...rest } = v;
  Object.assign(p, rest); saveColors(p, colors);
  return adminProduct(p.id);
});
on('DELETE', '/api/admin/products/:id', (q, b, prm) => {
  needAdmin(); const id = int(prm.id);
  if (db.orders.some((o) => o.items.some((i) => i.product_id === id))) { db.products.find((x) => x.id === id).active = false; return { result: 'deactivated' }; }
  db.products = db.products.filter((x) => x.id !== id); db.images = db.images.filter((i) => i.productId !== id);
  return { result: 'deleted' };
});
on('POST', '/api/admin/products/:id/images', (q, b, prm) => {
  needAdmin(); const p = db.products.find((x) => x.id === int(prm.id));
  if (!p) fail(404, 'PRODUCT_NOT_FOUND');
  const colorId = int(b.colorId);
  if (!p.colors.some((c) => c.id === colorId)) fail(422, 'VALIDATION_ERROR', { colorId: 'REQUIRED' });
  if (!b.confirmMatch) fail(422, 'VALIDATION_ERROR', { confirmMatch: 'CONFIRM_PHOTO_MATCH' });
  const brand = db.brands.find((x) => x.id === p.brandId);
  const fname = String(b.fileName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fname && !b.force) {
    const other = db.brands.filter((x) => x.id !== p.brandId).find((x) => [x.slug.replace(/-/g, ''), x.name.toLowerCase().replace(/[^a-z0-9]/g, '')].some((k) => k.length > 2 && fname.includes(k)));
    if (other && !fname.includes(brand.name.toLowerCase().replace(/[^a-z0-9]/g, ''))) fail(422, 'PHOTO_BRAND_MISMATCH', { brand: other.name });
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(String(b.dataUrl || ''))) fail(400, 'INVALID_IMAGE');
  const min = Math.min(0, ...db.images.filter((i) => i.colorId === colorId).map((i) => i.sort));
  db.images.push({ id: nextId(), productId: p.id, colorId, url: b.dataUrl, kind: b.forAr ? 'cutout' : 'upload', sort: min - 1, verified: true });
  return adminProduct(p.id);
});
on('PUT', '/api/admin/images/:id', (q, b, prm) => {
  needAdmin(); const im = db.images.find((x) => x.id === int(prm.id));
  if (!im) fail(404, 'NOT_FOUND');
  if (b.colorId !== undefined) im.colorId = int(b.colorId);
  if (b.makeMain) im.sort = Math.min(...db.images.filter((i) => i.colorId === im.colorId).map((i) => i.sort)) - 1;
  return adminProduct(im.productId);
});
on('DELETE', '/api/admin/images/:id', (q, b, prm) => {
  needAdmin(); const im = db.images.find((x) => x.id === int(prm.id));
  if (!im) fail(404, 'NOT_FOUND');
  if (!db.images.some((i) => i.colorId === im.colorId && i.id !== im.id)) fail(422, 'LAST_IMAGE_OF_COLOR');
  db.images = db.images.filter((i) => i !== im);
  return adminProduct(im.productId);
});
on('GET', '/api/admin/photo-audit', () => {
  needAdmin(); const noImages = [], generatedOnly = [];
  catalog({ all: true }).forEach((p) => p.colors.forEach((c) => {
    const own = db.images.filter((i) => i.colorId === c.id);
    const e = { productId: p.id, slug: p.slug, name: p.name, brand: p.brand.name, color: c.name, hex: c.hex };
    if (!own.length) noImages.push(e); else if (!own.some((i) => i.kind !== 'generated')) generatedOnly.push(e);
  }));
  return { noImages, generatedOnly, unverified: [], total: catalog({ all: true }).reduce((s, p) => s + p.colors.length, 0) };
});
on('GET', '/api/admin/brands', () => { needAdmin(); return [...db.brands].sort((a, z) => a.name.localeCompare(z.name)).map((b) => ({ ...b, products: db.products.filter((p) => p.brandId === b.id).length })); });
const saveBrand = (b, id) => {
  needAdmin();
  const name = String(b.name || '').trim();
  if (name.length < 2) fail(422, 'VALIDATION_ERROR', { name: 'REQUIRED' });
  const slug = slugify(b.slug || name);
  const dup = db.brands.find((x) => x.slug === slug);
  if (dup && dup.id !== id) fail(422, 'VALIDATION_ERROR', { slug: 'SLUG_TAKEN' });
  const data = { slug, name, country: String(b.country || ''), founded: b.founded ? int(b.founded) : null, description: tri(b.description, 1000), accent: b.accent || '#ffffff', active: b.active !== false };
  let row = id ? db.brands.find((x) => x.id === id) : null;
  if (id && !row) fail(404, 'BRAND_NOT_FOUND');
  if (!row) { row = { id: nextId(), logo_url: null }; db.brands.push(row); }
  Object.assign(row, data);
  if (b.logoDataUrl) row.logo_url = b.logoDataUrl; else if (b.removeLogo) row.logo_url = null;
  mediaCache.clear();
  return { id: row.id };
};
on('POST', '/api/admin/brands', (q, b) => saveBrand(b, null));
on('PUT', '/api/admin/brands/:id', (q, b, p) => saveBrand(b, int(p.id)));
on('DELETE', '/api/admin/brands/:id', (q, b, p) => { needAdmin(); const id = int(p.id); if (db.products.some((x) => x.brandId === id)) fail(409, 'BRAND_HAS_PRODUCTS'); db.brands = db.brands.filter((x) => x.id !== id); return { ok: true }; });
on('GET', '/api/admin/categories', () => { needAdmin(); return [...db.categories].sort((a, z) => a.sort - z.sort).map((c) => ({ ...c, products: db.products.filter((p) => p.categoryId === c.id).length })); });
const saveCat = (b, id) => {
  needAdmin(); const name = tri(b.name, 60);
  if (!name.ru || !name.ky || !name.en) fail(422, 'VALIDATION_ERROR', { name: 'ALL_LANGS_REQUIRED' });
  const slug = slugify(b.slug || name.en);
  const dup = db.categories.find((x) => x.slug === slug);
  if (dup && dup.id !== id) fail(422, 'VALIDATION_ERROR', { slug: 'SLUG_TAKEN' });
  let row = id ? db.categories.find((x) => x.id === id) : null;
  if (!row) { row = { id: nextId() }; db.categories.push(row); }
  Object.assign(row, { slug, name, sort: int(b.sort, 99) });
  return { id: row.id };
};
on('POST', '/api/admin/categories', (q, b) => saveCat(b, null));
on('PUT', '/api/admin/categories/:id', (q, b, p) => saveCat(b, int(p.id)));
on('DELETE', '/api/admin/categories/:id', (q, b, p) => { needAdmin(); const id = int(p.id); if (db.products.some((x) => x.categoryId === id)) fail(409, 'CATEGORY_HAS_PRODUCTS'); db.categories = db.categories.filter((x) => x.id !== id); return { ok: true }; });
on('GET', '/api/admin/orders', (q) => { needAdmin(); return db.orders.filter((o) => !q.status || o.status === q.status).slice().reverse().map(orderPublic); });
on('PUT', '/api/admin/orders/:number', (q, b, p) => {
  needAdmin(); const o = db.orders.find((x) => x.number === p.number);
  if (!o) fail(404, 'ORDER_NOT_FOUND');
  if (!['new', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(b.status)) fail(422, 'VALIDATION_ERROR', { status: 'INVALID' });
  if (b.status === 'cancelled' && o.status !== 'cancelled') o.items.forEach((it) => { const f = findVariant(it.variant_id); if (f) f.v.stock += it.qty; });
  if (o.status === 'cancelled' && b.status !== 'cancelled') o.items.forEach((it) => { const f = findVariant(it.variant_id); if (f) f.v.stock = Math.max(0, f.v.stock - it.qty); });
  o.status = b.status;
  if (b.status === 'delivered' && o.payment_status === 'pay_on_delivery') o.payment_status = 'paid';
  return orderPublic(o);
});
// оплата переводом: «оплачен» ставит продавец, когда сам увидит деньги в банке
on('PUT', '/api/admin/orders/:number/payment', (q, b, p) => {
  needAdmin(); const o = db.orders.find((x) => x.number === p.number);
  if (!o) fail(404, 'ORDER_NOT_FOUND');
  if (o.payment_method !== 'transfer') fail(422, 'NOT_TRANSFER_ORDER');
  if (!['paid', 'awaiting_transfer'].includes(b.status)) fail(422, 'VALIDATION_ERROR', { status: 'INVALID' });
  o.payment_status = b.status;
  return orderPublic(o);
});
on('GET', '/api/admin/payment', () => { needAdmin(); return transfer.adminView(payTransfer()); });
on('PUT', '/api/admin/payment', (q, b) => {
  needAdmin();
  const { value, errors } = transfer.clean(b);
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  db.payTransfer = value;
  return transfer.adminView(value);
});
on('GET', '/api/admin/promos', () => { needAdmin(); return [...db.promos].sort((a, z) => a.code.localeCompare(z.code)); });
on('POST', '/api/admin/promos', (q, b) => {
  needAdmin();
  const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const errors = {};
  if (code.length < 3) errors.code = 'REQUIRED';
  if (!['percent', 'fixed', 'shipping'].includes(b.kind)) errors.kind = 'REQUIRED';
  if (b.kind === 'percent' && (int(b.value) < 1 || int(b.value) > 90)) errors.value = 'INVALID';
  if (b.kind === 'fixed' && int(b.value) < 1) errors.value = 'INVALID';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  const row = { code, kind: b.kind, value: int(b.value), min_total: Math.max(0, int(b.minTotal)), active: 1, expires_at: b.expiresAt || null, uses: 0, max_uses: b.maxUses ? int(b.maxUses) : null };
  const ex = db.promos.find((x) => x.code === code);
  if (ex) Object.assign(ex, { ...row, uses: ex.uses }); else db.promos.push(row);
  return row;
});
on('DELETE', '/api/admin/promos/:code', (q, b, p) => { needAdmin(); db.promos = db.promos.filter((x) => x.code !== p.code); return { ok: true }; });

/* ---------- точка входа ---------- */
export function installDemo() {
  load();
  window.__NOIR_DEMO = true;
  // учебные аккаунты демо-версии: данные живут только в этом браузере, поэтому вход в них — в один клик
  window.__NOIR_DEMO_ACCOUNTS = DEMO_ACCOUNTS;
  window.__NOIR_MEDIA = mediaUrl;
  window.__NOIR_DEMO_RESET = () => { db = fresh(); memImages.clear(); tidyStorage(); save(); mediaCache.clear(); };
  window.__NOIR_DEMO_API = async (path, method, body) => {
    const url = new URL(path, 'http://local');
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      await new Promise((res) => setTimeout(res, 60));
      const out = await r.fn(Object.fromEntries(url.searchParams), body || {}, params);
      if (method !== 'GET') save();
      return JSON.parse(JSON.stringify(out ?? { ok: true }));
    }
    fail(404, 'NOT_FOUND');
  };
}
