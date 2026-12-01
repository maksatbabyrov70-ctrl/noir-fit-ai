// Собирает CATALOG.md из server/seed-data.js: список всех товаров с ценами, цветами, размерами и источниками фото.
// Запуск: node scripts/make-catalog.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const seed = require('../server/seed-data.js');

const MATCH = { exact: 'фото этой модели', brand: 'фото вещи этого бренда', similar: 'иллюстративное фото: тот же тип и цвет' };
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const brand = Object.fromEntries(seed.BRANDS.map((b) => [b.slug, b.name]));
const sizes = (key) => { const s = seed.SIZES[key] || []; return s.length > 1 ? `${s[0]}–${s[s.length - 1]}` : (s[0] || '—'); };
const colorName = (code) => { const c = seed.COLORS[code]; return (Array.isArray(c) && c[1]) || code; };
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };

const out = [];
out.push('# Каталог NOIR FIT AI');
out.push('');
out.push(`${seed.PRODUCTS.length} ${plural(seed.PRODUCTS.length, 'вещь', 'вещи', 'вещей')}, ${seed.BRANDS.length} ${plural(seed.BRANDS.length, 'бренд', 'бренда', 'брендов')}, ${seed.CATEGORIES.length} ${plural(seed.CATEGORIES.length, 'категория', 'категории', 'категорий')}: ${seed.CATEGORIES.map((c) => c[1].toLowerCase()).join(', ')}. Этот файл собирается из \`server/seed-data.js\` командой \`node scripts/make-catalog.mjs\`.`);
out.push('');
out.push('Цены — в сомах. У вещей Tommy Hilfiger названия, цвета и цены взяты из магазина бренда (1 € ≈ 100 сом). Фото — бесплатные снимки с Pexels (лицензия Pexels разрешает бесплатное использование); у каждого фото на странице товара подписаны автор, источник и пометка о соответствии. Логотипы и фирменный стиль брендов не используются; названия брендов принадлежат их владельцам.');
let n = 0;
for (const [slug, ru] of seed.CATEGORIES) {
  const items = seed.PRODUCTS.filter((p) => p.cat === slug);
  out.push('');
  out.push(`## ${ru} (${items.length})`);
  out.push('');
  out.push('| № | Бренд | Модель | Цвета | Размеры | Цена, сом | Фото (Pexels) | Соответствие фото |');
  out.push('|---|---|---|---|---|---|---|---|');
  for (const p of items) {
    n += 1;
    const photos = p.colors.filter((c) => c[1]).map((c) => `[${c[1].id}${c[1].author ? `, ${c[1].author}` : ''}](${seed.pexelsPage(c[1].id)})`);
    const match = [...new Set(p.colors.filter((c) => c[1]).map((c) => MATCH[c[1].match] || c[1].match))];
    const price = p.old ? `${money(p.price)} (было ${money(p.old)})` : money(p.price);
    out.push(`| ${n} | ${brand[p.brand] || p.brand} | ${p.ru} | ${p.colors.map((c) => colorName(c[0])).join(', ')} | ${sizes(p.sizes)} | ${price} | ${photos.join(', ') || '—'} | ${match.join('; ') || 'рисунок вещи'} |`);
  }
}
out.push('');
out.push(`Промокоды: ${seed.PROMOS.map((p) => `\`${p.code}\``).join(', ')}.`);
out.push('');
fs.writeFileSync(new URL('../CATALOG.md', import.meta.url), out.join('\n'));
console.log(`CATALOG.md: ${n} ${plural(n, 'вещь', 'вещи', 'вещей')}`);
