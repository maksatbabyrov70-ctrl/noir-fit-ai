'use strict';
const fs = require('fs');
const path = require('path');
const { db } = require('../db');
const { fail, send } = require('../http');
const S = require('../services');
const { garmentSvg, brandMarkSvg } = require('../lib/garments');
const qr = require('../lib/qr');
const fashn = require('../lib/fashn');
const payments = require('../lib/payments');
const { publicBaseUrl } = require('../lib/net');

const LOGO_DIR = path.join(__dirname, '..', 'brand-logos');
const logoCache = new Map();
function brandLogoFile(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  if (!logoCache.has(slug)) {
    const f = path.join(LOGO_DIR, `${slug}.svg`);
    logoCache.set(slug, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  }
  return logoCache.get(slug);
}

module.exports = (r) => {
  r.get('/api/health', () => ({ ok: true, time: new Date().toISOString() }));

  r.get('/api/meta', (ctx) => {
    const all = S.loadCatalog();
    const brands = db.prepare('SELECT b.slug, b.name, b.logo_url logo, b.country, (SELECT COUNT(*) FROM products p WHERE p.brand_id=b.id AND p.active=1) count FROM brands b WHERE b.active=1 ORDER BY b.name COLLATE NOCASE').all();
    const categories = db.prepare('SELECT c.slug, c.name, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND p.active=1) count FROM categories c ORDER BY sort, id').all()
      .map((c) => ({ ...c, name: S.P(c.name) }));
    const colorMap = {};
    all.forEach((p) => p.colors.forEach((c) => { colorMap[c.code] ||= { code: c.code, hex: c.hex, name: c.name }; }));
    const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36', '38', '39', '40', '41', '42', '43', '44', '45', 'ONE SIZE'];
    const sizes = [...new Set(all.flatMap((p) => p.sizes))].sort((a, b) => (sizeOrder.indexOf(a) + 100 * (sizeOrder.indexOf(a) < 0)) - (sizeOrder.indexOf(b) + 100 * (sizeOrder.indexOf(b) < 0)));
    const prices = all.map((p) => p.price);
    return {
      brands, categories, colors: Object.values(colorMap), sizes,
      priceRange: { min: Math.min(...prices, 0), max: Math.max(...prices, 0) },
      hitsFrom: require('../lib/catalog-query').HITS_FROM,
      features: { ai: fashn.isConfigured(), live: require('../lib/decart').isConfigured(), onlinePayment: payments.isOnlineAvailable(), paymentProvider: payments.providerName() },
      publicUrl: publicBaseUrl(ctx.req),
    };
  });

  r.get('/api/products', (ctx) => S.searchProducts(S.loadCatalog(), ctx.query));

  r.get('/api/products/:slug', (ctx) => {
    const p = S.getProduct(ctx.params.slug);
    if (!p) fail(404, 'PRODUCT_NOT_FOUND');
    const all = S.loadCatalog();
    const related = all.filter((x) => x.id !== p.id && (x.category.slug === p.category.slug || x.brand.slug === p.brand.slug))
      .sort((a, b) => b.popularity - a.popularity).slice(0, 8).map(S.listCard);
    let favorite = false;
    if (ctx.user) favorite = !!db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND product_id=?').get(ctx.user.id, p.id);
    return { product: p, related, favorite };
  });

  r.get('/api/brands', () => {
    const rows = db.prepare('SELECT * FROM brands WHERE active=1 ORDER BY name COLLATE NOCASE').all();
    const all = S.loadCatalog();
    return rows.map((b) => {
      const items = all.filter((p) => p.brand.slug === b.slug);
      const cats = [...new Set(items.map((p) => p.category.slug))];
      return { slug: b.slug, name: b.name, country: b.country, founded: b.founded, description: S.P(b.description), logo: b.logo_url, accent: b.accent, count: items.length, cover: items[0] ? items[0].image : null, covers: items.slice(0, 3).map((p) => p.image).filter(Boolean), categories: cats };
    });
  });

  r.get('/api/brands/:slug', (ctx) => {
    const b = db.prepare('SELECT * FROM brands WHERE slug=? AND active=1').get(ctx.params.slug);
    if (!b) fail(404, 'BRAND_NOT_FOUND');
    const all = S.loadCatalog();
    const res = S.searchProducts(all, { limit: 24, ...ctx.query, brand: b.slug });
    const count = all.filter((p) => p.brand.slug === b.slug).length;
    return { brand: { slug: b.slug, name: b.name, country: b.country, founded: b.founded, description: S.P(b.description), logo: b.logo_url, accent: b.accent, count }, ...res };
  });

  // Изображения изделий: цвет и тип берутся из варианта товара
  r.get('/media/garment/:type/:file', (ctx) => {
    const hex = ctx.params.file.replace(/\.svg$/, '');
    const view = ['front', 'detail', 'flat'].includes(ctx.query.view) ? ctx.query.view : 'front';
    send(ctx.res, 200, garmentSvg({ type: ctx.params.type, hex, view }), { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
  });
  // Логотип бренда: файл из server/brand-logos (Wikimedia Commons), иначе нейтральная текстовая плашка
  r.get('/media/brand/:file', (ctx) => {
    const slug = ctx.params.file.replace(/\.svg$/, '');
    const b = db.prepare('SELECT name, accent FROM brands WHERE slug=?').get(slug);
    if (!b) fail(404, 'BRAND_NOT_FOUND');
    const svg = brandLogoFile(slug) || brandMarkSvg(b.name, b.accent);
    send(ctx.res, 200, svg, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
  });

  // Статический QR-код товара (для ценника / витрины): открывает мобильную страницу товара
  r.get('/api/qr/product/:slug', (ctx) => {
    const p = S.getProduct(ctx.params.slug);
    if (!p) fail(404, 'PRODUCT_NOT_FOUND');
    const url = `${publicBaseUrl(ctx.req)}/p/${p.slug}`;
    if (ctx.query.format === 'json') return { url, svg: qr.toSvg(url) };
    send(ctx.res, 200, qr.toSvg(url), { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
  });
};
