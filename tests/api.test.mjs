// API-тесты без внешних библиотек: поднимают сервер на временной БД и проверяют ключевые сценарии.
import { spawn } from 'child_process';
import path from 'path';
import os from 'os';
import fs from 'fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 3999;
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noir-'));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '3998', DB_PATH: path.join(dbDir, 't.db'), FASHN_API_KEY: '', PUBLIC_URL: 'https://shop.test' }, stdio: 'ignore' });
const B = `http://localhost:${PORT}`;
let cookie = '';
const req = async (p, method = 'GET', body) => {
  const r = await fetch(B + p, { method, headers: { 'x-noir-client': '1', 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.getSetCookie?.() || [];
  sc.forEach((c) => { const [kv] = c.split(';'); const [k] = kv.split('='); cookie = cookie.split('; ').filter((x) => x && !x.startsWith(k + '=')).concat(kv).join('; '); });
  return { status: r.status, body: await r.json().catch(() => null) };
};
let fails = 0;
const t = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++; };
for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
try {
  const meta = (await req('/api/meta')).body;
  t(meta.brands.length >= 10 && meta.categories.length >= 5, 'бренды и категории');
  const nike = (await req('/api/brands/nike')).body;
  t(nike.items.every((p) => p.brand.slug === 'nike'), 'бренд содержит только свои товары');
  const all = (await req('/api/products?limit=60')).body.items;
  t(all.every((p) => p.colors.every((c) => c.image && (c.image.includes(c.hex.slice(1)) || c.image.includes('images.pexels.com') || c.image.includes('/uploads/products/')))), 'у каждого цвета есть своё изображение');
  t(all.length >= 20 && all.filter((p) => p.colors.some((c) => /pexels|\/uploads\/products\//.test(c.image || ''))).length === all.length, `${all.length} товаров, у всех настоящие фото (Pexels или официальные)`);
  t(all.every((p) => p.name.en.toLowerCase().includes(p.brand.name.toLowerCase())), 'название каждого товара содержит его бренд');
  const p = (await req('/api/products/new-balance-574')).body.product;
  const v = p.colors[0].variants.find((x) => x.stock > 1);
  let c = (await req('/api/cart/items', 'POST', { variantId: v.id, qty: 2 })).body;
  t(c.count === 2 && c.subtotal === p.price * 2, 'корзина: добавление и сумма');
  t((await req('/api/cart/items', 'POST', { variantId: v.id, qty: 99 })).status === 409, 'корзина: проверка остатка');
  c = (await req('/api/cart/promo', 'POST', { code: 'welcome500' })).body;
  t(c.discount === 500, 'промокод WELCOME500');
  t((await req('/api/cart/promo', 'POST', { code: 'NOPE' })).status === 404, 'неверный промокод отклоняется');
  t((await req('/api/orders', 'POST', { name: 'A', phone: '1' })).status === 422, 'валидация заказа');
  t((await req('/api/orders', 'POST', { name: 'Тест', phone: '+996 700 000 000', city: 'Бишкек', address: 'Чуй 1', paymentMethod: 'online' })).status === 422, 'онлайн-оплата не имитируется без провайдера');
  const o = (await req('/api/orders', 'POST', { name: 'Тест', phone: '+996 700 000 000', city: 'Бишкек', address: 'Чуй 1', paymentMethod: 'cash' })).body;
  t(/^NF-\d{6}-\w{5}$/.test(o.number), 'номер заказа ' + o.number);
  const after = (await req('/api/products/new-balance-574')).body.product.colors[0].variants.find((x) => x.id === v.id);
  t(after.stock === v.stock - 2, 'остаток списан');
  const s = (await req('/api/tryon/sessions', 'POST', { productId: p.id })).body;
  t(s.url.startsWith('https://shop.test/m/') && s.qrSvg.startsWith('<svg'), 'QR-сессия с публичным URL');
  const saved = cookie; cookie = '';
  const m = await req('/api/m/' + s.token);
  t(m.status === 200 && m.body.product.id === p.id, 'телефон открывает товар по токену');
  t((await req('/api/m/' + s.token + 'x')).status === 404, 'чужой токен отклоняется');
  t((await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, personImage: 'data:image/png;base64,AA', garmentImage: 'data:image/png;base64,AA' })).status === 503, 'AI без ключа — честная ошибка AI_NOT_CONFIGURED');
  cookie = '';
  t((await req('/api/tryon/sessions/' + s.id)).status === 404, 'статус сессии недоступен постороннему');
  cookie = saved;
  t((await req('/api/tryon/sessions/' + s.id)).body.status === 'connected', 'владелец видит подключение');
  t((await fetch(B + '/api/cart/items', { method: 'POST', body: '{}' })).status === 403, 'CSRF-защита');
  t((await req('/api/admin/stats')).status === 401, 'админка закрыта');

  // --- бренды, категории, поиск, фильтры ---
  const puma = (await req('/api/brands/puma')).body;
  t(puma.brand.name === 'PUMA' && puma.items.length >= 3 && puma.items.every((p) => p.brand.slug === 'puma'), `страница PUMA: ${puma.items.length} товара, только PUMA`);
  const slugs = meta.categories.map((c) => c.slug);
  t(['tshirts', 'shirts', 'pants', 'jackets', 'shoes', 'accessories'].every((c) => slugs.includes(c)), 'категории: футболки, рубашки, брюки, куртки, обувь, аксессуары');
  t(['nike', 'adidas', 'puma', 'zara', 'hm', 'new-balance'].every((b) => meta.brands.some((x) => x.slug === b && x.count > 0)), 'бренды Nike, adidas, PUMA, Zara, H&M, New Balance с товарами');
  const logo = await fetch(B + '/media/brand/puma.svg').then((r) => r.text());
  t(logo.includes('<path') && !/<script/i.test(logo), 'официальный логотип бренда отдаётся (SVG без скриптов)');
  const fac = (await req('/api/products?brand=nike&limit=1')).body;
  t(fac.facets && fac.facets.brand.nike === fac.total && fac.facets.category && fac.facets.price.max > 0, 'фасеты: счётчики по брендам, категориям и цене');
  const stem = (await req('/api/products?q=' + encodeURIComponent('чёрная футболка') + '&limit=60')).body;
  t(stem.total > 0 && stem.items.every((p) => p.category.slug === 'tshirts'), `поиск «чёрная футболка» понимает окончания: ${stem.total}`);
  const byCat = (await req('/api/products?q=' + encodeURIComponent('рюкзак') + '&limit=60')).body;
  t(byCat.items.some((p) => p.category.slug === 'accessories'), 'поиск по названию находит аксессуары');
  const hits = (await req('/api/products?pop=hits&limit=60')).body;
  t(hits.total > 0 && hits.items.every((p) => p.popularity >= 85), `фильтр «Хиты продаж»: ${hits.total}`);
  const alias = (await req('/api/products/levis-510-skinny-jeans')).body;
  t(alias.product && alias.product.slug === 'levis-511-slim-jeans', 'старый адрес переименованного товара ведёт на новый (QR-ценники не ломаются)');
  const sorted = (await req('/api/products?sort=price_desc&limit=60&category=shoes')).body.items.map((p) => p.price);
  t(sorted.every((x, i) => !i || sorted[i - 1] >= x), 'сортировка по цене');

  // --- соответствие фото ---
  const full = await Promise.all(all.slice(0, 60).map((p) => req('/api/products/' + p.slug).then((r) => r.body.product)));
  const imgs = full.flatMap((p) => p.colors.map((c) => ({ p, c, im: c.images[0] })));
  t(imgs.every(({ im }) => im && ['exact', 'brand', 'similar'].includes(im.match) && im.checks && im.checks.color && im.checks.type && im.checks.noForeignLogo), 'у каждого цвета главное фото проверено: цвет, тип, нет чужих логотипов');
  t(imgs.filter(({ im }) => im.match !== 'similar').every(({ im }) => im.checks.brand), 'фото «точная модель» и «фото бренда» подтверждают бренд');

  // --- админ: склад и цены, загрузка фото ---
  cookie = '';
  await req('/api/auth/login', 'POST', { email: 'admin@noirfit.kg', password: 'NoirAdmin2026' });
  const inv = (await req('/api/admin/inventory')).body;
  const row = inv.find((x) => x.slug === 'puma-suede-classic');
  const v0 = row.colors[0].variants[0];
  const upd = (await req('/api/admin/inventory/' + row.id, 'PATCH', { price: 8290, oldPrice: 8990, stocks: { [v0.id]: 7 } })).body;
  t(upd.price === 8290 && upd.oldPrice === 8990 && upd.colors[0].variants[0].stock === 7, 'склад: цена, старая цена и остаток размера сохранены');
  const pub = (await req('/api/products/puma-suede-classic')).body.product;
  t(pub.price === 8290 && pub.colors[0].variants[0].stock === 7, 'изменения склада сразу видны в каталоге');
  t((await req('/api/admin/inventory/' + row.id, 'PATCH', { price: 9000, oldPrice: 8000 })).status === 422, 'склад: старая цена ниже новой отклоняется');
  const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const colorId = row.colors[0].id;
  const foreign = await req(`/api/admin/products/${row.id}/images`, 'POST', { colorId, dataUrl: pngData, fileName: 'x.png', checks: { brand: true, model: true, color: true, type: true, noForeignLogo: false } });
  t(foreign.status === 422 && foreign.body.details.checks === 'PHOTO_FOREIGN_LOGO', 'фото с чужим логотипом не загружается');
  const ok2 = await req(`/api/admin/products/${row.id}/images`, 'POST', { colorId, dataUrl: pngData, fileName: 'puma-suede.png', checks: { brand: true, model: false, color: true, type: true, noForeignLogo: true } });
  const added = ok2.body.allImages.find((i) => i.kind !== 'photo' && i.colorId === colorId);
  t(ok2.status === 200 && added && added.match === 'brand', 'загруженное фото получило уровень «фото бренда»');
  const rej = (await req('/api/admin/images/' + added.id, 'PUT', { checks: { brand: true, model: true, color: false, type: true, noForeignLogo: true } })).body;
  t(rej.allImages.find((i) => i.id === added.id).verified === 0, 'при повторной проверке несовпадение цвета скрывает фото с витрины');
  const audit = (await req('/api/admin/photo-audit')).body;
  t(audit.byMatch.exact > 0 && Array.isArray(audit.needOfficial), `аудит фото: точная модель ${audit.byMatch.exact}, бренд ${audit.byMatch.brand}, иллюстрации ${audit.byMatch.similar}`);
} finally { srv.kill(); fs.rmSync(dbDir, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} ошибок` : '\nВсе API-тесты пройдены');
process.exit(fails ? 1 : 0);
