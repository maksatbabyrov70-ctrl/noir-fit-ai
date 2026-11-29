// Генерирует CATALOG.md из server/seed-data.js: товары, цвета, цены, фото и уровень соответствия фото.
// Запуск: npm run catalog-md
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const s = require(path.join(root, 'server/seed-data.js'));
const MATCH = { exact: 'точная модель', brand: 'фото бренда (логотип виден)', similar: 'иллюстрация (тип и цвет, без логотипов)' };
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const brandName = Object.fromEntries(s.BRANDS.map((b) => [b.slug, b.name]));
const catName = Object.fromEntries(s.CATEGORIES.map((c) => [c[0], c[1]]));
const sizes = (k) => { const a = s.SIZES[k]; return a.length === 1 ? a[0] : `${a[0]}–${a[a.length - 1]}`; };
const rows = [];
let n = 0;
const counts = { exact: 0, brand: 0, similar: 0, official: 0 };
for (const cat of s.CATEGORIES.map((c) => c[0])) {
  for (const p of s.PRODUCTS.filter((x) => x.cat === cat)) {
    const cols = p.colors.filter(([, ph], i) => ph || (p.own && i === 0));
    const photos = cols.map(([code, ph]) => {
      const cn = s.COLORS[code][1];
      if (!ph) { counts.official++; return `${cn}: официальное фото (папка photos/)`; }
      counts[ph.match]++;
      const all = [{ id: ph.id, author: ph.author }, ...(ph.more || [])];
      return `${cn}: ${all.map((x) => `[${x.id}${x.author ? ', ' + x.author : ''}](https://www.pexels.com/photo/${x.id}/)`).join(' + ')} — ${MATCH[ph.match]}`;
    }).join('<br>');
    rows.push(`| ${++n} | ${brandName[p.brand]} | ${p.en} | ${catName[cat]} | ${p.gender === 'men' ? 'муж.' : p.gender === 'women' ? 'жен.' : 'унисекс'} | ${cols.map(([c]) => s.COLORS[c][1]).join(', ')} | ${sizes(p.sizes)} | ${money(p.price)}${p.old ? ` (было ${money(p.old)})` : ''} | ${photos} |`);
  }
}
const md = `# Каталог NOIR FIT AI

Файл создан автоматически из \`server/seed-data.js\` (\`npm run catalog-md\`). ${s.PRODUCTS.length} товаров, ${s.BRANDS.length} брендов, ${s.CATEGORIES.length} категорий. Цены — примерные розничные цены в Бишкеке, в сомах.

## Как проверены фотографии

Каждое фото открыто и проверено вручную по пяти пунктам: **бренд**, **модель**, **цвет**, **тип вещи**, **нет логотипов других брендов**. Результат хранится в базе у каждого изображения (\`product_images.match\` и \`product_images.checks\`) и показывается на странице товара в блоке «Соответствие фото».

| Уровень | Что значит | Цветов |
|---|---|---|
| Точная модель | на фото именно эта модель: видно название или характерные детали (например, «Classic 574» на язычке, «Clyde» на боковине) | ${counts.exact + counts.official} |
| Фото бренда | на фото вещь этого бренда с его логотипом; товар назван по тому, что видно на снимке | ${counts.brand} |
| Иллюстрация | тот же тип вещи и цвет, без каких-либо логотипов; на витрине помечено «Фото-иллюстрация» | ${counts.similar} |

Фото с логотипом другого бренда, другим цветом или другим типом вещи в каталог не допускаются. Чужим логотипом считается любой знак другого бренда в кадре — на самой вещи, обуви, головном уборе, сумке или вывеске. При проверке в версии 7 каталога были убраны или заменены снимки, где на «Levi's» был свитшот Calvin Klein, на «Champion» — логотип discovery, на худи — принты «RUN» и «FRIENDS», на джинсовой куртке — бельё Calvin Klein, на куртке Nike — шляпа Kangol, на худи adidas — кроссовки Nike, на джинсах Levi's — кроссовки Air Jordan, на куртке Wrangler — язычок Levi's, а также фото другой модели New Balance и снимок, удалённый с Pexels. Товары, у которых модель на фото не совпадала с названием, переименованы по фото; старые адреса перенаправляются на новые (\`SLUG_ALIASES\`), поэтому напечатанные QR-коды продолжают работать.

Официальная съёмка бренда (папка \`photos/\` или загрузка в админке) автоматически становится главным фото и получает уровень «Точная модель». Список цветов, которым нужна официальная съёмка, — в админке: «Проверка фото» → «Нужны официальные фото».

Фото — бесплатные снимки Pexels (лицензия Pexels разрешает бесплатное использование, автора указываем). Логотипы брендов — \`server/brand-logos/SOURCES.md\`.

## Товары

| # | Бренд | Модель | Категория | Для кого | Цвета | Размеры | Цена, сом | Фото и соответствие |
|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
fs.writeFileSync(path.join(root, 'CATALOG.md'), md);
console.log('CATALOG.md:', s.PRODUCTS.length, 'товаров', counts);
