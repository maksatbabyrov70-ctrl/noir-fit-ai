'use strict';
const { db, tx, J, slugify } = require('../db');
const { fail, saveDataUrlImage, removeUpload } = require('../http');
const S = require('../services');
const { TYPES, clampHex } = require('../lib/garments');
const { orderPublic } = require('./account');

const requireAdmin = (ctx) => { if (!ctx.user) fail(401, 'AUTH_REQUIRED'); if (ctx.user.role !== 'admin') fail(403, 'FORBIDDEN'); };
const STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const GENDERS = ['men', 'women', 'unisex'];
const tri = (o, max = 200) => ({ ru: String(o?.ru || '').trim().slice(0, max), ky: String(o?.ky || '').trim().slice(0, max), en: String(o?.en || '').trim().slice(0, max) });
const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);

function validateProduct(b) {
  const errors = {};
  const name = tri(b.name, 160), description = tri(b.description, 2000);
  if (!name.ru || !name.en || !name.ky) errors.name = 'ALL_LANGS_REQUIRED';
  const brand = db.prepare('SELECT * FROM brands WHERE id=?').get(int(b.brandId));
  if (!brand) errors.brandId = 'REQUIRED';
  const cat = db.prepare('SELECT * FROM categories WHERE id=?').get(int(b.categoryId));
  if (!cat) errors.categoryId = 'REQUIRED';
  if (!GENDERS.includes(b.gender)) errors.gender = 'REQUIRED';
  if (!TYPES.includes(b.type)) errors.type = 'REQUIRED';
  const price = int(b.price, -1);
  if (price <= 0) errors.price = 'INVALID';
  const oldPrice = b.oldPrice ? int(b.oldPrice, 0) : null;
  if (oldPrice != null && oldPrice <= price) errors.oldPrice = 'OLD_PRICE_LOWER';
  const colors = Array.isArray(b.colors) ? b.colors : [];
  if (!colors.length) errors.colors = 'REQUIRED';
  const codes = new Set();
  colors.forEach((c, i) => {
    const code = slugify(c.code || c.name?.en || '');
    if (!code || codes.has(code)) errors[`colors.${i}.code`] = 'INVALID';
    codes.add(code);
    if (!/^#?[0-9a-fA-F]{6}$/.test(c.hex || '')) errors[`colors.${i}.hex`] = 'INVALID';
    if (!Array.isArray(c.variants) || !c.variants.length) errors[`colors.${i}.variants`] = 'REQUIRED';
  });
  // Защита от несоответствия: название товара должно содержать название своего бренда, а не чужого
  if (brand && name.en) {
    const others = db.prepare('SELECT name FROM brands WHERE id<>?').all(brand.id).map((x) => x.name.toLowerCase());
    const low = name.en.toLowerCase();
    const foreign = others.find((o) => o.length > 2 && new RegExp(`(^|[^a-z])${o.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}([^a-z]|$)`).test(low));
    if (foreign && !low.includes(brand.name.toLowerCase())) errors.name = 'NAME_BRAND_MISMATCH';
  }
  if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
  return { name, description, brand, cat, price, oldPrice, colors, popularity: Math.max(0, Math.min(100, int(b.popularity, 50))), isNew: b.isNew ? 1 : 0, active: b.active === false ? 0 : 1 };
}

function saveColors(productId, type, colors) {
  const keepIds = [];
  colors.forEach((c, i) => {
    const code = slugify(c.code || c.name?.en);
    const hex = clampHex(c.hex);
    let colorId = c.id ? db.prepare('SELECT id, hex FROM product_colors WHERE id=? AND product_id=?').get(int(c.id), productId) : null;
    if (colorId) {
      const prevHex = colorId.hex;
      db.prepare('UPDATE product_colors SET code=?, hex=?, name=?, sort=? WHERE id=?').run(code, hex, J(tri(c.name, 40)), i, colorId.id);
      // сгенерированные изображения пересобираются под новый цвет
      if (prevHex !== hex) {
        db.prepare("UPDATE product_images SET url=REPLACE(url, ?, ?) WHERE color_id=? AND kind='generated'").run(`/${prevHex}.svg`, `/${hex}.svg`, colorId.id);
      }
      colorId = colorId.id;
    } else {
      const res = db.prepare('INSERT INTO product_colors (product_id, code, hex, name, sort) VALUES (?,?,?,?,?)').run(productId, code, hex, J(tri(c.name, 40)), i);
      colorId = Number(res.lastInsertRowid);
      [`/media/garment/${type}/${hex}.svg?view=front`, `/media/garment/${type}/${hex}.svg?view=detail`].forEach((u, k) =>
        db.prepare("INSERT INTO product_images (product_id, color_id, url, kind, sort) VALUES (?,?,?, 'generated', ?)").run(productId, colorId, u, k));
    }
    keepIds.push(colorId);
    const keepVar = [];
    c.variants.forEach((v) => {
      const size = String(v.size || '').trim().toUpperCase().slice(0, 12);
      if (!size) return;
      const stock = Math.max(0, int(v.stock));
      const ex = db.prepare('SELECT id FROM product_variants WHERE color_id=? AND size=?').get(colorId, size);
      if (ex) { db.prepare('UPDATE product_variants SET stock=? WHERE id=?').run(stock, ex.id); keepVar.push(ex.id); }
      else {
        const r = db.prepare('INSERT INTO product_variants (product_id, color_id, size, stock, sku) VALUES (?,?,?,?,?)')
          .run(productId, colorId, size, stock, `NF-${productId}-${code}-${size}`.toUpperCase().replace(/\s+/g, '') + (db.prepare('SELECT 1 FROM product_variants WHERE sku=?').get(`NF-${productId}-${code}-${size}`.toUpperCase().replace(/\s+/g, '')) ? `-${Date.now() % 1e5}` : ''));
        keepVar.push(Number(r.lastInsertRowid));
      }
    });
    db.prepare(`DELETE FROM product_variants WHERE color_id=? AND id NOT IN (${keepVar.map(() => '?').join(',') || 'NULL'})`).run(colorId, ...keepVar);
  });
  const gone = db.prepare(`SELECT id FROM product_colors WHERE product_id=? AND id NOT IN (${keepIds.map(() => '?').join(',')})`).all(productId, ...keepIds);
  gone.forEach((g) => {
    db.prepare('SELECT url FROM product_images WHERE color_id=?').all(g.id).forEach((im) => removeUpload(im.url));
    db.prepare('DELETE FROM product_colors WHERE id=?').run(g.id);
  });
}

/** Проверка соответствия фото товару: что подтвердил администратор → уровень соответствия */
const CHECK_KEYS = ['brand', 'model', 'color', 'type', 'noForeignLogo'];
function photoChecks(body) {
  let c = body.checks;
  if (!c && body.confirmMatch) c = { brand: true, model: true, color: true, type: true, noForeignLogo: true };
  if (!c || typeof c !== 'object') fail(422, 'VALIDATION_ERROR', { confirmMatch: 'CONFIRM_PHOTO_MATCH' });
  const checks = Object.fromEntries(CHECK_KEYS.map((k) => [k, !!c[k]]));
  // Фото с чужим логотипом, другим цветом или другим типом вещи не допускается
  if (!checks.noForeignLogo) fail(422, 'VALIDATION_ERROR', { checks: 'PHOTO_FOREIGN_LOGO' });
  if (!checks.color || !checks.type) fail(422, 'VALIDATION_ERROR', { checks: 'PHOTO_COLOR_TYPE_MISMATCH' });
  const match = checks.brand && checks.model ? 'exact' : checks.brand ? 'brand' : 'similar';
  return { checks, match };
}

function adminProduct(id) {
  const p = S.getProduct(id, { includeInactive: true, includeUnverified: true });
  if (!p) fail(404, 'PRODUCT_NOT_FOUND');
  const row = db.prepare('SELECT brand_id, category_id FROM products WHERE id=?').get(p.id);
  const images = db.prepare('SELECT id, color_id colorId, url, kind, sort, verified, match, checks, checked_at checkedAt, credit FROM product_images WHERE product_id=? ORDER BY color_id, sort, id').all(p.id)
    .map((im) => ({ ...im, checks: im.checks ? S.P(im.checks) : null, credit: im.credit ? S.P(im.credit) : null }));
  return { ...p, brandId: row.brand_id, categoryId: row.category_id, allImages: images };
}

module.exports = (r) => {
  r.get('/api/admin/stats', requireAdmin, () => {
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    return {
      products: one('SELECT COUNT(*) n FROM products WHERE active=1').n,
      brands: one('SELECT COUNT(*) n FROM brands').n,
      orders: one('SELECT COUNT(*) n FROM orders').n,
      newOrders: one("SELECT COUNT(*) n FROM orders WHERE status='new'").n,
      revenue: one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status<>'cancelled'").s,
      users: one("SELECT COUNT(*) n FROM users WHERE role='customer'").n,
      lowStock: db.prepare(`SELECT v.id, v.size, v.stock, p.name, p.id productId, c.name color FROM product_variants v JOIN products p ON p.id=v.product_id
        JOIN product_colors c ON c.id=v.color_id WHERE v.stock<=2 AND p.active=1 ORDER BY v.stock LIMIT 12`).all().map((x) => ({ ...x, name: S.P(x.name), color: S.P(x.color) })),
      tryons: one('SELECT COUNT(*) n FROM tryon_results').n,
      qrSessions: one('SELECT COUNT(*) n FROM tryon_sessions').n,
      recentOrders: db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 6').all().map(orderPublic),
    };
  });

  /* Товары */
  r.get('/api/admin/products', requireAdmin, () => S.loadCatalog({ includeInactive: true, includeUnverified: true })
    .sort((a, b) => b.id - a.id).map((p) => ({ ...S.listCard(p), active: p.active, stock: p.stock, colorsCount: p.colors.length })));
  r.get('/api/admin/products/:id', requireAdmin, (ctx) => adminProduct(ctx.params.id));

  r.post('/api/admin/products', requireAdmin, (ctx) => {
    const v = validateProduct(ctx.body);
    let slug = slugify(ctx.body.slug || v.name.en);
    if (db.prepare('SELECT 1 FROM products WHERE slug=?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const id = tx(() => {
      const res = db.prepare(`INSERT INTO products (slug, brand_id, category_id, gender, garment_type, name, description, price, old_price, popularity, is_new, active)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(slug, v.brand.id, v.cat.id, ctx.body.gender, ctx.body.type, J(v.name), J(v.description), v.price, v.oldPrice, v.popularity, v.isNew, v.active);
      const pid = Number(res.lastInsertRowid);
      saveColors(pid, ctx.body.type, v.colors);
      return pid;
    });
    return adminProduct(id);
  });

  r.put('/api/admin/products/:id', requireAdmin, (ctx) => {
    const cur = db.prepare('SELECT * FROM products WHERE id=?').get(int(ctx.params.id));
    if (!cur) fail(404, 'PRODUCT_NOT_FOUND');
    const v = validateProduct(ctx.body);
    tx(() => {
      db.prepare(`UPDATE products SET brand_id=?, category_id=?, gender=?, garment_type=?, name=?, description=?, price=?, old_price=?, popularity=?, is_new=?, active=? WHERE id=?`)
        .run(v.brand.id, v.cat.id, ctx.body.gender, ctx.body.type, J(v.name), J(v.description), v.price, v.oldPrice, v.popularity, v.isNew, v.active, cur.id);
      if (cur.garment_type !== ctx.body.type) {
        db.prepare("UPDATE product_images SET url=REPLACE(url, ?, ?) WHERE product_id=? AND kind='generated'").run(`/garment/${cur.garment_type}/`, `/garment/${ctx.body.type}/`, cur.id);
      }
      saveColors(cur.id, ctx.body.type, v.colors);
    });
    return adminProduct(cur.id);
  });

  r.delete('/api/admin/products/:id', requireAdmin, (ctx) => {
    const id = int(ctx.params.id);
    const used = db.prepare('SELECT 1 FROM order_items WHERE product_id=? LIMIT 1').get(id);
    if (used) { db.prepare('UPDATE products SET active=0 WHERE id=?').run(id); return { result: 'deactivated' }; }
    db.prepare("SELECT url FROM product_images WHERE product_id=? AND kind='upload'").all(id).forEach((im) => removeUpload(im.url));
    db.prepare('DELETE FROM products WHERE id=?').run(id);
    return { result: 'deleted' };
  });

  /* Фотографии: каждая загрузка привязывается к конкретному цвету товара */
  r.post('/api/admin/products/:id/images', requireAdmin, (ctx) => {
    const p = db.prepare('SELECT p.*, b.name brand_name FROM products p JOIN brands b ON b.id=p.brand_id WHERE p.id=?').get(int(ctx.params.id));
    if (!p) fail(404, 'PRODUCT_NOT_FOUND');
    const colorId = int(ctx.body.colorId, 0);
    if (!db.prepare('SELECT 1 FROM product_colors WHERE id=? AND product_id=?').get(colorId, p.id)) fail(422, 'VALIDATION_ERROR', { colorId: 'REQUIRED' });
    const { checks, match } = photoChecks(ctx.body);
    // Имя файла с названием чужого бренда — явный признак ошибки
    const fname = String(ctx.body.fileName || '').toLowerCase();
    if (fname && !ctx.body.force) {
      const other = db.prepare('SELECT name, slug FROM brands WHERE id<>?').all(p.brand_id)
        .find((b) => [b.slug, b.name.toLowerCase().replace(/[^a-z0-9]/g, '')].some((k) => k.length > 2 && fname.replace(/[^a-z0-9]/g, '').includes(k.replace(/-/g, ''))));
      if (other && !fname.replace(/[^a-z0-9]/g, '').includes(p.brand_name.toLowerCase().replace(/[^a-z0-9]/g, ''))) fail(422, 'PHOTO_BRAND_MISMATCH', { brand: other.name });
    }
    const url = saveDataUrlImage(ctx.body.dataUrl, `products/${p.id}`);
    const sort = db.prepare('SELECT COALESCE(MIN(sort),0)-1 s FROM product_images WHERE color_id=?').get(colorId).s;
    db.prepare("INSERT INTO product_images (product_id, color_id, url, kind, sort, verified, match, checks, checked_at) VALUES (?,?,?,?,?, 1, ?, ?, datetime('now'))")
      .run(p.id, colorId, url, ctx.body.forAr ? 'cutout' : 'upload', sort, match, J(checks));
    return adminProduct(p.id);
  });
  r.put('/api/admin/images/:id', requireAdmin, (ctx) => {
    const im = db.prepare('SELECT * FROM product_images WHERE id=?').get(int(ctx.params.id));
    if (!im) fail(404, 'NOT_FOUND');
    if (ctx.body.colorId !== undefined) {
      if (!db.prepare('SELECT 1 FROM product_colors WHERE id=? AND product_id=?').get(int(ctx.body.colorId), im.product_id)) fail(422, 'VALIDATION_ERROR', { colorId: 'REQUIRED' });
      db.prepare('UPDATE product_images SET color_id=? WHERE id=?').run(int(ctx.body.colorId), im.id);
    }
    if (ctx.body.makeMain) {
      const min = db.prepare('SELECT COALESCE(MIN(sort),0) s FROM product_images WHERE color_id IS ?').get(im.color_id).s;
      db.prepare('UPDATE product_images SET sort=? WHERE id=?').run(min - 1, im.id);
    }
    if (ctx.body.checks !== undefined) {
      // повторная проверка: при несоответствии фото сразу скрывается с витрины
      const c = Object.fromEntries(CHECK_KEYS.map((k) => [k, !!(ctx.body.checks || {})[k]]));
      const ok = c.color && c.type && c.noForeignLogo;
      const match = !ok ? 'rejected' : c.brand && c.model ? 'exact' : c.brand ? 'brand' : 'similar';
      db.prepare("UPDATE product_images SET checks=?, match=?, checked_at=datetime('now'), verified=? WHERE id=?").run(J(c), match, ok ? 1 : 0, im.id);
    } else if (ctx.body.verified !== undefined) db.prepare('UPDATE product_images SET verified=? WHERE id=?').run(ctx.body.verified ? 1 : 0, im.id);
    return adminProduct(im.product_id);
  });
  r.delete('/api/admin/images/:id', requireAdmin, (ctx) => {
    const im = db.prepare('SELECT * FROM product_images WHERE id=?').get(int(ctx.params.id));
    if (!im) fail(404, 'NOT_FOUND');
    const left = db.prepare('SELECT COUNT(*) n FROM product_images WHERE color_id IS ? AND id<>? AND verified=1').get(im.color_id, im.id).n;
    if (!left && !ctx.query.force) fail(422, 'LAST_IMAGE_OF_COLOR');
    db.prepare('DELETE FROM product_images WHERE id=?').run(im.id);
    removeUpload(im.url);
    return adminProduct(im.product_id);
  });

  /** Аудит фото: цвета без фото, товары только со сгенерированными изображениями, непроверенные фото */
  r.get('/api/admin/photo-audit', requireAdmin, () => {
    const all = S.loadCatalog({ includeInactive: true, includeUnverified: true });
    const noImages = [], generatedOnly = [];
    all.forEach((p) => p.colors.forEach((c) => {
      const own = db.prepare('SELECT kind, verified FROM product_images WHERE color_id=?').all(c.id);
      const entry = { productId: p.id, slug: p.slug, name: p.name, brand: p.brand.name, color: c.name, hex: c.hex };
      if (!own.filter((i) => i.verified).length) noImages.push(entry);
      else if (!own.some((i) => i.kind !== 'generated')) generatedOnly.push(entry);
    }));
    const unverified = db.prepare('SELECT i.id, i.url, i.product_id productId, i.match, p.name FROM product_images i JOIN products p ON p.id=i.product_id WHERE i.verified=0').all().map((x) => ({ ...x, name: S.P(x.name) }));
    // уровень соответствия главного фото каждого цвета: точная модель / бренд / иллюстрация
    const byMatch = { exact: 0, brand: 0, similar: 0, generated: 0 };
    const needOfficial = [];
    all.forEach((p) => p.colors.forEach((c) => {
      const main = db.prepare('SELECT match, kind FROM product_images WHERE color_id=? AND verified=1 ORDER BY sort, id LIMIT 1').get(c.id);
      if (!main) return;
      const m = main.match || (main.kind === 'generated' ? 'generated' : 'similar');
      byMatch[m] = (byMatch[m] || 0) + 1;
      if (m !== 'exact') needOfficial.push({ productId: p.id, slug: p.slug, name: p.name, brand: p.brand.name, color: c.name, hex: c.hex, match: m, image: c.images[0] ? c.images[0].url : null });
    }));
    return { noImages, generatedOnly, unverified, byMatch, needOfficial, total: all.reduce((s, p) => s + p.colors.length, 0) };
  });

  /* Склад и цены: быстрое редактирование цены, старой цены, активности и остатков по каждому размеру */
  const inventoryRow = (p) => ({
    id: p.id, slug: p.slug, name: p.name, brand: p.brand, category: p.category, price: p.price, oldPrice: p.oldPrice, active: p.active,
    image: p.image, stock: p.stock,
    colors: p.colors.map((c) => ({ id: c.id, name: c.name, hex: c.hex, variants: c.variants.map((v) => ({ id: v.id, size: v.size, stock: v.stock, sku: v.sku })) })),
  });
  r.get('/api/admin/inventory', requireAdmin, () => S.loadCatalog({ includeInactive: true, includeUnverified: true }).sort((a, b) => a.brand.name.localeCompare(b.brand.name) || a.id - b.id).map(inventoryRow));
  r.patch('/api/admin/inventory/:id', requireAdmin, (ctx) => {
    const cur = db.prepare('SELECT * FROM products WHERE id=?').get(int(ctx.params.id));
    if (!cur) fail(404, 'PRODUCT_NOT_FOUND');
    const b = ctx.body, errors = {};
    const price = b.price === undefined ? cur.price : int(b.price, -1);
    if (price <= 0) errors.price = 'INVALID';
    const oldPrice = b.oldPrice === undefined ? cur.old_price : (b.oldPrice ? int(b.oldPrice, 0) : null);
    if (oldPrice != null && oldPrice <= price) errors.oldPrice = 'OLD_PRICE_LOWER';
    const stocks = b.stocks && typeof b.stocks === 'object' ? b.stocks : {};
    Object.entries(stocks).forEach(([vid, n]) => {
      if (!db.prepare('SELECT 1 FROM product_variants WHERE id=? AND product_id=?').get(int(vid), cur.id)) errors[`stock.${vid}`] = 'NOT_FOUND';
      else if (!Number.isFinite(Number(n)) || Number(n) < 0 || Number(n) > 100000) errors[`stock.${vid}`] = 'INVALID';
    });
    if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
    tx(() => {
      db.prepare('UPDATE products SET price=?, old_price=?, active=? WHERE id=?').run(price, oldPrice, b.active === undefined ? cur.active : (b.active ? 1 : 0), cur.id);
      Object.entries(stocks).forEach(([vid, n]) => db.prepare('UPDATE product_variants SET stock=? WHERE id=?').run(Math.round(Number(n)), int(vid)));
    });
    return inventoryRow(S.getProduct(cur.id, { includeInactive: true, includeUnverified: true }));
  });

  /* Бренды */
  r.get('/api/admin/brands', requireAdmin, () => db.prepare('SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id=b.id) products FROM brands b ORDER BY name COLLATE NOCASE').all().map((b) => ({ ...b, description: S.P(b.description) })));
  const saveBrand = (ctx, id) => {
    const b = ctx.body;
    const name = String(b.name || '').trim().slice(0, 60);
    if (name.length < 2) fail(422, 'VALIDATION_ERROR', { name: 'REQUIRED' });
    const slug = slugify(b.slug || name);
    const dup = db.prepare('SELECT id FROM brands WHERE slug=?').get(slug);
    if (dup && dup.id !== id) fail(422, 'VALIDATION_ERROR', { slug: 'SLUG_TAKEN' });
    const fields = [slug, name, String(b.country || '').slice(0, 40), b.founded ? int(b.founded) : null, J(tri(b.description, 1000)), /^#[0-9a-fA-F]{6}$/.test(b.accent || '') ? b.accent : '#ffffff', b.active === false ? 0 : 1];
    let logo;
    if (b.logoDataUrl) logo = saveDataUrlImage(b.logoDataUrl, 'brands', 2 * 1024 * 1024);
    if (id) {
      const cur = db.prepare('SELECT * FROM brands WHERE id=?').get(id);
      if (!cur) fail(404, 'BRAND_NOT_FOUND');
      db.prepare('UPDATE brands SET slug=?, name=?, country=?, founded=?, description=?, accent=?, active=? WHERE id=?').run(...fields, id);
      if (logo || b.removeLogo) { removeUpload(cur.logo_url); db.prepare('UPDATE brands SET logo_url=? WHERE id=?').run(logo || null, id); }
      return { id };
    }
    const res = db.prepare('INSERT INTO brands (slug, name, country, founded, description, accent, active, logo_url) VALUES (?,?,?,?,?,?,?,?)').run(...fields, logo || null);
    return { id: Number(res.lastInsertRowid) };
  };
  r.post('/api/admin/brands', requireAdmin, (ctx) => saveBrand(ctx, null));
  r.put('/api/admin/brands/:id', requireAdmin, (ctx) => saveBrand(ctx, int(ctx.params.id)));
  r.delete('/api/admin/brands/:id', requireAdmin, (ctx) => {
    const id = int(ctx.params.id);
    if (db.prepare('SELECT 1 FROM products WHERE brand_id=?').get(id)) fail(409, 'BRAND_HAS_PRODUCTS');
    const b = db.prepare('SELECT logo_url FROM brands WHERE id=?').get(id);
    db.prepare('DELETE FROM brands WHERE id=?').run(id);
    if (b) removeUpload(b.logo_url);
    return { ok: true };
  });

  /* Категории */
  r.get('/api/admin/categories', requireAdmin, () => db.prepare('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id) products FROM categories c ORDER BY sort, id').all().map((c) => ({ ...c, name: S.P(c.name) })));
  const saveCat = (ctx, id) => {
    const name = tri(ctx.body.name, 60);
    if (!name.ru || !name.ky || !name.en) fail(422, 'VALIDATION_ERROR', { name: 'ALL_LANGS_REQUIRED' });
    const slug = slugify(ctx.body.slug || name.en);
    const dup = db.prepare('SELECT id FROM categories WHERE slug=?').get(slug);
    if (dup && dup.id !== id) fail(422, 'VALIDATION_ERROR', { slug: 'SLUG_TAKEN' });
    if (id) db.prepare('UPDATE categories SET slug=?, name=?, sort=? WHERE id=?').run(slug, J(name), int(ctx.body.sort), id);
    else id = Number(db.prepare('INSERT INTO categories (slug, name, sort) VALUES (?,?,?)').run(slug, J(name), int(ctx.body.sort, 99)).lastInsertRowid);
    return { id };
  };
  r.post('/api/admin/categories', requireAdmin, (ctx) => saveCat(ctx, null));
  r.put('/api/admin/categories/:id', requireAdmin, (ctx) => saveCat(ctx, int(ctx.params.id)));
  r.delete('/api/admin/categories/:id', requireAdmin, (ctx) => {
    const id = int(ctx.params.id);
    if (db.prepare('SELECT 1 FROM products WHERE category_id=?').get(id)) fail(409, 'CATEGORY_HAS_PRODUCTS');
    db.prepare('DELETE FROM categories WHERE id=?').run(id);
    return { ok: true };
  });

  /* Заказы */
  r.get('/api/admin/orders', requireAdmin, (ctx) => {
    const st = STATUSES.includes(ctx.query.status) ? ctx.query.status : null;
    const rows = db.prepare(`SELECT * FROM orders ${st ? 'WHERE status=?' : ''} ORDER BY id DESC LIMIT 300`).all(...(st ? [st] : []));
    return rows.map((o) => ({ ...orderPublic(o), items: db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id) }));
  });
  r.put('/api/admin/orders/:number', requireAdmin, (ctx) => {
    const o = db.prepare('SELECT * FROM orders WHERE number=?').get(ctx.params.number);
    if (!o) fail(404, 'ORDER_NOT_FOUND');
    const status = ctx.body.status;
    if (!STATUSES.includes(status)) fail(422, 'VALIDATION_ERROR', { status: 'INVALID' });
    tx(() => {
      if (status === 'cancelled' && o.status !== 'cancelled') {
        db.prepare('SELECT variant_id, qty FROM order_items WHERE order_id=?').all(o.id).forEach((it) => db.prepare('UPDATE product_variants SET stock=stock+? WHERE id=?').run(it.qty, it.variant_id));
      }
      if (o.status === 'cancelled' && status !== 'cancelled') {
        for (const it of db.prepare('SELECT variant_id, qty FROM order_items WHERE order_id=?').all(o.id)) {
          const v = db.prepare('SELECT stock FROM product_variants WHERE id=?').get(it.variant_id);
          if (!v || v.stock < it.qty) fail(409, 'NOT_ENOUGH_STOCK');
          db.prepare('UPDATE product_variants SET stock=stock-? WHERE id=?').run(it.qty, it.variant_id);
        }
      }
      const pay = status === 'delivered' && o.payment_status === 'pay_on_delivery' ? 'paid' : o.payment_status;
      db.prepare('UPDATE orders SET status=?, payment_status=? WHERE id=?').run(status, pay, o.id);
    });
    return orderPublic(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id));
  });

  /* Промокоды */
  r.get('/api/admin/promos', requireAdmin, () => db.prepare('SELECT * FROM promo_codes ORDER BY code').all());
  r.post('/api/admin/promos', requireAdmin, (ctx) => {
    const b = ctx.body;
    const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
    const errors = {};
    if (code.length < 3) errors.code = 'REQUIRED';
    if (!['percent', 'fixed', 'shipping'].includes(b.kind)) errors.kind = 'REQUIRED';
    if (b.kind === 'percent' && (int(b.value) < 1 || int(b.value) > 90)) errors.value = 'INVALID';
    if (b.kind === 'fixed' && int(b.value) < 1) errors.value = 'INVALID';
    if (Object.keys(errors).length) fail(422, 'VALIDATION_ERROR', errors);
    db.prepare(`INSERT INTO promo_codes (code, kind, value, min_total, active, expires_at, max_uses) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(code) DO UPDATE SET kind=excluded.kind, value=excluded.value, min_total=excluded.min_total, active=excluded.active, expires_at=excluded.expires_at, max_uses=excluded.max_uses`)
      .run(code, b.kind, int(b.value), Math.max(0, int(b.minTotal)), b.active === false ? 0 : 1, b.expiresAt || null, b.maxUses ? int(b.maxUses) : null);
    return db.prepare('SELECT * FROM promo_codes WHERE code=?').get(code);
  });
  r.delete('/api/admin/promos/:code', requireAdmin, (ctx) => { db.prepare('DELETE FROM promo_codes WHERE code=?').run(ctx.params.code); return { ok: true }; });
};
