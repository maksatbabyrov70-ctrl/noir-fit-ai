'use strict';
/**
 * Официальные фото товаров из папки photos/ в корне проекта.
 * Имя файла = адрес товара (slug), например:
 *   photos/nike-air-force-1-07.jpg        — главное фото
 *   photos/nike-air-force-1-07-2.jpg      — дополнительные фото
 *   photos/nike-air-force-1-07-ar.png     — PNG без фона только для AR-примерки
 * Фото привязывается к первому цвету товара и заменяет иллюстративные снимки Pexels.
 * При запуске сервера создаётся photos/СПИСОК.txt — какие имена файлов ждёт каждый товар.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, J } = require('./db');

const DIR = process.env.PHOTOS_DIR || path.join(__dirname, '..', 'photos');
const UPLOADS = path.join(__dirname, '..', 'public', 'uploads', 'products');
const RE = /^([a-z0-9-]+?)(?:-(\d+))?(-ar)?\.(jpe?g|png|webp)$/i;

function signature(buf) {
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

function importPhotos() {
  fs.mkdirSync(DIR, { recursive: true });
  const products = db.prepare('SELECT id, slug, name FROM products').all();
  const bySlug = Object.fromEntries(products.map((p) => [p.slug, p]));
  let added = 0;
  const found = new Set();
  for (const file of fs.readdirSync(DIR).sort()) {
    const m = RE.exec(file);
    if (!m) continue;
    // slug может сам заканчиваться на -число: сначала пробуем полное имя
    let slug = m[1], idx = Number(m[2] || 0);
    if (m[2] && bySlug[`${m[1]}-${m[2]}`]) { slug = `${m[1]}-${m[2]}`; idx = 0; }
    const p = bySlug[slug];
    if (!p) continue;
    found.add(slug);
    const buf = fs.readFileSync(path.join(DIR, file));
    const ext = signature(buf);
    if (!ext) { console.warn(`[photos] ${file}: не изображение, пропущено`); continue; }
    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
    const color = db.prepare('SELECT id FROM product_colors WHERE product_id=? ORDER BY sort, id LIMIT 1').get(p.id);
    if (!color) continue;
    if (db.prepare('SELECT 1 FROM product_images WHERE product_id=? AND credit LIKE ?').get(p.id, `%"hash":"${hash}"%`)) continue;
    const dir = path.join(UPLOADS, String(p.id));
    fs.mkdirSync(dir, { recursive: true });
    const name = `official-${hash}.${ext}`;
    fs.writeFileSync(path.join(dir, name), buf);
    const kind = m[3] ? 'cutout' : 'upload';
    db.prepare("INSERT INTO product_images (product_id, color_id, url, kind, sort, verified, credit, match, checks, checked_at) VALUES (?,?,?,?,?,1,?, 'exact', ?, datetime('now'))")
      .run(p.id, color.id, `/uploads/products/${p.id}/${name}`, kind, idx - 100, J({ source: 'official', file, hash, match: 'exact' }),
        J({ brand: true, model: true, color: true, type: true, noForeignLogo: true }));
    added++;
  }
  // у товаров с официальными фото прячем иллюстративные и нарисованные изображения
  found.forEach((slug) => {
    db.prepare("UPDATE product_images SET verified=0 WHERE product_id=? AND kind IN ('photo','generated')").run(bySlug[slug].id);
  });
  writeList(products, found);
  if (added) console.log(`[photos] Добавлено официальных фото: ${added}`);
  return added;
}

function writeList(products, found) {
  const lines = [
    'NOIR FIT AI — официальные фото товаров',
    '',
    'Положите фото товара в эту папку с именем из списка ниже и перезапустите сервер (npm start).',
    'Лучше всего — предметная съёмка на белом фоне, как на сайте бренда: такое фото подходит и для AR-примерки (белый фон убирается автоматически).',
    'Дополнительные фото: <имя>-2.jpg, <имя>-3.jpg. PNG без фона только для AR: <имя>-ar.png',
    'Для демо-файла (dist-demo/index.html) после добавления фото выполните: npm run build-demo',
    '',
  ];
  products.forEach((p) => {
    let n = {};
    try { n = JSON.parse(p.name); } catch { /* ignore */ }
    lines.push(`${found.has(p.slug) ? '[есть]' : '[нет] '}  ${p.slug}.jpg   — ${n.ru || n.en || ''}`);
  });
  try { fs.writeFileSync(path.join(DIR, 'СПИСОК.txt'), lines.join('\n') + '\n'); } catch { /* только чтение */ }
}

module.exports = { importPhotos, PHOTOS_DIR: DIR };
