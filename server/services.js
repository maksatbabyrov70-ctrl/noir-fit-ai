'use strict';
const { db, tx } = require('./db');
const { fail, randomToken } = require('./http');

const transfer = require('./lib/transfer');
const seed = require('./seed-data');

const P = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/* ---------- Оплата переводом по QR: реквизиты продавца (см. lib/transfer.js) ---------- */

/** Настройки из базы; пока администратор их не менял — реквизиты из seed-data.js */
function payTransfer() {
  const row = db.prepare('SELECT value FROM app_meta WHERE key=?').get(transfer.KEY);
  return transfer.parse(row ? row.value : null, seed.PAY_TRANSFER);
}
function setPayTransfer(value) {
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(transfer.KEY, JSON.stringify(value));
  return value;
}
const FREE_DELIVERY_FROM = Number(process.env.FREE_DELIVERY_FROM || 5000);
const DELIVERY_PRICE = Number(process.env.DELIVERY_PRICE || 250);

/* ---------- Каталог ---------- */

function loadCatalog({ includeInactive = false, includeUnverified = false } = {}) {
  const products = db.prepare(`SELECT p.*, b.slug brand_slug, b.name brand_name, c.slug cat_slug, c.name cat_name
    FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id
    ${includeInactive ? '' : 'WHERE p.active=1 AND b.active=1'}`).all();
  if (!products.length) return [];
  const colors = db.prepare('SELECT * FROM product_colors ORDER BY sort, id').all();
  const variants = db.prepare('SELECT * FROM product_variants ORDER BY id').all();
  const images = db.prepare(`SELECT * FROM product_images ${includeUnverified ? '' : 'WHERE verified=1'} ORDER BY sort, id`).all();
  const byP = (rows) => rows.reduce((m, r) => ((m[r.product_id] ||= []).push(r), m), {});
  const C = byP(colors), V = byP(variants), I = byP(images);
  return products.map((p) => shapeProduct(p, C[p.id] || [], V[p.id] || [], I[p.id] || []));
}

function shapeProduct(p, colors, variants, images) {
  const general = images.filter((i) => !i.color_id);
  const cols = colors.map((c) => {
    const imgs = images.filter((i) => i.color_id === c.id).map((i) => ({ id: i.id, url: i.url, kind: i.kind, credit: i.credit ? P(i.credit) : null }));
    const vars = variants.filter((v) => v.color_id === c.id).map((v) => ({ id: v.id, size: v.size, stock: v.stock, sku: v.sku }));
    return { id: c.id, code: c.code, hex: '#' + c.hex, name: P(c.name), images: imgs.length ? imgs : general.map((i) => ({ id: i.id, url: i.url, kind: i.kind })), variants: vars };
  });
  const sizes = [...new Set(variants.map((v) => v.size))];
  const stock = variants.reduce((s, v) => s + v.stock, 0);
  const first = cols[0];
  return {
    id: p.id, slug: p.slug, name: P(p.name), description: P(p.description),
    brand: { slug: p.brand_slug, name: p.brand_name }, category: { slug: p.cat_slug, name: P(p.cat_name) },
    gender: p.gender, type: p.garment_type, price: p.price, oldPrice: p.old_price || null,
    popularity: p.popularity, isNew: !!p.is_new, active: !!p.active, createdAt: p.created_at,
    colors: cols, sizes, stock,
    availableSizes: [...new Set(variants.filter((v) => v.stock > 0).map((v) => v.size))],
    image: first && first.images[0] ? first.images[0].url : null,
    image2: first && first.images[1] ? first.images[1].url : null,
  };
}

function listCard(p) {
  const { description, ...rest } = p;
  return { ...rest, colors: p.colors.map((c) => ({ id: c.id, code: c.code, hex: c.hex, name: c.name, image: c.images[0] ? c.images[0].url : null, image2: c.images[1] ? c.images[1].url : null, variants: c.variants.map((v) => ({ id: v.id, size: v.size, stock: v.stock })) })) };
}

function searchProducts(all, q) {
  const f = {
    q: String(q.q || '').trim().toLowerCase(),
    brands: csv(q.brand), cats: csv(q.category), colors: csv(q.color), sizes: csv(q.size),
    gender: q.gender, min: num(q.min), max: num(q.max), isNew: q.new === '1', sale: q.sale === '1',
  };
  let items = all.filter((p) => {
    if (f.q) {
      const hay = [p.name.ru, p.name.ky, p.name.en, p.brand.name, p.brand.slug, p.category.slug,
        p.category.name.ru, p.category.name.ky, p.category.name.en].join(' ').toLowerCase();
      if (!f.q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.brands.length && !f.brands.includes(p.brand.slug)) return false;
    if (f.cats.length && !f.cats.includes(p.category.slug)) return false;
    if (f.gender && f.gender !== 'all') {
      if (f.gender === 'men' && !['men', 'unisex'].includes(p.gender)) return false;
      if (f.gender === 'women' && !['women', 'unisex'].includes(p.gender)) return false;
    }
    if (f.colors.length && !p.colors.some((c) => f.colors.includes(c.code))) return false;
    if (f.sizes.length && !p.availableSizes.some((s) => f.sizes.includes(s))) return false;
    if (f.min != null && p.price < f.min) return false;
    if (f.max != null && p.price > f.max) return false;
    if (f.isNew && !p.isNew) return false;
    if (f.sale && !p.oldPrice) return false;
    return true;
  });
  const sorters = {
    popular: (a, b) => b.popularity - a.popularity,
    new: (a, b) => (b.isNew - a.isNew) || b.id - a.id,
    price_asc: (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
  };
  items.sort(sorters[q.sort] || sorters.popular);
  // «Женщинам»/«Мужчинам»: сначала вещи именно для них, унисекс (кеды и т. п.) — после
  if ((f.gender === 'men' || f.gender === 'women') && !String(q.sort || '').startsWith('price')) items.sort((a, b) => (b.gender === f.gender) - (a.gender === f.gender));
  const total = items.length;
  const limit = Math.min(60, Math.max(1, num(q.limit) || 24));
  const page = Math.max(1, num(q.page) || 1);
  items = items.slice((page - 1) * limit, page * limit);
  return { items: items.map(listCard), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}
const csv = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);
const num = (v) => (v === undefined || v === '' || v === null || isNaN(Number(v)) ? null : Number(v));

function getProduct(slugOrId, opts = {}) {
  const all = loadCatalog(opts);
  return all.find((p) => p.slug === slugOrId || String(p.id) === String(slugOrId)) || null;
}

/* ---------- Корзина ---------- */

function ensureCart(ctx) {
  let id = ctx.cookies.ncart;
  if (id && !/^[A-Za-z0-9_-]{16,64}$/.test(id)) id = null;
  if (id && db.prepare('SELECT id FROM carts WHERE id=?').get(id)) return id;
  if (ctx.user) {
    const own = db.prepare('SELECT id FROM carts WHERE user_id=? ORDER BY updated_at DESC LIMIT 1').get(ctx.user.id);
    if (own) { ctx.setCartCookie(own.id); return own.id; }
  }
  id = randomToken(18);
  db.prepare('INSERT INTO carts (id, user_id) VALUES (?, ?)').run(id, ctx.user ? ctx.user.id : null);
  ctx.setCartCookie(id);
  return id;
}

/** При входе — объединяем гостевую корзину с корзиной пользователя */
function attachCartToUser(cartId, userId) {
  if (!cartId) return;
  const cart = db.prepare('SELECT * FROM carts WHERE id=?').get(cartId);
  if (!cart) return;
  const own = db.prepare('SELECT id FROM carts WHERE user_id=? AND id<>? ORDER BY updated_at DESC LIMIT 1').get(userId, cartId);
  tx(() => {
    if (own) {
      db.prepare('SELECT * FROM cart_items WHERE cart_id=?').all(own.id).forEach((it) => {
        db.prepare(`INSERT INTO cart_items (cart_id, variant_id, qty) VALUES (?,?,?)
          ON CONFLICT(cart_id, variant_id) DO UPDATE SET qty=MAX(qty, excluded.qty)`).run(cartId, it.variant_id, it.qty);
      });
      db.prepare('DELETE FROM carts WHERE id=?').run(own.id);
    }
    db.prepare("UPDATE carts SET user_id=?, updated_at=datetime('now') WHERE id=?").run(userId, cartId);
    // результаты примерки, сделанные гостем с этой корзиной, переходят в аккаунт
    db.prepare('UPDATE tryon_results SET user_id=? WHERE user_id IS NULL AND session_id IN (SELECT id FROM tryon_sessions WHERE cart_id=?)').run(userId, cartId);
    db.prepare('UPDATE tryon_sessions SET user_id=? WHERE user_id IS NULL AND cart_id=?').run(userId, cartId);
  });
}

function computeTotals(subtotal, promo) {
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

function validPromo(code) {
  if (!code) return null;
  const p = db.prepare('SELECT * FROM promo_codes WHERE code=? AND active=1').get(String(code).trim().toUpperCase());
  if (!p) return null;
  if (p.expires_at && new Date(p.expires_at) < new Date()) return null;
  if (p.max_uses != null && p.uses >= p.max_uses) return null;
  return p;
}

function cartView(cartId) {
  const cart = db.prepare('SELECT * FROM carts WHERE id=?').get(cartId);
  const rows = db.prepare(`SELECT ci.id, ci.qty, v.id variant_id, v.size, v.stock, v.color_id, p.id product_id
    FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id
    WHERE ci.cart_id=? ORDER BY ci.id`).all(cartId);
  const catalog = loadCatalog();
  const items = [];
  rows.forEach((r) => {
    const p = catalog.find((x) => x.id === r.product_id);
    if (!p) return;
    const color = p.colors.find((c) => c.id === r.color_id);
    items.push({
      id: r.id, qty: r.qty, variantId: r.variant_id, size: r.size, stock: r.stock,
      product: { id: p.id, slug: p.slug, name: p.name, brand: p.brand, price: p.price, oldPrice: p.oldPrice, type: p.type,
        colors: p.colors.map((c) => ({ id: c.id, code: c.code, hex: c.hex, name: c.name, variants: c.variants })) },
      color: { id: color.id, code: color.code, hex: color.hex, name: color.name },
      image: color.images[0] ? color.images[0].url : p.image,
      lineTotal: p.price * r.qty,
    });
  });
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const promo = cart && cart.promo_code ? validPromo(cart.promo_code) : null;
  const totals = computeTotals(subtotal, promo);
  return {
    id: cartId, items, count: items.reduce((s, i) => s + i.qty, 0),
    promo: promo ? { code: promo.code, kind: promo.kind, value: promo.value, minTotal: promo.min_total, error: totals.promoError } : null,
    ...totals,
  };
}

function addToCart(cartId, variantId, qty = 1) {
  const v = db.prepare(`SELECT v.*, p.active FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=?`).get(Number(variantId));
  if (!v || !v.active) fail(404, 'VARIANT_NOT_FOUND');
  qty = Math.max(1, Math.min(20, Number(qty) || 1));
  const cur = db.prepare('SELECT qty FROM cart_items WHERE cart_id=? AND variant_id=?').get(cartId, v.id);
  const next = (cur ? cur.qty : 0) + qty;
  if (next > v.stock) fail(409, v.stock > 0 ? 'NOT_ENOUGH_STOCK' : 'OUT_OF_STOCK', { stock: v.stock });
  db.prepare(`INSERT INTO cart_items (cart_id, variant_id, qty) VALUES (?,?,?)
    ON CONFLICT(cart_id, variant_id) DO UPDATE SET qty=excluded.qty`).run(cartId, v.id, next);
  db.prepare("UPDATE carts SET updated_at=datetime('now') WHERE id=?").run(cartId);
}

module.exports = { FREE_DELIVERY_FROM, DELIVERY_PRICE, P, payTransfer, setPayTransfer, loadCatalog, searchProducts, getProduct, listCard, ensureCart, attachCartToUser, cartView, addToCart, computeTotals, validPromo };
