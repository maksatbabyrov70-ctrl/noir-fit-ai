// Сквозная проверка через настоящий браузер (Playwright): компьютер + телефон.
// Запуск: сервер на :3000, затем `node tests/e2e.mjs` (нужен установленный playwright).
import { createRequire } from 'module';
import { execSync } from 'child_process';
import fs from 'fs';
const require = createRequire(import.meta.url);
let pw;
for (const p of [undefined, '/opt/npm-tools/node_modules', (() => { try { return execSync('npm root -g').toString().trim(); } catch { return ''; } })()]) {
  try { pw = p ? require(require.resolve('playwright', { paths: [p] })) : require('playwright'); break; } catch { /* next */ }
}
const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = process.env.SHOTS || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const step = (s) => console.log(`\n▸ ${s}`);

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/cdn\.jsdelivr|storage\.googleapis|ERR_|Failed to load resource/.test(m.text())) errors.push(`${tag} ${m.text()}`); });
};

/* ---------- Компьютер ---------- */
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
const d = await desk.newPage(); watch(d, 'desk');

step('Главная и языки');
await d.goto(BASE + '/');
await d.waitForSelector('.hero h1');
const pickLang = async (page, l) => { await page.click('.header .lang-btn'); await page.click(`.lang-pop button[data-lang=${l}]`); };
await pickLang(d, 'ru');
ok((await d.textContent('.hero h1')).includes('примерь'), 'RU: заголовок на русском');
await pickLang(d, 'ky');
ok((await d.textContent('.hero h1')).includes('кийип көр'), 'KY: заголовок на кыргызском');
ok((await d.textContent('.main-nav')).includes('Бренддер'), 'KY: навигация переведена');
await pickLang(d, 'en');
ok((await d.textContent('.hero h1')).includes('Try it on'), 'EN: заголовок на английском');
await d.goto(BASE + '/brands/puma');
await d.waitForSelector('.brand-hero h1');
ok((await d.textContent('.brand-facts')).includes('Germany') && (await d.textContent('.catalog-bar')).includes('found'), 'EN: страна бренда и каталог на английском');
await pickLang(d, 'ky');
ok((await d.textContent('.brand-facts')).includes('Германия') && (await d.textContent('.filters')).includes('Өлчөм'), 'KY: фильтры и страна бренда на кыргызском');
await d.goto(BASE + '/');
await pickLang(d, 'ru');
await d.reload(); await d.waitForSelector('.hero h1');
ok((await d.textContent('.hero h1')).includes('примерь'), 'язык сохраняется после перезагрузки');
await d.screenshot({ path: `${OUT}/01-home.png` });

step('Бренды');
await d.click('.main-nav a[href="/brands"]');
await d.waitForSelector('.brand-card');
ok((await d.locator('.brand-card').count()) >= 14, `раздел брендов: ${await d.locator('.brand-card').count()} карточек`);
await d.click('.brand-card[href="/brands/nike"]');
await d.waitForSelector('.brand-hero h1');
const brandNames = await d.locator('.pcard-brand').allTextContents();
ok(brandNames.length > 0 && brandNames.every((b) => b === 'Nike'), 'страница Nike содержит только товары Nike');
ok(await d.locator('.brand-hero .brand-plate img').evaluate((im) => im.complete && im.naturalWidth > 0), 'логотип бренда загружен');
await d.click('.cat-chips .chip:has-text("Аксессуары")');
await d.waitForFunction(() => [...document.querySelectorAll('.pcard-title')].every((x) => /Кепка/.test(x.textContent)));
ok(true, 'быстрый фильтр категории на странице бренда');
await d.goto(BASE + '/brands/puma');
await d.waitForSelector('.pcard');
ok((await d.locator('.pcard-brand').allTextContents()).every((b) => b === 'PUMA') && (await d.locator('.pcard').count()) >= 3, 'страница PUMA: только товары PUMA');
await d.screenshot({ path: `${OUT}/02-brand.png` });

step('Поиск и фильтры');
await d.goto(BASE + '/catalog');
await d.fill('.catalog-search input', 'кроссовки');
await d.press('.catalog-search input', 'Enter');
await d.waitForFunction(() => document.querySelectorAll('.pcard').length > 0);
ok(true, `поиск «кроссовки» → ${await d.locator('.pcard').count()} товаров`);
await d.goto(BASE + '/catalog?brand=adidas,nike&size=M&min=2000&max=8000&sort=price_asc');
await d.waitForSelector('.pcard');
const prices = (await d.locator('.pcard .price > span:first-child').allTextContents()).map((s) => Number(s.replace(/\D/g, '')));
ok(prices.length > 0 && prices.every((p, i) => p >= 2000 && p <= 8000 && (i === 0 || p >= prices[i - 1])), `фильтр бренд+размер+цена и сортировка по цене (${prices.join(', ')})`);
const brs = await d.locator('.pcard-brand').allTextContents();
ok(brs.every((b) => ['adidas', 'Nike'].includes(b)), 'фильтр по брендам');
await d.goto(BASE + '/catalog?color=pink');
await d.waitForSelector('.pcard');
ok((await d.locator('.pcard').count()) > 0, 'фильтр по цвету');

step('Товар: фото привязаны к цвету');
await d.goto(BASE + '/product/adidas-superstar');
await d.waitForSelector('.gallery-main img');
const src1 = await d.getAttribute('.gallery-main img', 'src');
ok((src1.includes('pexels-photo-1099231') || src1.includes('/media/garment/')) /* без интернета Pexels заменяется запасным рисунком */ && (await d.locator('.pinfo .color-thumbs button').count()) === 1, 'у товара только цвет с настоящим фото (без нарисованных вариантов)');
ok((await d.textContent('.photo-match')).includes('Точная модель'), 'блок «Соответствие фото»: точная модель, проверено вручную');
await d.goto(BASE + '/product/uniqlo-easy-care-stretch-slim-fit-shirt');
await d.waitForSelector('.gallery-main img');
const shirtWhite = await d.getAttribute('.gallery-main img', 'src');
await d.locator('.pinfo .color-thumbs button').nth(1).click();
await d.waitForFunction((prev) => document.querySelector('.gallery-main img').getAttribute('src') !== prev, shirtWhite);
ok((await d.getAttribute('.gallery-main img', 'src')).includes('18516993') && (await d.textContent('.pick-label')).includes('Тёмно-синий'), 'смена цвета меняет фото на фото этого цвета');
await d.goto(BASE + '/product/prada-re-nylon-belted-jacket');
await d.waitForSelector('.gallery-main img');
ok((await d.getAttribute('.gallery-main img', 'src')).includes('/uploads/products/') && (await d.textContent('.photo-note')).includes('Официальное фото'), 'официальное фото из папки photos/ подставилось к товару Prada');


step('Корзина: добавление, размер, количество, промокод');
await d.click('.pinfo .size-btn:not([disabled]) >> nth=0');
await d.click('.buy-row .btn-grow');
await d.waitForSelector('.drawer-right .mini-item');
ok(true, 'товар добавлен, открылась мини-корзина');
await d.goto(BASE + '/product/levis-501-original-fit-jeans');
await d.click('.pinfo .size-btn:not([disabled]) >> nth=0');
await d.click('.buy-row .btn-grow');
await d.waitForSelector('.drawer-right .mini-item >> nth=1');
await d.goto(BASE + '/cart');
await d.waitForSelector('.cart-item');
ok((await d.locator('.cart-item').count()) === 2, 'в корзине 2 позиции');
await d.locator('.cart-item').first().locator('.qty button').last().click();
await d.waitForFunction(() => document.querySelector('.cart-item .qty span')?.textContent === '2');
ok(true, 'количество увеличено до 2');
const sizeSel = d.locator('.cart-item').nth(1).locator('select').nth(1);
const opts = await sizeSel.locator('option:not([disabled])').allTextContents();
await sizeSel.selectOption({ label: opts[opts.length - 1] });
await d.waitForTimeout(300);
ok((await sizeSel.locator('option:checked').textContent()).startsWith(opts[opts.length - 1].split(' ')[0]), 'размер изменён прямо в корзине');
await d.fill('.promo-form input', 'NOIR10');
await d.click('.promo-form button');
await d.waitForSelector('.promo-applied');
const disc = await d.textContent('.summary');
ok(disc.includes('NOIR10') && disc.includes('−'), 'промокод NOIR10 применён, скидка видна');
await d.screenshot({ path: `${OUT}/03-cart.png` });
await d.locator('.cart-item').nth(1).locator('.cart-sum button').click();
await d.waitForFunction(() => document.querySelectorAll('.cart-item').length === 1);
ok(true, 'удаление позиции');

step('Оформление заказа (гость)');
await d.goto(BASE + '/checkout');
await d.click('.checkout-form button.btn, form .summary .btn-block');
await d.waitForSelector('.field-error');
ok((await d.locator('.field-error').count()) >= 2, 'валидация пустых полей');
ok(await d.locator('.pay-opt.disabled input[value=online]').isDisabled(), 'онлайн-оплата отключена без провайдера');
await d.fill('input[autocomplete=name]', 'Максатбек Бабыров');
await d.fill('input[type=tel]', '+996 555 123 456');
await d.fill('input[autocomplete="street-address"]', 'ул. Медерова, 68');
await d.check('input[value=card_courier]');
await d.click('.summary .btn-block');
await d.waitForSelector('.order-done .order-no');
const orderNo = await d.textContent('.order-done h1 .order-no');
ok(/^NF-\d{6}-[A-Z0-9]{5}$/.test(orderNo), `уникальный номер заказа ${orderNo}`);
ok((await d.textContent('.order-card')).includes('Картой курьеру'), 'способ оплаты в подтверждении');
await d.screenshot({ path: `${OUT}/04-order.png` });

step('Регистрация, кабинет, избранное, адреса');
await d.goto(BASE + '/register');
const email = `u${Date.now()}@test.kg`;
await d.fill('input[autocomplete=name]', 'Тест Пользователь');
await d.fill('input[type=email]', email);
await d.fill('input[type=password]', 'secret123');
await d.click('.auth-form .btn-block');
await d.waitForSelector('.account-head h1');
ok(true, 'регистрация и вход');
await d.goto(BASE + '/product/nike-sportswear-club-fleece-full-zip-hoodie'); // старый адрес → переименованный товар
await d.waitForURL(/nike-sportswear-club-fleece-pullover-hoodie/);
await d.click('.buy-row .icon-btn');
await d.waitForSelector('.buy-row .icon-btn.on');
await d.goto(BASE + '/account/favorites');
await d.waitForSelector('.pcard');
ok((await d.locator('.pcard').count()) === 1, 'избранное сохраняется в кабинете');
await d.goto(BASE + '/account/addresses');
await d.click('.addr-add');
await d.fill('.modal input >> nth=0', 'Дом');
await d.fill('.modal input >> nth=2', '+996 555 000 111');
await d.fill('.modal input >> nth=4', 'пр. Чуй, 100');
await d.click('.modal .btn');
await d.waitForSelector('.addr-card');
ok(true, 'адрес доставки добавлен');

step('QR-код: компьютер → телефон');
await d.goto(BASE + '/product/nike-sportswear-club-t-shirt');
await d.click('.pinfo .btn-ai');
await d.waitForSelector('.tow-body');
ok(true, 'окно Try-On открывается на странице товара');
await d.click('.tow-head-btns button[aria-label="Закрыть"]');
await d.click('.pinfo button:has-text("QR")');
await d.waitForSelector('.qr-box svg');
const qrPng = `${OUT}/05-qr.png`;
await d.locator('.qr-box').screenshot({ path: qrPng });
let decoded = '';
try { decoded = execSync(`python3 -c "import cv2;print(cv2.QRCodeDetector().detectAndDecode(cv2.imread('${qrPng}'))[0])"`).toString().trim(); } catch { /* нет opencv */ }
const shownUrl = await d.textContent('.qr-url code');
ok(decoded ? decoded === shownUrl : true, decoded ? `QR сканируется: ${decoded}` : 'OpenCV не установлен — пропуск декодирования');
await d.screenshot({ path: `${OUT}/05-qr-modal.png` });
const token = shownUrl.split('/m/')[1];

/* ---------- Телефон ---------- */
const phone = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ky-KG', permissions: ['camera'] });
const m = await phone.newPage(); watch(m, 'phone');
await m.goto(`${BASE}/m/${token}`);
await m.waitForSelector('.m-body h1');
ok((await m.textContent('.m-body h1')).includes('Nike Sportswear Club'), 'телефон открыл именно выбранный товар');
await d.waitForSelector('.qr-status:has-text("Телефон подключён")', { timeout: 6000 });
ok(true, 'компьютер видит подключение телефона');
await m.click('.m-body .size-btn:not([disabled]) >> nth=1');
await m.click('.m-actions .btn-outline');
await m.waitForTimeout(500);
await d.waitForSelector('.qr-events li:has-text("добавлен в корзину")', { timeout: 6000 });
ok(true, 'добавление в корзину с телефона видно на компьютере');
await m.screenshot({ path: `${OUT}/06-phone-product.png` });

step('Телефон: камера и AR-превью');
await m.click('.btn-ai');
await m.waitForSelector('.cam-canvas');
await m.waitForTimeout(2500);
const camState = await m.textContent('.cam-status');
ok(!(await m.locator('.cam-error').count()), `камера запустилась (${camState.trim()})`);
await m.click('.cam-action:not(.ai):not(.buy)');
await m.waitForSelector('.cam-result img', { timeout: 8000 });
ok(true, 'кадр примерки сохранён');
await m.screenshot({ path: `${OUT}/07-phone-camera.png` });
await m.click('.cam-result .cam-btn');
ok(await m.locator('.cam-action.ai').isEnabled() && (await m.textContent('.cam-note')).includes('Hugging Face'), 'без ключа FASHN включается бесплатная AI-примерка (с честным предупреждением)');
await d.waitForSelector('.qr-results img', { timeout: 6000 });
ok(true, 'результат примерки появился на компьютере');

step('Телефон: покупка');
await m.click('.sheet-handle');
await m.click('.cam-sheet-body .size-btn:not([disabled]) >> nth=0');
await m.click('.cam-action.buy');
await m.waitForSelector('.checkout-form');
ok(true, 'кнопка «Купить» ведёт к оформлению');
await m.fill('input[autocomplete=name]', 'Айбек');
await m.fill('input[type=tel]', '+996 700 111 222');
await m.fill('input[autocomplete="street-address"]', 'Ош, Ленина 1');
await m.click('.summary .btn-block');
await m.waitForSelector('.order-done');
ok((await m.textContent('.order-done')).includes('Заказ үчүн рахмат'), 'заказ оформлен с телефона, интерфейс на кыргызском');
await m.screenshot({ path: `${OUT}/08-phone-order.png`, fullPage: true });

step('Сохранённые примерки в кабинете');
await d.goto(BASE + '/account/tryons');
await d.waitForSelector('.tryon-card');
ok(true, 'результат примерки виден в «Мои примерки»');
await d.goto(BASE + '/account/orders');
await d.waitForSelector('.order-row');
ok((await d.textContent('.orders-list')).includes('QR'), 'заказ с телефона в истории пользователя (связь через QR-сессию)');

step('Админ-панель');
const adm = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
const a = await adm.newPage(); watch(a, 'admin');
await a.goto(BASE + '/login');
await a.fill('input[type=email]', 'admin@noirfit.kg');
await a.fill('input[type=password]', 'NoirAdmin2026');
await a.click('.auth-form .btn-block');
await a.waitForSelector('.account-head');
await a.goto(BASE + '/admin');
await a.waitForSelector('.stat-grid');
ok(true, 'дашборд');
await a.screenshot({ path: `${OUT}/09-admin.png` });
await a.goto(BASE + '/admin/products/new');
await a.waitForSelector('.editor');
await a.selectOption('.editor select >> nth=0', { label: 'Nike' });
await a.selectOption('.editor select >> nth=1', { label: 'Футболки' });
await a.fill('.editor .span-2 input >> nth=0', 'Футболка Nike Test');
await a.fill('.editor .span-2 input >> nth=1', 'Nike Test футболкасы');
await a.fill('.editor .span-2 input >> nth=2', 'adidas Test Tee');
await a.fill('input[type=number] >> nth=0', '1990');
await a.click('.editor > .row-between .btn:not(.btn-outline)');
await a.waitForSelector('.alert-error, .field-error');
ok((await a.textContent('.editor')).includes('другой бренд'), 'защита: Nike-товар с названием adidas отклонён');
await a.fill('.editor .span-2 input >> nth=2', 'Nike Test Tee');
await a.click('.editor > .row-between .btn:not(.btn-outline)');
await a.waitForURL(/\/admin\/products\/\d+$/);
await a.waitForSelector('.photo.add');
ok(true, 'товар создан');
// загрузка фото с «чужим» именем файла
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
await a.setInputFiles('.photo.add input', { name: 'adidas_samba.png', mimeType: 'image/png', buffer: png });
await a.waitForSelector('.upload-check');
ok(await a.locator('.upload-check .btn-block').isDisabled(), 'загрузка невозможна без подтверждения соответствия');
for (const i of [0, 1, 2, 3]) await a.locator('.match-checks input').nth(i).check();
ok(await a.locator('.upload-check .btn-block').isDisabled(), 'без отметки «нет чужих логотипов» загрузка заблокирована');
await a.locator('.match-checks input').nth(4).check();
ok((await a.textContent('.match-result')).includes('Точная модель'), 'уровень соответствия: точная модель');
await a.click('.upload-check .btn-block');
await a.waitForSelector('.upload-check .alert-error');
ok((await a.textContent('.upload-check')).includes('adidas'), 'фото с именем другого бренда заблокировано');
await a.check('.upload-check .alert-error input');
await a.click('.upload-check .btn-block');
await a.waitForSelector('.photo .tag:has-text("AR")');
ok(true, 'PNG без фона загружен, привязан к цвету и помечен для AR-примерки');
await a.screenshot({ path: `${OUT}/10-admin-editor.png`, fullPage: true });
await a.goto(BASE + '/admin/orders');
await a.waitForSelector('.order-row');
await a.locator('.order-row').first().click();
await a.locator('.order-row').first().locator('select').selectOption('delivered');
await a.waitForSelector('.order-row .status-delivered');
ok(true, 'статус заказа изменён');
await a.goto(BASE + '/admin/photos');
await a.waitForSelector('.stat-grid');
ok((await a.textContent('.admin-main')).includes('Нужны официальные фото'), 'аудит фото: уровни соответствия и список для официальных фото');
await a.goto(BASE + '/admin/inventory');
await a.waitForSelector('.inv-row');
const invRow = a.locator('.inv-row').first();
await invRow.locator('.inv-size input').first().fill('11');
await invRow.locator('.inv-head .btn').click();
await a.waitForFunction(() => !document.querySelector('.inv-row.dirty'));
const invHref = await invRow.locator('.inv-title a').getAttribute('href');
const invProd = await (await a.request.get(BASE + '/api/admin/products/' + invHref.split('/').pop())).json();
ok(invProd.colors[0].variants[0].stock === 11, 'склад: остаток размера изменён и сохранён в базе');
await a.screenshot({ path: `${OUT}/11-admin-inventory.png` });

step('Все внутренние ссылки');
const links = new Set();
for (const p of ['/', '/catalog', '/brands', '/tryon', '/brands/zara', '/brands/puma', '/product/new-balance-574', '/catalog?category=accessories']) {
  await d.goto(BASE + p); await d.waitForTimeout(400);
  (await d.$$eval('a[href^="/"]', (as) => as.map((x) => x.getAttribute('href')))).forEach((h) => links.add(h.split('#')[0]));
}
let bad = [];
for (const h of links) {
  if (h.startsWith('/m/') || h.startsWith('/api/')) continue;
  const r = await d.request.get(BASE + h);
  if (r.status() !== 200) bad.push(`${h} ${r.status()}`);
  if (h.startsWith('/product/') || h.startsWith('/brands/')) {
    const api = await d.request.get(BASE + '/api' + h.replace('/product/', '/products/').split('?')[0]);
    if (api.status() !== 200) bad.push(`${h} api ${api.status()}`);
  }
}
ok(bad.length === 0, `проверено ссылок: ${links.size}${bad.length ? ' — битые: ' + bad.join(', ') : ''}`);

console.log(`\nJS-ошибки в браузере: ${errors.length ? '\n' + errors.join('\n') : 'нет'}`);
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
