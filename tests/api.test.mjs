// API-тесты без внешних библиотек: поднимают сервер на временной БД и проверяют ключевые сценарии.
import { spawn } from 'child_process';
import path from 'path';
import os from 'os';
import fs from 'fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 3999;
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noir-'));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '3998', DB_PATH: path.join(dbDir, 't.db'), FASHN_API_KEY: '', GEMINI_API_KEY: '', PUBLIC_URL: 'https://shop.test' }, stdio: 'ignore' });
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
  t(meta.brands.length >= 8 && meta.categories.map((c) => c.slug).join() === 'sweaters,sweatshirts,tshirts,hoodies', 'бренды и категории: только верх — свитеры, свитшоты, футболки, худи');
  const nike = (await req('/api/brands/nike')).body;
  t(nike.items.every((p) => p.brand.slug === 'nike'), 'бренд содержит только свои товары');
  const all = (await req('/api/products?limit=60')).body.items;
  t(all.every((p) => p.colors.every((c) => c.image && (c.image.includes(c.hex.slice(1)) || c.image.includes('images.pexels.com') || c.image.includes('/uploads/products/')))), 'у каждого цвета есть своё изображение');
  t(all.length >= 20 && all.filter((p) => p.colors.some((c) => /pexels|\/uploads\/products\//.test(c.image || ''))).length === all.length, `${all.length} товаров, у всех настоящие фото (Pexels или официальные)`);
  t(all.every((p) => p.name.en.toLowerCase().includes(p.brand.name.toLowerCase())), 'название каждого товара содержит его бренд');
  const p = (await req('/api/products/nike-sportswear-club-fleece-pullover-hoodie')).body.product;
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
  const after = (await req('/api/products/nike-sportswear-club-fleece-pullover-hoodie')).body.product.colors[0].variants.find((x) => x.id === v.id);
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
} finally { srv.kill(); fs.rmSync(dbDir, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} ошибок` : '\nВсе API-тесты пройдены');
process.exit(fails ? 1 : 0);
