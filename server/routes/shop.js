'use strict';
const crypto = require('crypto');
const { db, tx } = require('../db');
const { fail, rateLimit, randomToken } = require('../http');
const S = require('../services');
const payments = require('../lib/payments');
const { orderPublic } = require('./account');

const PHONE_RE = /^\+?[0-9\s()-]{9,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PAYMENT_METHODS = ['cash', 'card_courier', 'online', 'transfer'];

function orderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const rnd = Array.from(crypto.randomBytes(5), (b) => alphabet[b % alphabet.length]).join('');
    const n = `NF-${ymd}-${rnd}`;
    if (!db.prepare('SELECT 1 FROM orders WHERE number=?').get(n)) return n;
  }
}

module.exports = (r) => {
  r.get('/api/cart', (ctx) => S.cartView(S.ensureCart(ctx)));

  r.post('/api/cart/items', (ctx) => {
    const id = S.ensureCart(ctx);
    S.addToCart(id, ctx.body.variantId, ctx.body.qty);
    return S.cartView(id);
  });

  r.patch('/api/cart/items/:id', (ctx) => {
    const cartId = S.ensureCart(ctx);
    const it = db.prepare('SELECT * FROM cart_items WHERE id=? AND cart_id=?').get(Number(ctx.params.id), cartId);
    if (!it) fail(404, 'CART_ITEM_NOT_FOUND');
    let variantId = it.variant_id;
    if (ctx.body.variantId && Number(ctx.body.variantId) !== it.variant_id) {
      // смена размера/цвета: только варианты того же товара
      const cur = db.prepare('SELECT product_id FROM product_variants WHERE id=?').get(it.variant_id);
      const nv = db.prepare('SELECT * FROM product_variants WHERE id=? AND product_id=?').get(Number(ctx.body.variantId), cur.product_id);
      if (!nv) fail(404, 'VARIANT_NOT_FOUND');
      variantId = nv.id;
    }
    const v = db.prepare('SELECT * FROM product_variants WHERE id=?').get(variantId);
    const qty = Math.max(1, Math.min(20, Number(ctx.body.qty ?? it.qty) || 1));
    if (qty > v.stock) fail(409, v.stock > 0 ? 'NOT_ENOUGH_STOCK' : 'OUT_OF_STOCK', { stock: v.stock });
    tx(() => {
      if (variantId !== it.variant_id) {
        const dup = db.prepare('SELECT * FROM cart_items WHERE cart_id=? AND variant_id=?').get(cartId, variantId);
        if (dup) {
          db.prepare('UPDATE cart_items SET qty=? WHERE id=?').run(Math.min(v.stock, dup.qty + qty), dup.id);
          db.prepare('DELETE FROM cart_items WHERE id=?').run(it.id);
          return;
        }
      }
      db.prepare('UPDATE cart_items SET variant_id=?, qty=? WHERE id=?').run(variantId, qty, it.id);
    });
    return S.cartView(cartId);
  });

  r.delete('/api/cart/items/:id', (ctx) => {
    const cartId = S.ensureCart(ctx);
    db.prepare('DELETE FROM cart_items WHERE id=? AND cart_id=?').run(Number(ctx.params.id), cartId);
    return S.cartView(cartId);
  });

  r.post('/api/cart/promo', (ctx) => {
    rateLimit(`promo:${ctx.ip}`, 30, 10 * 60000);
    const cartId = S.ensureCart(ctx);
    const p = S.validPromo(ctx.body.code);
    if (!p) fail(404, 'PROMO_INVALID');
    const view = S.cartView(cartId);
    if (view.subtotal < p.min_total) fail(422, 'PROMO_MIN_TOTAL', { minTotal: p.min_total });
    db.prepare('UPDATE carts SET promo_code=? WHERE id=?').run(p.code, cartId);
    return S.cartView(cartId);
  });
  r.delete('/api/cart/promo', (ctx) => {
    const cartId = S.ensureCart(ctx);
    db.prepare('UPDATE carts SET promo_code=NULL WHERE id=?').run(cartId);
    return S.cartView(cartId);
  });

  /* Оформление заказа */
  r.post('/api/orders', (ctx) => {
    rateLimit(`order:${ctx.ip}`, 15, 10 * 60000);
    const cartId = S.ensureCart(ctx);
    const cart = S.cartView(cartId);
    if (!cart.items.length) fail(422, 'CART_EMPTY');
    if (cart.promo && cart.promo.error) fail(422, cart.promo.error);
    const b = ctx.body;
    const f = {
      name: String(b.name || '').trim().slice(0, 80), phone: String(b.phone || '').trim().slice(0, 25),
      email: String(b.email || '').trim().toLowerCase().slice(0, 120), city: String(b.city || '').trim().slice(0, 60),
      address: String(b.address || '').trim().slice(0, 200), comment: String(b.comment || '').trim().slice(0, 500),
      payment: String(b.paymentMethod || ''),
    };
    const errors = {};
    if (f.name.length < 2) errors.name = 'REQUIRED';
    if (!PHONE_RE.test(f.phone)) errors.phone = 'INVALID_PHONE';
    if (f.email && !EMAIL_RE.test(f.email)) errors.email = 'INVALID_EMAIL';
    if (f.city.length < 2) errors.city = 'REQUIRED';
    if (f.address.length < 5) errors.address = 'REQUIRED';
    if (!PAYMENT_METHODS.includes(f.payment)) errors.paymentMethod = 'REQUIRED';
    if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
    if (f.payment === 'online' && !payments.isOnlineAvailable()) fail(422, 'PAYMENT_NOT_CONFIGURED', { paymentMethod: 'PAYMENT_NOT_CONFIGURED' });
    // перевод по QR — только пока продавец включил его в разделе «Оплата»
    if (f.payment === 'transfer' && !S.payTransfer().enabled) fail(422, 'TRANSFER_NOT_CONFIGURED', { paymentMethod: 'TRANSFER_NOT_CONFIGURED' });

    const cartRow = db.prepare('SELECT * FROM carts WHERE id=?').get(cartId);
    const userId = ctx.user ? ctx.user.id : cartRow.user_id || null;
    const lang = ['ru', 'ky', 'en'].includes(b.lang) ? b.lang : 'ru';
    const source = b.source === 'qr' ? 'qr' : 'web';

    const result = tx(() => {
      // повторная проверка остатков внутри транзакции
      for (const it of cart.items) {
        const v = db.prepare('SELECT stock FROM product_variants WHERE id=?').get(it.variantId);
        if (!v || v.stock < it.qty) fail(409, 'NOT_ENOUGH_STOCK', { variantId: it.variantId, stock: v ? v.stock : 0 });
      }
      const number = orderNumber();
      const viewKey = randomToken(12);
      // перевод: заказ ждёт, пока продавец сам не увидит деньги в банке и не подтвердит оплату
      const payStatus = f.payment === 'online' ? 'awaiting_payment' : f.payment === 'transfer' ? 'awaiting_transfer' : 'pay_on_delivery';
      const o = db.prepare(`INSERT INTO orders (number, view_key, user_id, name, phone, email, city, address, comment, payment_method, payment_status,
        subtotal, discount, delivery, total, promo_code, lang, source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(number, viewKey, userId, f.name, f.phone, f.email, f.city, f.address, f.comment, f.payment, payStatus,
          cart.subtotal, cart.discount, cart.delivery, cart.total, cart.promo ? cart.promo.code : null, lang, source);
      const orderId = Number(o.lastInsertRowid);
      cart.items.forEach((it) => {
        db.prepare('INSERT INTO order_items (order_id, product_id, variant_id, title, brand, color, size, qty, price, image) VALUES (?,?,?,?,?,?,?,?,?,?)')
          .run(orderId, it.product.id, it.variantId, JSON.stringify(it.product.name), it.product.brand.name, JSON.stringify(it.color.name), it.size, it.qty, it.product.price, it.image);
        db.prepare('UPDATE product_variants SET stock=stock-? WHERE id=?').run(it.qty, it.variantId);
        db.prepare('UPDATE products SET popularity=MIN(100, popularity+1) WHERE id=?').run(it.product.id);
      });
      if (cart.promo) db.prepare('UPDATE promo_codes SET uses=uses+1 WHERE code=?').run(cart.promo.code);
      db.prepare('DELETE FROM cart_items WHERE cart_id=?').run(cartId);
      db.prepare('UPDATE carts SET promo_code=NULL WHERE id=?').run(cartId);
      if (ctx.user && b.saveAddress) {
        const exists = db.prepare('SELECT 1 FROM addresses WHERE user_id=? AND city=? AND street=?').get(ctx.user.id, f.city, f.address);
        if (!exists) {
          const cnt = db.prepare('SELECT COUNT(*) n FROM addresses WHERE user_id=?').get(ctx.user.id).n;
          if (cnt < 10) db.prepare('INSERT INTO addresses (user_id, label, recipient, phone, city, street, is_default) VALUES (?,?,?,?,?,?,?)').run(ctx.user.id, '', f.name, f.phone, f.city, f.address, cnt === 0 ? 1 : 0);
        }
      }
      return { number, viewKey };
    });
    return result;
  });

  r.get('/api/orders/:number', (ctx) => {
    const o = db.prepare('SELECT * FROM orders WHERE number=?').get(ctx.params.number);
    if (!o) fail(404, 'ORDER_NOT_FOUND');
    const owner = ctx.user && (ctx.user.id === o.user_id || ctx.user.role === 'admin');
    if (!owner && ctx.query.k !== o.view_key) fail(404, 'ORDER_NOT_FOUND');
    return { ...orderPublic(o), items: db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id) };
  });
};
