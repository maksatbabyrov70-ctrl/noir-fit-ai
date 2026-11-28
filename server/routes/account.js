'use strict';
const { db, hashPassword, verifyPassword } = require('../db');
const { fail, setCookie, sha256, randomToken, rateLimit, removeUpload } = require('../http');
const S = require('../services');

const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s()-]{9,20}$/;

function publicUser(u) {
  return u && { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, lang: u.lang, createdAt: u.created_at };
}
function startSession(ctx, userId) {
  const token = randomToken(32);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha256(token), userId, Date.now() + SESSION_DAYS * 864e5);
  setCookie(ctx.res, 'nsid', token, { maxAge: SESSION_DAYS * 86400 });
  S.attachCartToUser(ctx.cookies.ncart, userId);
}

const requireUser = (ctx) => { if (!ctx.user) fail(401, 'AUTH_REQUIRED'); };

function cleanAddress(b) {
  const a = {
    label: String(b.label || '').trim().slice(0, 40), recipient: String(b.recipient || '').trim().slice(0, 80),
    phone: String(b.phone || '').trim().slice(0, 25), city: String(b.city || '').trim().slice(0, 60),
    street: String(b.street || '').trim().slice(0, 160), apt: String(b.apt || '').trim().slice(0, 30),
  };
  const errors = {};
  if (a.recipient.length < 2) errors.recipient = 'REQUIRED';
  if (!PHONE_RE.test(a.phone)) errors.phone = 'INVALID_PHONE';
  if (a.city.length < 2) errors.city = 'REQUIRED';
  if (a.street.length < 3) errors.street = 'REQUIRED';
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  return a;
}

module.exports = (r) => {
  r.post('/api/auth/register', (ctx) => {
    rateLimit(`reg:${ctx.ip}`, 10, 15 * 60000);
    const b = ctx.body;
    const email = String(b.email || '').trim().toLowerCase();
    const name = String(b.name || '').trim().slice(0, 80);
    const phone = String(b.phone || '').trim().slice(0, 25);
    const errors = {};
    if (name.length < 2) errors.name = 'REQUIRED';
    if (!EMAIL_RE.test(email)) errors.email = 'INVALID_EMAIL';
    if (String(b.password || '').length < 8) errors.password = 'PASSWORD_SHORT';
    if (phone && !PHONE_RE.test(phone)) errors.phone = 'INVALID_PHONE';
    if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) fail(409, 'EMAIL_TAKEN', { email: 'EMAIL_TAKEN' });
    const lang = ['ru', 'ky', 'en'].includes(b.lang) ? b.lang : 'ru';
    const res = db.prepare('INSERT INTO users (email, pass_hash, name, phone, lang) VALUES (?,?,?,?,?)').run(email, hashPassword(b.password), name, phone, lang);
    startSession(ctx, Number(res.lastInsertRowid));
    return { user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(res.lastInsertRowid)) };
  });

  r.post('/api/auth/login', (ctx) => {
    rateLimit(`login:${ctx.ip}`, 20, 15 * 60000);
    const email = String(ctx.body.email || '').trim().toLowerCase();
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!u || !verifyPassword(ctx.body.password || '', u.pass_hash)) fail(401, 'INVALID_CREDENTIALS');
    startSession(ctx, u.id);
    return { user: publicUser(u) };
  });

  r.post('/api/auth/logout', (ctx) => {
    if (ctx.cookies.nsid) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(ctx.cookies.nsid));
    setCookie(ctx.res, 'nsid', '', { maxAge: 0 });
    setCookie(ctx.res, 'ncart', '', { maxAge: 0 });
    return { ok: true };
  });

  r.get('/api/auth/me', (ctx) => ({ user: publicUser(ctx.user) }));

  r.put('/api/account/profile', requireUser, (ctx) => {
    const name = String(ctx.body.name || '').trim().slice(0, 80);
    const phone = String(ctx.body.phone || '').trim().slice(0, 25);
    const errors = {};
    if (name.length < 2) errors.name = 'REQUIRED';
    if (phone && !PHONE_RE.test(phone)) errors.phone = 'INVALID_PHONE';
    if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
    const lang = ['ru', 'ky', 'en'].includes(ctx.body.lang) ? ctx.body.lang : ctx.user.lang;
    db.prepare('UPDATE users SET name=?, phone=?, lang=? WHERE id=?').run(name, phone, lang, ctx.user.id);
    return { user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(ctx.user.id)) };
  });

  r.put('/api/account/password', requireUser, (ctx) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(ctx.user.id);
    if (!verifyPassword(ctx.body.current || '', u.pass_hash)) fail(422, 'VALIDATION_ERROR', { current: 'WRONG_PASSWORD' });
    if (String(ctx.body.next || '').length < 8) fail(422, 'VALIDATION_ERROR', { next: 'PASSWORD_SHORT' });
    db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(hashPassword(ctx.body.next), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(u.id, sha256(ctx.cookies.nsid));
    return { ok: true };
  });

  /* Адреса */
  r.get('/api/account/addresses', requireUser, (ctx) => db.prepare('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC, id DESC').all(ctx.user.id));
  r.post('/api/account/addresses', requireUser, (ctx) => {
    const a = cleanAddress(ctx.body);
    const count = db.prepare('SELECT COUNT(*) n FROM addresses WHERE user_id=?').get(ctx.user.id).n;
    if (count >= 10) fail(422, 'TOO_MANY_ADDRESSES');
    const def = ctx.body.isDefault || count === 0 ? 1 : 0;
    if (def) db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(ctx.user.id);
    const res = db.prepare('INSERT INTO addresses (user_id, label, recipient, phone, city, street, apt, is_default) VALUES (?,?,?,?,?,?,?,?)')
      .run(ctx.user.id, a.label, a.recipient, a.phone, a.city, a.street, a.apt, def);
    return db.prepare('SELECT * FROM addresses WHERE id=?').get(res.lastInsertRowid);
  });
  r.put('/api/account/addresses/:id', requireUser, (ctx) => {
    const cur = db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').get(Number(ctx.params.id), ctx.user.id);
    if (!cur) fail(404, 'NOT_FOUND');
    const a = cleanAddress(ctx.body);
    if (ctx.body.isDefault) db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(ctx.user.id);
    db.prepare('UPDATE addresses SET label=?, recipient=?, phone=?, city=?, street=?, apt=?, is_default=? WHERE id=?')
      .run(a.label, a.recipient, a.phone, a.city, a.street, a.apt, ctx.body.isDefault ? 1 : cur.is_default, cur.id);
    return db.prepare('SELECT * FROM addresses WHERE id=?').get(cur.id);
  });
  r.delete('/api/account/addresses/:id', requireUser, (ctx) => {
    db.prepare('DELETE FROM addresses WHERE id=? AND user_id=?').run(Number(ctx.params.id), ctx.user.id);
    return { ok: true };
  });

  /* Избранное */
  r.get('/api/account/favorites', requireUser, (ctx) => {
    const ids = db.prepare('SELECT product_id FROM favorites WHERE user_id=? ORDER BY created_at DESC').all(ctx.user.id).map((x) => x.product_id);
    const all = S.loadCatalog();
    return ids.map((id) => all.find((p) => p.id === id)).filter(Boolean).map(S.listCard);
  });
  r.get('/api/account/favorite-ids', (ctx) => (ctx.user ? db.prepare('SELECT product_id FROM favorites WHERE user_id=?').all(ctx.user.id).map((x) => x.product_id) : []));
  r.post('/api/account/favorites/:productId', requireUser, (ctx) => {
    const pid = Number(ctx.params.productId);
    if (!db.prepare('SELECT 1 FROM products WHERE id=?').get(pid)) fail(404, 'PRODUCT_NOT_FOUND');
    const has = db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND product_id=?').get(ctx.user.id, pid);
    if (has) db.prepare('DELETE FROM favorites WHERE user_id=? AND product_id=?').run(ctx.user.id, pid);
    else db.prepare('INSERT INTO favorites (user_id, product_id) VALUES (?,?)').run(ctx.user.id, pid);
    return { favorite: !has };
  });

  /* Заказы */
  r.get('/api/account/orders', requireUser, (ctx) => {
    const orders = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(ctx.user.id);
    return orders.map((o) => ({ ...orderPublic(o), items: db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id) }));
  });

  /* Результаты примерки */
  r.get('/api/account/tryons', requireUser, (ctx) => {
    const rows = db.prepare('SELECT * FROM tryon_results WHERE user_id=? ORDER BY id DESC').all(ctx.user.id);
    const all = S.loadCatalog({ includeInactive: true });
    return rows.map((t) => {
      const p = all.find((x) => x.id === t.product_id);
      const c = p && p.colors.find((x) => x.id === t.color_id);
      return { id: t.id, kind: t.kind, image: t.image_url, createdAt: t.created_at, product: p ? { slug: p.slug, name: p.name, brand: p.brand, price: p.price } : null, color: c ? { name: c.name, hex: c.hex } : null };
    });
  });
  r.delete('/api/account/tryons/:id', requireUser, (ctx) => {
    const t = db.prepare('SELECT * FROM tryon_results WHERE id=? AND user_id=?').get(Number(ctx.params.id), ctx.user.id);
    if (!t) fail(404, 'NOT_FOUND');
    db.prepare('DELETE FROM tryon_results WHERE id=?').run(t.id);
    removeUpload(t.image_url);
    return { ok: true };
  });
};

function orderPublic(o) {
  return {
    number: o.number, viewKey: o.view_key, status: o.status, paymentMethod: o.payment_method, paymentStatus: o.payment_status,
    name: o.name, phone: o.phone, email: o.email, city: o.city, address: o.address, comment: o.comment,
    subtotal: o.subtotal, discount: o.discount, delivery: o.delivery, total: o.total, promoCode: o.promo_code,
    source: o.source, createdAt: o.created_at,
  };
}
module.exports.orderPublic = orderPublic;
module.exports.requireUser = requireUser;
module.exports.publicUser = publicUser;
