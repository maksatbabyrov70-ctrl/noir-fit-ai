// Демо-версия (docs/index.html, та же, что на GitHub Pages) от начала до конца, без сервера и без сети:
// гость оформляет заказ → администратор видит его и меняет статус → покупатель входит в один клик.
// Плюс то, что видно на защите: заглушки загрузки, счётчик корзины, карточки нейросетей, админка на телефоне.
// Запуск: node scripts/build-demo.mjs && node tests/demo-flow.mjs
import { createRequire } from 'module'; import path from 'path';
import { execSync } from 'child_process';
const require = createRequire(import.meta.url);
let pw;
for (const p of [undefined, '/opt/npm-tools/node_modules', (() => { try { return execSync('npm root -g').toString().trim(); } catch { return ''; } })()]) {
  try { pw = p ? require(require.resolve('playwright', { paths: [p] })) : require('playwright'); break; } catch { /* next */ }
}
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const step = (s) => console.log(`\n▸ ${s}`);
const PAGE = 'file://' + path.resolve('docs/index.html');
// фото товаров лежат на Pexels: в проверке их заменяет одна картинка, чтобы не зависеть от сети
const PX = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=', 'base64');

const browser = await pw.chromium.launch();
const errs = [];
const open = async (viewport, mobile = false) => {
  const ctx = await browser.newContext({ viewport, locale: 'ru-RU', isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  await ctx.route(/images\.pexels\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PX }));
  await ctx.route(/^https?:\/\/(?!images\.pexels\.com)/, (r) => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.go = async (hash) => { await p.goto('about:blank'); await p.goto(PAGE + hash); };
  return { ctx, p };
};

/* ---------- Компьютер: гость ---------- */
const { ctx: desk, p: d } = await open({ width: 1440, height: 900 });

step('Главная: заглушки на время загрузки, карточки, счётчик корзины');
// заглушка видна, пока список не пришёл: задерживаем ответ встроенного «сервера»
await d.addInitScript(() => {
  let api;
  Object.defineProperty(window, '__NOIR_DEMO_API', {
    configurable: true,
    get() { return api && (async (path, ...rest) => { if (window.__SLOW && /^\/api\/products\?/.test(path)) await new Promise((r) => setTimeout(r, 700)); return api(path, ...rest); }); },
    set(v) { api = v; },
  });
  window.__SLOW = true;
});
await d.go('#/');
await d.waitForSelector('.sk-grid .sk-card');
ok((await d.locator('.sk-grid').first().getAttribute('role')) === 'status', 'пока товары грузятся, на их месте заглушка сетки');
await d.waitForSelector('.pgrid .pcard');
ok((await d.locator('.sk-grid').count()) === 0 && (await d.locator('.pgrid .pcard').count()) >= 4, 'заглушка сменилась карточками товаров');
await d.evaluate(() => { window.__SLOW = false; });
await d.waitForFunction(() => document.querySelectorAll('.pgrid .pcard-img img.fade-img.in').length >= 4);
ok(true, 'фото в карточках проявляются после загрузки');

step('Гость: товар → корзина → заказ');
await d.go('#/product/tommy-hilfiger-linear-logo-fleece-drawstring-hoody');
await d.waitForSelector('.pinfo .size-btn');
ok((await d.textContent('.pinfo h1')).includes('Tommy Hilfiger'), 'страница новой вещи Tommy Hilfiger открывается');
await d.click('.pinfo .size-btn:not([disabled]) >> nth=0');
await d.click('.buy-row .btn-grow');
await d.waitForSelector('.drawer-right .mini-item');
const badge = await d.evaluate(() => { const b = document.querySelector('.header .icon-btn .badge.bump'); return b ? b.textContent : null; });
ok(badge === '1', 'товар в корзине, счётчик в шапке показывает 1');
await d.go('#/checkout');
await d.waitForSelector('.checkout-form');
ok(await d.locator('.pay-opt.disabled input[value=online]').isDisabled(), 'онлайн-оплата отключена: платёжный провайдер не подключён');
await d.fill('input[autocomplete=name]', 'Гость Проверка');
await d.fill('input[type=tel]', '+996 555 123 456');
await d.fill('input[autocomplete="street-address"]', 'ул. Медерова, 68');
await d.click('.summary .btn-block');
await d.waitForSelector('.order-done .order-no');
const orderNo = (await d.textContent('.order-done h1 .order-no')).trim();
ok(/^NF-\d{6}-[A-Z0-9]{5}$/.test(orderNo), `гость оформил заказ без регистрации: ${orderNo}`);

step('Вход в один клик: администратор');
await d.go('#/login');
await d.waitForSelector('.demo-quick');
ok((await d.locator('.demo-quick [data-demo]').count()) === 2, 'на странице входа — кнопки учебных аккаунтов');
await d.click('[data-demo=admin]');
await d.waitForSelector('.admin .stat-grid');
ok((await d.evaluate(() => location.hash)).startsWith('#/admin'), 'администратор сразу попадает в админ-панель');
const stats = await d.locator('.stat').allTextContents();
ok(stats.some((s) => /Заказов\s*1$/.test(s.trim()) || /^Заказов1$/.test(s.replace(/\s/g, ''))), `в обзоре виден заказ гостя (${stats.slice(0, 4).map((s) => s.replace(/\s+/g, ' ').trim()).join(' · ')})`);
ok((await d.textContent('.admin-main')).includes(orderNo), 'номер заказа — в «Последних заказах»');

step('Админка: заказы, товары');
await d.go('#/admin/orders');
await d.waitForSelector('.order-row');
ok((await d.textContent('.order-row')).includes(orderNo), 'заказ гостя в списке заказов');
await d.locator('.order-row').first().click();
await d.locator('.order-row').first().locator('select').selectOption('delivered');
await d.waitForSelector('.order-row .status-delivered');
ok(true, 'администратор меняет статус заказа на «Доставлен»');
await d.go('#/admin/products');
await d.waitForSelector('.table tbody tr');
const rows = await d.locator('.table tbody tr').count();
ok(rows === 42, `в админке все товары каталога: ${rows}`);
await d.go('#/admin/products/new');
await d.waitForSelector('.editor');
ok(true, 'форма нового товара открывается');

step('Вход в один клик: покупатель');
await d.go('#/account');
await d.waitForSelector('.account-head');
await d.click('.account-head .btn-outline');
await d.waitForFunction(() => location.hash === '#/' || location.hash === '');
await d.go('#/login');
await d.click('[data-demo=customer]');
await d.waitForSelector('.account-head');
ok((await d.textContent('.account-head')).includes('Demo Customer'), 'покупатель входит в личный кабинет');
await d.go('#/admin');
await d.waitForSelector('.empty, .admin .stat-grid');
ok((await d.locator('.admin .stat-grid').count()) === 0, 'покупателя в админ-панель не пускает');

step('Примерочная: какие нейросети работают и как подключить точные');
await d.go('#/tryon');
await d.waitForSelector('.ai-setup[data-ai=video]');
const photoCard = await d.textContent('.ai-setup[data-ai=photo]');
const videoCard = await d.textContent('.ai-setup[data-ai=video]');
ok(/Hugging Face/.test(photoCard) && /Подключить Gemini/.test(photoCard), 'AI-фото: сейчас бесплатные нейросети, рядом — «Подключить Gemini»');
ok(/Сейчас: бесплатный ролик из AI-фото \(Wan 2\.2\)/.test(videoCard) && /нейросеть снимает короткий ролик/.test(videoCard) && /Подключить Decart/.test(videoCard), 'AI-видео: сейчас бесплатный ролик из AI-фото (Wan 2.2), рядом — «Подключить Decart» для живого видео');
await d.click('.ai-setup[data-ai=photo] .btn');
await d.waitForSelector('.modal input');
ok(/Gemini/.test(await d.textContent('.modal')) && (await d.locator('.modal input[type=password], .modal input[type=text]').count()) >= 1, 'ключ Gemini вводит сам пользователь в окне настройки');
await d.keyboard.press('Escape');
await d.waitForFunction(() => !document.querySelector('.modal'));
await d.click('.ai-setup[data-ai=video] .btn');
await d.waitForSelector('.live-settings');
ok(/Decart/.test(await d.textContent('.live-settings')), 'окно подключения Decart открывается из примерочной');

step('Оплата переводом по QR (MBANK): деньги идут мимо сайта, оплату подтверждает продавец');
await d.go('#/product/tommy-hilfiger-linear-logo-fleece-drawstring-hoody');
await d.waitForSelector('.pinfo .size-btn');
await d.click('.pinfo .size-btn:not([disabled]) >> nth=0');
await d.click('.buy-row .btn-grow');
await d.waitForSelector('.drawer-right .mini-item');
await d.go('#/checkout');
await d.waitForSelector('.checkout-form');
ok(/Перевод по QR \(MBANK\)/.test(await d.textContent('.pay-opt:has(input[value=transfer])')), 'в оформлении заказа есть способ «Перевод по QR (MBANK)»');
await d.fill('input[autocomplete=name]', 'Покупатель Перевод');
await d.fill('input[type=tel]', '+996 555 123 456');
await d.fill('input[autocomplete="street-address"]', 'ул. Медерова, 68');
await d.check('input[value=transfer]');
ok(/QR-код и номер для перевода/.test(await d.textContent('.summary')), 'под кнопкой сказано, что будет дальше: покажем QR-код и номер');
await d.click('.summary .btn-block');
await d.waitForSelector('[data-pay=transfer]');
const payNo = (await d.textContent('.order-done h1 .order-no')).trim();
const payHash = await d.evaluate(() => location.hash);
const payCard = (await d.textContent('[data-pay=transfer]')).replace(/\s+/g, ' ');
const paySum = (await d.textContent('[data-pay=transfer] .pay-sum')).replace(/\s+/g, ' ').trim();
const totalText = (await d.textContent('.order-totals .total strong')).replace(/\s+/g, ' ').trim();
ok((await d.locator('[data-pay=transfer] .pay-qr-img svg').count()) === 1 && payCard.includes('+996 995 878 758') && payCard.includes('Максатбек Б.') && payCard.includes(payNo) && paySum === totalText && /\d/.test(paySum), `после оформления — QR, получатель, номер и сумма к переводу ${paySum}; в комментарий просим номер заказа ${payNo}`);
ok(((await d.getAttribute('[data-pay-link]', 'href')) || '').startsWith('https://pay.payqr.kg/qr/#'), 'кнопка «Открыть в приложении банка» ведёт по ссылке из QR продавца');
ok(/Переводить деньги не нужно/.test(await d.textContent('[data-pay-demo]')) && /Сайт деньги не принимает и не списывает/.test(payCard), 'в демо-версии прямо сказано: заказ продавцу не передаётся, деньги переводить не нужно');
ok(/ждёт перевода/.test(await d.textContent('.order-card')), 'заказ не «оплачен» сам по себе: статус «ждёт перевода»');
await d.go('#/account');
await d.waitForSelector('.account-head');
await d.click('.account-head .btn-outline');
await d.waitForFunction(() => location.hash === '#/' || location.hash === '');
await d.go('#/login');
await d.click('[data-demo=admin]');
await d.waitForSelector('.admin .stat-grid');
await d.go('#/admin/orders');
await d.waitForSelector('.order-row');
const payRow = d.locator('.order-row', { hasText: payNo });
await payRow.locator('summary').click();
ok(/Проверьте в банке перевод/.test(await payRow.textContent()) && (await d.locator('.order-row', { hasText: orderNo }).locator('.order-pay').count()) === 0, 'в заказах у перевода есть строка «Проверьте в банке перевод…», у заказа с оплатой при получении её нет');
await payRow.locator('.order-pay .btn').click();
await d.waitForSelector('.order-row [data-order-pay=paid]');
ok(/Оплата подтверждена/.test(await d.locator('.order-row', { hasText: payNo }).textContent()), 'администратор увидел перевод и нажал «Подтвердить оплату»');
await d.go(payHash);
await d.waitForSelector('[data-pay=paid]');
ok((await d.locator('[data-pay=transfer]').count()) === 0 && /оплачен/.test(await d.textContent('.order-card')), 'у покупателя заказ стал «оплачен», блок с QR убран');
await d.go('#/admin/payment');
await d.waitForSelector('.pay-admin');
const payForm = await d.evaluate(() => ({ on: document.querySelector('[data-pay-enabled]').checked, vals: [...document.querySelectorAll('.pay-admin-form input:not([type=checkbox]), .pay-admin-form textarea')].map((e) => e.value), qr: !!document.querySelector('.pay-admin-preview svg') }));
ok(payForm.on && payForm.vals[0] === 'MBANK' && payForm.vals[1] === 'Максатбек Б.' && payForm.vals[2] === '+996 995 878 758' && payForm.vals[3].startsWith('https://pay.payqr.kg/qr/#') && payForm.qr, 'в админке раздел «Оплата»: банк, получатель, номер, ссылка из QR и готовый QR');
await d.fill('.pay-admin-form textarea', 'javascript:alert(1)');
await d.click('.pay-admin-form .btn');
await d.waitForSelector('.pay-admin-form .field-error');
ok(/https:\/\//.test(await d.textContent('.pay-admin-form .field-error')), 'в ссылку для QR нельзя вставить ничего, кроме адреса https://');
await d.fill('.pay-admin-form textarea', '');
await d.uncheck('[data-pay-enabled]');
await d.click('.pay-admin-form .btn');
await d.waitForSelector('.pay-admin-preview .status-cancelled');
const metaOff = await d.evaluate(() => window.__NOIR_DEMO_API('/api/meta', 'GET'));
ok(metaOff.transfer === null && metaOff.features.transfer === false, 'оплату переводом можно выключить в админке — способ исчезает из оформления заказа');
await desk.close();

/* ---------- Телефон ---------- */
const { ctx: phone, p: m } = await open({ width: 390, height: 844 }, true);
const overflow = () => m.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth, wide: [...document.querySelectorAll('.admin-main *, .main > * *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 2 && !e.closest('.table-wrap, .admin-nav, .cx-row, .chips, .thumbs'); }).length }));

step('Телефон: админка и вход');
await m.go('#/login');
await m.waitForSelector('.demo-quick');
await m.click('[data-demo=admin]');
await m.waitForSelector('.admin .stat-grid');
let o = await overflow();
ok(o.doc <= o.vw && o.wide === 0, `обзор админки помещается в экран телефона (ширина ${o.doc} из ${o.vw})`);
ok((await m.evaluate(() => document.querySelector('.admin-nav a.active').getBoundingClientRect().height)) < 60, 'вкладки админки — в одну строку, не растягиваются');
await m.go('#/admin/products');
await m.waitForSelector('.table tbody tr');
const th = await m.evaluate(() => { const i = document.querySelector('.table .thumb').getBoundingClientRect(); const w = document.querySelector('.table-wrap'); return { w: Math.round(i.width), scroll: w.scrollWidth > w.clientWidth, doc: document.documentElement.scrollWidth, vw: innerWidth }; });
ok(th.w === 44 && th.scroll && th.doc <= th.vw, `таблица товаров прокручивается вбок, миниатюры ${th.w}px, страница не шире экрана`);
await m.go('#/admin/payment');
await m.waitForSelector('.pay-admin .pay-admin-preview svg');
o = await overflow();
ok(o.doc <= o.vw && o.wide === 0, 'раздел «Оплата» с QR помещается в экран телефона');

step('Телефон: примерочная');
await m.go('#/tryon');
await m.waitForSelector('.pick-grid .pick-card');
o = await overflow();
ok(o.doc <= o.vw && o.wide === 0, 'примерочная помещается в экран телефона');
const cols = await m.evaluate(() => getComputedStyle(document.querySelector('.tryon-pick .pick-grid')).gridTemplateColumns.split(' ').length);
ok(cols === 2, 'вещи в примерочной — в две колонки');

step('Телефон: ссылка из QR');
// QR показан на ноутбуке, а база у каждого устройства своя: телефон сам открывает примерочную этой вещи
const dbKey = () => Object.keys(localStorage).find((x) => /^noir_demo_db/.test(x) && !/_r\d+$/.test(x));
const first = await m.evaluate((fn) => { const d = JSON.parse(localStorage.getItem(new Function(`return (${fn})()`)())); return { id: d.products[0].id, name: d.products[0].name.ru }; }, dbKey.toString());
const qrLink = `#tryon-${'q'.repeat(32)}_${first.id}_1`;
await m.go(qrLink);
await m.waitForSelector('.m-page h1');
ok((await m.textContent('.m-page h1')).trim() === first.name && (await m.locator('.m-page .btn-ai').count()) === 1, `ссылка из QR открывает на телефоне эту вещь («${first.name}») с кнопкой «Примерить в камере»`);
// прошло два часа: та же ссылка из истории браузера, со слайда или из чата (раньше — «срок действия QR-кода истёк» и тупик)
await m.evaluate((fn) => { const k = new Function(`return (${fn})()`)(); const d = JSON.parse(localStorage.getItem(k)); d.sessions.forEach((x) => { x.created -= 7200000; x.expires -= 7200000; }); localStorage.setItem(k, JSON.stringify(d)); }, dbKey.toString());
await m.go(qrLink);
await m.waitForSelector('.m-page h1, .empty', { timeout: 8000 });
ok((await m.locator('.m-page h1').count()) === 1 && !/истёк/.test(await m.textContent('.m-page')), 'та же ссылка через два часа снова открывает примерочную, а не «срок действия истёк»');
await phone.close();

step('Ключи API не попадают в код сайта');
{
  const fs = await import('fs');
  const KEYS = [/AIza[0-9A-Za-z_-]{35}/, /hf_[A-Za-z0-9]{30,}/, /\bsk-[A-Za-z0-9_-]{24,}/, /\bfa-[A-Za-z0-9]{12,}-[A-Za-z0-9]{20,}/];
  for (const f of ['docs/index.html', 'public/assets/app.js']) {
    const txt = fs.readFileSync(f, 'utf8');
    const hit = KEYS.find((re) => re.test(txt));
    ok(!hit, hit ? `${f}: найдена строка, похожая на ключ (${hit})` : `${f}: строк, похожих на ключи API, нет`);
  }
}

const jsErr = errs.filter((e) => !/ERR_|Failed to load resource/.test(e));
ok(!jsErr.length, jsErr.length ? `ошибки JS: ${[...new Set(jsErr)].slice(0, 3).join(' | ')}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
