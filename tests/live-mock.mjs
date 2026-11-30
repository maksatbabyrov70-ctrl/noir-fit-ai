// Проверка живой AI-примерки (Decart) и перетаскивания вещей без сети и без ключа:
// SDK Decart подменяется заглушкой, которая возвращает «нейро-видео» из canvas.
// Запуск: node scripts/build-demo.mjs && node tests/live-mock.mjs
import { createRequire } from 'module';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
const require = createRequire(import.meta.url);
let pw;
for (const p of [undefined, '/opt/npm-tools/node_modules', (() => { try { return execSync('npm root -g').toString().trim(); } catch { return ''; } })()]) {
  try { pw = p ? require(require.resolve('playwright', { paths: [p] })) : require('playwright'); break; } catch { /* next */ }
}
const PAGE = 'file://' + path.resolve('docs/index.html');
const OUT = process.env.SHOTS || '/tmp/live';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };

const MOCK = `
export const models = { realtime: (name) => ({ name, width: 1280, height: 720, fps: 25 }) };
export function createDecartClient(opts) {
  const log = window.__decart = window.__decart || { calls: [], connects: 0, disconnected: 0 };
  log.opts = { hasKey: !!opts.apiKey, provider: typeof opts.apiKeyProvider };
  return { realtime: { async connect(stream, o) {
    log.connects++; log.model = o.model.name; log.tracks = stream.getVideoTracks().length;
    await new Promise((r) => setTimeout(r, window.__decartDelay || 200));
    const c = document.createElement('canvas'); c.width = 640; c.height = 360;
    const x = c.getContext('2d'); let n = 0;
    const timer = setInterval(() => { x.fillStyle = 'hsl(' + (n++ * 9 % 360) + ',60%,45%)'; x.fillRect(0, 0, 640, 360); x.fillStyle = '#fff'; x.font = 'bold 56px sans-serif'; x.fillText('LIVE AI', 200, 200); }, 40);
    setTimeout(() => o.onRemoteStream(c.captureStream(25)), 150);
    const h = {};
    setTimeout(() => h.connectionChange && h.connectionChange('generating'), 300);
    setTimeout(() => h.generationTick && h.generationTick({ seconds: 3 }), 600);
    return {
      on(ev, f) { h[ev] = f; },
      async setImage(img, op) { log.calls.push({ blob: img instanceof Blob, size: img && img.size, prompt: op && op.prompt, enhance: op && op.enhance }); },
      disconnect() { clearInterval(timer); log.disconnected++; },
    };
  } } };
}`;
const route = (ctx) => Promise.all(['https://cdn.jsdelivr.net/npm/@decartai/sdk/+esm', 'https://esm.sh/@decartai/sdk'].map((u) => ctx.route(u, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: MOCK }))));

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];

/* ---------- Компьютер: плавающее окно Try-On ---------- */
console.log('\n▸ Компьютер: окно Try-On, AI Live, перетаскивание');
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU', permissions: ['camera'] });
await route(desk);
const d = await desk.newPage(); d.on('pageerror', (e) => errors.push('desk ' + e.message));
await d.goto(PAGE + '#/product/nike-sportswear-club-fleece-full-zip-hoodie');
await d.waitForSelector('.pinfo h1');
await d.click('.pinfo .btn-ai');
await d.waitForSelector('.tow-live', { timeout: 10000 });
await d.click('.tow-live');
await d.waitForSelector('.live-settings');
ok(true, 'без ключа «AI Live» открывает настройки с инструкцией');
await d.fill('.live-settings input', 'dct_test_key');
await d.click('.live-settings button[type=submit]');
await d.waitForSelector('.live-layer');
await d.waitForFunction(() => { const v = document.querySelector('.live-video'); return v && v.readyState >= 2 && v.videoWidth > 0; }, null, { timeout: 8000 });
ok(true, 'живое видео от «нейросети» показывается в окне');
await d.waitForFunction(() => window.__decart && window.__decart.calls.length >= 1, null, { timeout: 5000 });
let log = await d.evaluate(() => window.__decart);
ok(log.model === 'lucy-vton-latest' && log.tracks === 1, `модель ${log.model}, камера передана`);
ok(log.calls[0].blob && log.calls[0].size > 5000 && log.calls[0].enhance === false, `отправлено фото вещи (${Math.round(log.calls[0].size / 1024)} КБ)`);
ok(/^Substitute the current top with the .*hoodie from the reference image/i.test(log.calls[0].prompt), `промпт: «${log.calls[0].prompt}»`);
await d.waitForTimeout(1900);
const bar = await d.textContent('.live-bar');
ok(/AI-видео/.test(bar) && /\$0\.\d\d/.test(bar), `статус: ${bar.trim()}`);
ok(!(await d.locator('.live-dressing').count()), 'плашка «Надеваем…» исчезает после применения');
ok(!(await d.locator('.tow-ai').count()), 'в живом режиме кнопка AI-фото скрыта');
await d.screenshot({ path: `${OUT}/01-desk-live.png` });

// перетаскиваем другой товар каталога прямо на окно
const dt = await d.evaluateHandle(() => { const x = new DataTransfer(); x.setData('application/x-noir-product', JSON.stringify({ slug: 'champion-reverse-weave-hoodie' })); return x; });
await d.dispatchEvent('.tow-body', 'dragover', { dataTransfer: dt });
ok((await d.textContent('.drop-pill')).includes('Отпустите'), 'при перетаскивании плашка подсказывает «Отпустите»');
await d.dispatchEvent('.tow-body', 'drop', { dataTransfer: dt });
await d.waitForFunction(() => window.__decart.calls.length >= 2, null, { timeout: 5000 });
log = await d.evaluate(() => window.__decart);
ok(/Champion/i.test(log.calls[1].prompt) && (await d.textContent('.tow-foot')).includes('Champion'), 'перетащенный товар надевается в живом видео');

// перетаскиваем файл картинки
const dt2 = await d.evaluateHandle(async () => {
  const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#1f4e8c'; x.fillRect(120, 120, 360, 560);
  const b = await new Promise((r) => c.toBlob(r, 'image/png'));
  const t = new DataTransfer(); t.items.add(new File([b], 'shirt.png', { type: 'image/png' })); return t;
});
await d.dispatchEvent('.tow-body', 'drop', { dataTransfer: dt2 });
await d.waitForFunction(() => window.__decart.calls.length >= 3, null, { timeout: 5000 });
log = await d.evaluate(() => window.__decart);
ok(/garment from the reference image/.test(log.calls[2].prompt) && (await d.textContent('.tow-foot')).includes('Вещь с картинки'), 'картинка-файл надевается как «вещь с картинки»');

// сохранить кадр из живого видео
await d.click('.tow-side button[aria-label="Сохранить"]');
await d.waitForSelector('.tow-shot img', { timeout: 6000 });
const shotW = await d.evaluate(() => document.querySelector('.tow-shot img').naturalWidth);
ok(shotW >= 600, `кадр из живого видео сохранён (${shotW}px)`);
await d.click('.tow-shot button');

// стоп → обратно обычная AR-примерка
await d.click('.live-bar button');
await d.waitForTimeout(500);
log = await d.evaluate(() => window.__decart);
ok(log.disconnected === 1 && !(await d.locator('.live-layer').count()) && (await d.locator('.tow-live').count()) === 1, '«Стоп» отключает Decart и возвращает AR-примерку');

// гонка: «Стоп» во время подключения не должен оставлять платную сессию
await d.evaluate(() => { window.__decartDelay = 1500; });
await d.click('.tow-live');
await d.waitForSelector('.live-bar button');
await d.click('.live-bar button');
await d.waitForTimeout(2200);
log = await d.evaluate(() => window.__decart);
ok(log.connects === 2 && log.disconnected === 2 && !(await d.locator('.live-layer').count()), 'остановка во время подключения закрывает запоздавшую сессию');
await d.evaluate(() => { window.__decartDelay = 200; });

/* ---------- Телефон: полноэкранная камера ---------- */
console.log('\n▸ Телефон: камера, AI Live, фото вещи');
const phone = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await route(phone);
const m = await phone.newPage(); m.on('pageerror', (e) => errors.push('phone ' + e.message));
await m.addInitScript(() => localStorage.setItem('noir_decart_key', 'dct_test_key'));
await m.goto(PAGE + '#/product/nike-sportswear-club-fleece-full-zip-hoodie');
await m.waitForSelector('.pinfo h1');
await m.click('.pinfo .btn-ai');
await m.waitForSelector('.cam-canvas', { timeout: 10000 });
await m.waitForSelector('.cam-pills .live-btn', { timeout: 10000 });
ok((await m.textContent('.drop-pill')).includes('Выбрать фото вещи'), 'на телефоне плашка предлагает выбрать фото вещи');
await m.screenshot({ path: `${OUT}/02-phone-ar.png` });
await m.click('.cam-pills .live-btn');
await m.waitForFunction(() => { const v = document.querySelector('.live-video'); return v && v.readyState >= 2; }, null, { timeout: 8000 });
await m.waitForTimeout(1900);
ok(!(await m.locator('.cam-status').count()) && !(await m.locator('.cam-toggles').count()), 'в живом режиме AR-переключатели скрыты');
await m.screenshot({ path: `${OUT}/03-phone-live.png` });
// выбор фото вещи с телефона
const png = await m.evaluate(async () => { const c = document.createElement('canvas'); c.width = 500; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 500, 600); x.fillStyle = '#b8860b'; x.fillRect(100, 80, 300, 440); return c.toDataURL('image/png').split(',')[1]; });
await m.setInputFiles('.drop-pill input', { name: 'jacket.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await m.waitForFunction(() => window.__decart.calls.length >= 2, null, { timeout: 5000 });
ok((await m.textContent('.cam-sheet .cam-line')).includes('Вещь с картинки'), 'фото из галереи надевается в живом видео');
await m.click('.cam-top .cam-btn[aria-label]:last-child');
await m.waitForFunction(() => window.__decart.connects >= 2 && window.__decart.disconnected >= 1, null, { timeout: 6000 });
ok(true, 'переключение камеры в живом режиме переподключает AI');
await m.click('.live-bar button');
await m.waitForTimeout(400);
ok(!(await m.locator('.live-layer').count()) && (await m.locator('.cam-status').count()) === 1, 'выход из живого режима возвращает AR');

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ')}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
