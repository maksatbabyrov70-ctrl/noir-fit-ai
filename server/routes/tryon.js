'use strict';
const { db } = require('../db');
const { fail, setCookie, sha256, randomToken, rateLimit, saveDataUrlImage } = require('../http');
const S = require('../services');
const qr = require('../lib/qr');
const fashn = require('../lib/fashn');
const gemini = require('../lib/gemini');

/** Генеративная примерка на сервере: FASHN, иначе Google Gemini (ключи только в .env) */
const aiProvider = () => (fashn.isConfigured() ? fashn : gemini.isConfigured() ? gemini : null);
const decart = require('../lib/decart');
const { publicBaseUrl } = require('../lib/net');

const TTL = 30 * 60000;        // сессия живёт 30 минут
const MAX_LIFE = 3 * 3600000;  // и продлевается активностью максимум до 3 часов

function sessionByToken(token) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token))) fail(404, 'SESSION_NOT_FOUND');
  const s = db.prepare('SELECT * FROM tryon_sessions WHERE token_hash=?').get(sha256(token));
  if (!s) fail(404, 'SESSION_NOT_FOUND');
  if (Date.now() > s.expires_at) fail(410, 'SESSION_EXPIRED');
  return s;
}
function touch(s) {
  const exp = Math.min(s.created_at + MAX_LIFE, Math.max(s.expires_at, Date.now() + TTL));
  db.prepare('UPDATE tryon_sessions SET last_seen=?, expires_at=? WHERE id=?').run(Date.now(), exp, s.id);
}
function pushEvent(s, type, data = {}) {
  const ev = JSON.parse(s.events || '[]');
  ev.push({ type, data, at: Date.now() });
  db.prepare('UPDATE tryon_sessions SET events=? WHERE id=?').run(JSON.stringify(ev.slice(-40)), s.id);
}
function resultsFor(sessionId) {
  return db.prepare('SELECT id, kind, image_url image, product_id productId, color_id colorId, created_at createdAt FROM tryon_results WHERE session_id=? ORDER BY id DESC').all(sessionId);
}
function checkProductColor(productId, colorId) {
  const p = S.getProduct(productId);
  if (!p) fail(404, 'PRODUCT_NOT_FOUND');
  const c = colorId ? p.colors.find((x) => x.id === Number(colorId)) : p.colors[0];
  if (!c) fail(404, 'COLOR_NOT_FOUND');
  return { p, c };
}

module.exports = (r) => {
  /** Создание защищённой сессии примерки + QR-код */
  r.post('/api/tryon/sessions', (ctx) => {
    rateLimit(`qr:${ctx.ip}`, 30, 10 * 60000);
    const { p, c } = checkProductColor(ctx.body.productId, ctx.body.colorId);
    const cartId = S.ensureCart(ctx);
    const token = randomToken(24);
    const id = randomToken(9);
    const now = Date.now();
    db.prepare(`INSERT INTO tryon_sessions (id, token_hash, product_id, color_id, cart_id, user_id, owner_key, created_at, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, sha256(token), p.id, c.id, cartId, ctx.user ? ctx.user.id : null, sha256(cartId), now, now + TTL);
    const base = publicBaseUrl(ctx.req);
    const url = `${base}/m/${token}`;
    return { id, token, url, qrSvg: qr.toSvg(url), expiresAt: now + TTL, secureContext: url.startsWith('https://') };
  });

  /** Статус сессии для компьютера (только владелец — по корзине) */
  r.get('/api/tryon/sessions/:id', (ctx) => {
    const s = db.prepare('SELECT * FROM tryon_sessions WHERE id=?').get(ctx.params.id);
    if (!s || !ctx.cookies.ncart || sha256(ctx.cookies.ncart) !== s.owner_key) fail(404, 'SESSION_NOT_FOUND');
    const expired = Date.now() > s.expires_at;
    return { id: s.id, status: expired ? 'expired' : s.status, openedAt: s.opened_at, lastSeen: s.last_seen, expiresAt: s.expires_at, events: JSON.parse(s.events), results: resultsFor(s.id), cart: S.cartView(s.cart_id) };
  });

  /** Телефон открывает ссылку из QR */
  r.get('/api/m/:token', (ctx) => {
    const s = sessionByToken(ctx.params.token);
    if (!s.opened_at) {
      db.prepare("UPDATE tryon_sessions SET opened_at=?, status='connected' WHERE id=?").run(Date.now(), s.id);
      pushEvent(s, 'connected', { ua: String(ctx.req.headers['user-agent'] || '').slice(0, 120) });
    }
    touch(s);
    // Телефон присоединяется к той же корзине, что и компьютер
    const phoneCart = ctx.cookies.ncart;
    if (s.cart_id && phoneCart !== s.cart_id) {
      if (phoneCart && /^[A-Za-z0-9_-]{16,64}$/.test(phoneCart)) {
        db.prepare('SELECT * FROM cart_items WHERE cart_id=?').all(phoneCart).forEach((it) => {
          db.prepare(`INSERT INTO cart_items (cart_id, variant_id, qty) VALUES (?,?,?) ON CONFLICT(cart_id, variant_id) DO UPDATE SET qty=MAX(qty, excluded.qty)`).run(s.cart_id, it.variant_id, it.qty);
        });
      }
      setCookie(ctx.res, 'ncart', s.cart_id, { maxAge: 60 * 86400 });
    }
    if (ctx.user && !s.user_id) db.prepare('UPDATE tryon_sessions SET user_id=? WHERE id=?').run(ctx.user.id, s.id);
    const p = S.getProduct(s.product_id);
    if (!p) fail(404, 'PRODUCT_NOT_FOUND');
    const all = S.loadCatalog();
    const more = all.filter((x) => x.id !== p.id && x.category.slug === p.category.slug).slice(0, 12).map(S.listCard);
    return { session: { id: s.id, expiresAt: s.expires_at, linkedAccount: !!(s.user_id || ctx.user), colorId: s.color_id }, product: p, more, ai: !!aiProvider(), results: resultsFor(s.id) };
  });

  r.post('/api/m/:token/event', (ctx) => {
    const s = sessionByToken(ctx.params.token);
    rateLimit(`ev:${s.id}`, 120, 60000);
    const allowed = ['camera_on', 'camera_error', 'tracking', 'product', 'color', 'size', 'added_to_cart', 'ai_started', 'checkout'];
    if (!allowed.includes(ctx.body.type)) fail(400, 'BAD_EVENT');
    pushEvent(s, ctx.body.type, typeof ctx.body.data === 'object' ? ctx.body.data : {});
    if (ctx.body.type === 'product' && ctx.body.data && ctx.body.data.productId) {
      const { p, c } = checkProductColor(ctx.body.data.productId, ctx.body.data.colorId);
      db.prepare('UPDATE tryon_sessions SET product_id=?, color_id=? WHERE id=?').run(p.id, c.id, s.id);
    }
    touch(s);
    return { ok: true };
  });

  /** Сохранение кадра AR-превью */
  r.post('/api/m/:token/results', (ctx) => {
    const s = sessionByToken(ctx.params.token);
    rateLimit(`res:${s.id}`, 30, 10 * 60000);
    const { p, c } = checkProductColor(ctx.body.productId, ctx.body.colorId);
    const url = saveDataUrlImage(ctx.body.image, 'tryon');
    const userId = s.user_id || (ctx.user ? ctx.user.id : null);
    const res = db.prepare("INSERT INTO tryon_results (user_id, session_id, product_id, color_id, kind, image_url) VALUES (?,?,?,?, 'ar', ?)").run(userId, s.id, p.id, c.id, url);
    touch(s);
    return { id: Number(res.lastInsertRowid), image: url, kind: 'ar', savedToAccount: !!userId };
  });

  // Живая AI-примерка (Decart Lucy V-TON): выдаём браузеру короткоживущий токен
  r.post('/api/tryon/live-token', async (ctx) => {
    rateLimit(`live-ip:${ctx.ip}`, 30, 60 * 60000);
    if (!decart.isConfigured()) fail(503, 'LIVE_NOT_CONFIGURED');
    return decart.clientToken();
  });

  /**
   * Дневной потолок платных AI-примерок на весь сайт. Ключ нейросети один на всех посетителей, а каждая картинка
   * списывается со счёта владельца сайта: без потолка один настойчивый гость потратит весь баланс.
   * AI_DAILY_LIMIT в .env — сколько генераций в сутки (по умолчанию 60, 0 — без потолка).
   * Счётчик живёт в памяти: после перезапуска сервера отсчёт начинается заново.
   */
  const aiDay = { day: '', n: 0 };
  const aiBudget = () => {
    const max = Number(process.env.AI_DAILY_LIMIT ?? 60);
    if (!(max > 0)) return;
    const day = new Date().toISOString().slice(0, 10);
    if (aiDay.day !== day) { aiDay.day = day; aiDay.n = 0; }
    if (aiDay.n >= max) fail(429, 'AI_DAILY_LIMIT');
    aiDay.n += 1;
  };

  /** Настоящая AI-генерация через FASHN или Google Gemini (ключ только на сервере) */
  r.post('/api/m/:token/ai', async (ctx) => {
    const s = sessionByToken(ctx.params.token);
    rateLimit(`ai:${s.id}`, 6, 10 * 60000);
    rateLimit(`ai-ip:${ctx.ip}`, 20, 60 * 60000);
    const { p, c } = checkProductColor(ctx.body.productId, ctx.body.colorId);
    const provider = aiProvider();
    if (!provider) fail(503, 'AI_NOT_CONFIGURED');
    const okImg = (d) => /^data:image\/(png|jpeg|webp);base64,/.test(String(d || '')) && String(d).length < 9e6;
    if (!okImg(ctx.body.personImage) || !okImg(ctx.body.garmentImage)) fail(400, 'INVALID_IMAGE');
    aiBudget();
    pushEvent(s, 'ai_started', { productId: p.id });
    const en = (x) => (x && typeof x === 'object' ? x.en || x.ru || '' : '');
    const out = await provider.tryOn({ personImage: ctx.body.personImage, garmentImage: ctx.body.garmentImage, garmentType: p.type, color: en(c.name), brand: p.brand && p.brand.name, name: en(p.name) });
    let url;
    if (String(out.image).startsWith('data:')) url = saveDataUrlImage(out.image, 'tryon', 12 * 1024 * 1024);
    else {
      const resp = await fetch(out.image, { signal: AbortSignal.timeout(30000) });
      const buf = Buffer.from(await resp.arrayBuffer());
      url = saveDataUrlImage(`data:image/jpeg;base64,${buf.toString('base64')}`, 'tryon', 12 * 1024 * 1024);
    }
    const userId = s.user_id || (ctx.user ? ctx.user.id : null);
    const res = db.prepare("INSERT INTO tryon_results (user_id, session_id, product_id, color_id, kind, image_url) VALUES (?,?,?,?, 'ai', ?)").run(userId, s.id, p.id, c.id, url);
    pushEvent(s, 'ai_done', { productId: p.id });
    touch(s);
    return { id: Number(res.lastInsertRowid), image: url, kind: 'ai', model: out.model, savedToAccount: !!userId };
  });
};
