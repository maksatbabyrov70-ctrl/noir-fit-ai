'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const seed = require('./seed-data');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'noir.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'customer',
  lang TEXT DEFAULT 'ru', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, country TEXT DEFAULT '',
  founded INTEGER, description TEXT NOT NULL DEFAULT '{}', logo_url TEXT, accent TEXT DEFAULT '#ffffff',
  active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '{}', sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, brand_id INTEGER NOT NULL REFERENCES brands(id),
  category_id INTEGER NOT NULL REFERENCES categories(id), gender TEXT NOT NULL DEFAULT 'unisex',
  garment_type TEXT NOT NULL DEFAULT 'tshirt', name TEXT NOT NULL DEFAULT '{}', description TEXT NOT NULL DEFAULT '{}',
  price INTEGER NOT NULL, old_price INTEGER, popularity INTEGER NOT NULL DEFAULT 50, is_new INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS product_colors (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  code TEXT NOT NULL, hex TEXT NOT NULL, name TEXT NOT NULL DEFAULT '{}', sort INTEGER DEFAULT 0,
  UNIQUE(product_id, code));
CREATE TABLE IF NOT EXISTS product_variants (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color_id INTEGER NOT NULL REFERENCES product_colors(id) ON DELETE CASCADE, size TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0, sku TEXT UNIQUE, UNIQUE(color_id, size));
CREATE TABLE IF NOT EXISTS product_images (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color_id INTEGER REFERENCES product_colors(id) ON DELETE CASCADE, url TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'generated', sort INTEGER DEFAULT 0, verified INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS addresses (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT DEFAULT '', recipient TEXT NOT NULL, phone TEXT NOT NULL, city TEXT NOT NULL,
  street TEXT NOT NULL, apt TEXT DEFAULT '', is_default INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, promo_code TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS cart_items (
  id INTEGER PRIMARY KEY, cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL DEFAULT 1, UNIQUE(cart_id, variant_id));
CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY, kind TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, min_total INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, expires_at TEXT, uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, view_key TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  email TEXT DEFAULT '', city TEXT NOT NULL, address TEXT NOT NULL, comment TEXT DEFAULT '',
  payment_method TEXT NOT NULL, payment_status TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, delivery INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL, promo_code TEXT, lang TEXT DEFAULT 'ru', source TEXT DEFAULT 'web',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER, variant_id INTEGER, title TEXT NOT NULL, brand TEXT NOT NULL, color TEXT NOT NULL,
  size TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, image TEXT);
CREATE TABLE IF NOT EXISTS tryon_sessions (
  id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color_id INTEGER, cart_id TEXT, user_id INTEGER, owner_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, opened_at INTEGER, last_seen INTEGER, events TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS tryon_results (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, session_id TEXT,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, color_id INTEGER, kind TEXT NOT NULL,
  image_url TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_images_product ON product_images(product_id, color_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
`);

// миграции: подпись (источник/автор) и проверка соответствия фото товару
{
  const cols = db.prepare('PRAGMA table_info(product_images)').all().map((c) => c.name);
  if (!cols.includes('credit')) db.exec('ALTER TABLE product_images ADD COLUMN credit TEXT');
  // match: exact | brand | similar | generated; checks: {brand, model, color, type, noForeignLogo}
  if (!cols.includes('match')) db.exec('ALTER TABLE product_images ADD COLUMN match TEXT');
  if (!cols.includes('checks')) db.exec('ALTER TABLE product_images ADD COLUMN checks TEXT');
  if (!cols.includes('checked_at')) db.exec('ALTER TABLE product_images ADD COLUMN checked_at TEXT');
}

const J = (o) => JSON.stringify(o);
const slugify = (s) => String(s).toLowerCase().replace(/'/g, '').replace(/&/g, '-and-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [alg, s, h] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(s, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(h, 'hex'));
}

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function imageUrlsFor(type, hex) {
  return [`/media/garment/${type}/${hex}.svg?view=front`, `/media/garment/${type}/${hex}.svg?view=detail`];
}

function addColorWithVariants(productId, code, hex, name, sizes, sort, type, stockFn, { noGenerated = false } = {}) {
  const c = db.prepare('INSERT INTO product_colors (product_id, code, hex, name, sort) VALUES (?,?,?,?,?)')
    .run(productId, code, hex, J(name), sort);
  const colorId = Number(c.lastInsertRowid);
  sizes.forEach((s, i) => {
    db.prepare('INSERT INTO product_variants (product_id, color_id, size, stock, sku) VALUES (?,?,?,?,?)')
      .run(productId, colorId, s, stockFn(i), `NF-${productId}-${code}-${s}`.toUpperCase().replace(/\s+/g, ''));
  });
  if (!noGenerated) imageUrlsFor(type, hex).forEach((u, i) => {
    db.prepare("INSERT INTO product_images (product_id, color_id, url, kind, sort, match) VALUES (?,?,?, 'generated', ?, 'generated')").run(productId, colorId, u, i);
  });
  return colorId;
}

function seedCatalog() {
  const brandIds = {};
  seed.BRANDS.forEach((b) => {
    const r = db.prepare('INSERT INTO brands (slug, name, country, founded, description, accent) VALUES (?,?,?,?,?,?)')
      .run(b.slug, b.name, b.country, b.founded, J({ ru: b.d[0], ky: b.d[1], en: b.d[2] }), b.accent);
    brandIds[b.slug] = Number(r.lastInsertRowid);
  });
  const catIds = {};
  seed.CATEGORIES.forEach((c, i) => {
    const r = db.prepare('INSERT INTO categories (slug, name, sort) VALUES (?,?,?)').run(c[0], J({ ru: c[1], ky: c[2], en: c[3] }), i);
    catIds[c[0]] = Number(r.lastInsertRowid);
  });
  let k = 0;
  seed.PRODUCTS.forEach((p) => {
    const r = db.prepare(`INSERT INTO products (slug, brand_id, category_id, gender, garment_type, name, description, price, old_price, popularity, is_new)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(slugify(p.en), brandIds[p.brand], catIds[p.cat], p.gender, p.type,
      J({ ru: p.ru, ky: p.ky, en: p.en }), J(seed.describe([p.en, p.ru, p.ky], p.mat)), p.price, p.old || null, p.pop, p.isNew);
    const pid = Number(r.lastInsertRowid);
    // только цвета, для которых есть настоящее фото — никаких нарисованных вариантов в каталоге
    p.colors.filter(([, photo], i) => photo || (p.own && i === 0)).forEach(([code, photo], ci) => {
      const [hex, cru, cky, cen] = seed.COLORS[code];
      const colorId = addColorWithVariants(pid, code, hex, { ru: cru, ky: cky, en: cen }, seed.SIZES[p.sizes], ci, p.type,
        (i) => ((k++ * 7 + i * 3) % 11 === 0 ? 0 : 3 + ((k + i) % 9)), { noGenerated: !!photo });
      if (photo) {
        // проверенные фото с Pexels (главное + дополнительные того же цвета); демо-изображение — запасное, если фото не загрузится
        const fallback = imageUrlsFor(p.type, hex)[0];
        [{ id: photo.id, author: photo.author, focus: photo.focus }, ...(photo.more || [])].forEach((ph, i) => {
          db.prepare("INSERT INTO product_images (product_id, color_id, url, kind, sort, credit, match, checks, checked_at) VALUES (?,?,?, 'photo', ?, ?, ?, ?, datetime('now'))")
            .run(pid, colorId, seed.pexelsImage(ph.id, fallback), i - 10, J({ source: 'Pexels', author: ph.author || '', page: seed.pexelsPage(ph.id), match: photo.match, ...(ph.focus ? { focus: ph.focus } : {}) }), photo.match, J(seed.CHECKS[photo.match]));
        });
      }
    });
  });
}

function seedIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) n FROM products').get().n;
  const v = db.prepare("SELECT value FROM app_meta WHERE key='catalog_version'").get();
  if (n > 0 && v && Number(v.value) >= seed.CATALOG_VERSION) return false;
  tx(() => {
    if (n > 0) {
      // обновление каталога до новой версии: заказы, пользователи и адреса сохраняются (в заказах хранится снимок товара)
      ['cart_items', 'favorites', 'tryon_sessions', 'product_images', 'product_variants', 'product_colors', 'products', 'categories', 'brands'].forEach((tbl) => db.exec(`DELETE FROM ${tbl}`));
      console.log(`[seed] Каталог обновлён до версии ${seed.CATALOG_VERSION} (реальные модели и фото Pexels)`);
    }
    seedCatalog();
    if (!db.prepare('SELECT 1 FROM promo_codes LIMIT 1').get()) {
      seed.PROMOS.forEach((pr) => db.prepare('INSERT INTO promo_codes (code, kind, value, min_total) VALUES (?,?,?,?)').run(pr.code, pr.kind, pr.value, pr.min_total));
    }
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('catalog_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(seed.CATALOG_VERSION));
  });
  return true;
}

function ensureUsers() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@noirfit.kg').toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email=?').get(adminEmail);
  if (!exists) {
    const pw = process.env.ADMIN_PASSWORD || 'NoirAdmin2026';
    db.prepare("INSERT INTO users (email, pass_hash, name, role) VALUES (?,?,?, 'admin')").run(adminEmail, hashPassword(pw), 'Administrator');
    console.log(`[seed] Администратор: ${adminEmail} / ${process.env.ADMIN_PASSWORD ? '(пароль из .env)' : pw}`);
  }
  if (!db.prepare('SELECT id FROM users WHERE email=?').get('demo@noirfit.kg')) {
    db.prepare('INSERT INTO users (email, pass_hash, name, phone) VALUES (?,?,?,?)').run('demo@noirfit.kg', hashPassword('demo12345'), 'Demo Customer', '+996 700 000 000');
  }
}

seedIfEmpty();
ensureUsers();

module.exports = { db, tx, J, slugify, hashPassword, verifyPassword, addColorWithVariants, imageUrlsFor, DB_PATH };
