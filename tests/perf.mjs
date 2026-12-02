// Скорость на телефоне: сайт не должен работать впустую. Демо-сборка, без сети, экран как у телефона.
// Проверяется:
//  1) фото под размер места: миниатюры и карточки не грузятся как фото 900 px; запасные варианты фото работают;
//  2) на страницах со списками нет бесконечных анимаций, первый экран замирает, когда его пролистали,
//     а фото слайдов грузятся по очереди;
//  3) камера: если кадров мало (медленный телефон), включается «экономный режим» и кадров становится больше;
//  4) сохранённые примерки не ломают хранилище браузера (копия уменьшается, старые вытесняются).
// Запуск: node scripts/build-demo.mjs && node tests/perf.mjs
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
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const PHOTO = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));

// нейросети позы и одежды заменены готовыми ответами; slow — «медленный телефон»: поза считается 70 мс
const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [23, 0.60, 0.64], [24, 0.40, 0.64], [25, 0.6, 0.8], [26, 0.4, 0.8], [27, 0.6, 0.95], [28, 0.4, 0.95]]);
  const LIVE = vis([[0, 0.5, 0.2], [11, 0.58, 0.40], [12, 0.42, 0.40], [13, 0.61, 0.62], [14, 0.39, 0.62], [15, 0.615, 0.80], [16, 0.385, 0.80], [23, 0.555, 0.78], [24, 0.445, 0.78]]);
  window.__poseCalls = 0;
  window.__NOIR_TEST_LANDMARKER = {
    detectForVideo(frame) {
      window.__poseCalls++;
      if (window.__slowPose) { const t = performance.now(); while (performance.now() - t < window.__slowPose) { /* считаем позу */ } }
      return { landmarks: [(frame.height || frame.videoHeight) > (frame.width || frame.videoWidth) ? POSE : LIVE], segmentationMasks: [] };
    },
  };
  const empty = (c) => { const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = empty(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = empty(c); if (cb) cb(r); return r; } };
  try { sessionStorage.setItem('noir_demo_banner', '0'); } catch { /* ignore */ }
};

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ru-RU', permissions: ['camera'] };
const ctx = await browser.newContext(phone);
await ctx.addInitScript(FAKES);
// «Pexels»: ok — фото приходят; small404 — уменьшенных копий нет, есть только исходное; off — сети нет; hang — фото не приходят вовсе
const shop = { mode: 'ok', log: [] };
await ctx.route(/^https?:\/\//, (r) => {
  const u = new URL(r.request().url());
  if (u.hostname !== 'images.pexels.com') return r.abort();
  const w = Number(u.searchParams.get('w')) || 0;
  shop.log.push(w);
  if (shop.mode === 'hang') return undefined;
  if (shop.mode === 'off' || (shop.mode === 'small404' && w !== 900)) return shop.mode === 'off' ? r.abort('failed') : r.fulfill({ status: 404, body: 'nf' });
  return r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO });
});
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
const open = async (hash, sel) => { shop.log = []; await p.goto('about:blank'); await p.goto(PAGE + hash); if (sel) await p.waitForSelector(sel, { timeout: 15000 }); };
const widths = () => [...new Set(shop.log)].sort((a, b) => a - b);
const srcWidths = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((i) => Number((/^https:\/\/images\.pexels\.com\/[^#]*[?&]w=(\d+)/.exec(i.getAttribute('src') || '') || [])[1] || 0)), sel);
// анимации, которые крутятся без конца (они и держат процессор телефона занятым)
const endless = (scope = 'body') => p.evaluate((s) => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity && a.effect.target && a.effect.target.closest(s)).length, scope);

console.log('\n▸ Фото под размер места на экране');
await open('#/catalog', '.pcard img.fade-img.in');
await p.waitForTimeout(1200);
let cards = await srcWidths('.pcard-img img');
ok(cards.length >= 8 && cards.every((w) => w === 480) && !shop.log.includes(900), `каталог на телефоне: карточки просят фото шириной 480 px, а не 900 (запросы: ${widths().join(', ')})`);
ok((await p.locator('.pcard-img img.alt').count()) === 0, 'второе фото «при наведении» на телефоне не грузится: наведения там нет');
const ids = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('noir_demo_db')); const d = JSON.parse(localStorage.getItem(k)); const pr = d.products.find((x) => /hoodie/i.test(x.slug)) || d.products[0]; return { pid: pr.id, n: d.products.length }; });
const tok = `${'a'.repeat(32)}_${ids.pid}_1`;
await open(`#tryon-${tok}`, '.m-gallery img');
await p.waitForSelector('.m-mini img', { timeout: 8000 });
await p.waitForTimeout(800);
const minis = await srcWidths('.m-mini img');
ok(minis.length >= 3 && minis.every((w) => w > 0 && w <= 320), `телефон после QR: миниатюры «ещё вещи» — ${[...new Set(minis)].join(', ')} px, крупное фото товара — 900 px`);
await open(`#/m/${tok}/tryon`, '.cam-status');
await p.waitForSelector('.toc-img img', { timeout: 8000 });
await p.waitForTimeout(2500);
const thumbs = await srcWidths('.toc-img img');
const big = shop.log.filter((w) => w === 900).length;
ok(thumbs.length >= 6 && thumbs.every((w) => w === 240) && big <= 2, `экран камеры: ${thumbs.length} миниатюр каталога по 240 px; фото 900 px запрошено ${big} раз (раньше — каждая миниатюра)`);

console.log('\n▸ Запасные варианты фото');
shop.mode = 'small404';
await open('#/catalog', '.pcard img.fade-img');
await p.waitForFunction(() => { const im = [...document.querySelectorAll('.pcard-img img')].slice(0, 4); return im.length === 4 && im.every((i) => i.complete && i.naturalWidth > 1); }, null, { timeout: 10000 }).catch(() => {});
const retried = await p.evaluate(() => [...document.querySelectorAll('.pcard-img img')].slice(0, 4).map((i) => ({ src: i.getAttribute('src') || '', w: i.naturalWidth })));
ok(retried.length === 4 && retried.every((i) => /[?&]w=900\b/.test(i.src) && i.w > 1), 'уменьшенная копия не пришла → сайт сам взял исходное фото (900 px)');
shop.mode = 'off';
await open('#/catalog', '.pcard img.fade-img');
await p.waitForFunction(() => { const im = [...document.querySelectorAll('.pcard-img img')].slice(0, 4); return im.length === 4 && im.every((i) => i.complete && i.naturalWidth > 1 && !/pexels/.test(i.getAttribute('src') || '')); }, null, { timeout: 10000 }).catch(() => {});
const drawn = await p.evaluate(() => [...document.querySelectorAll('.pcard-img img')].slice(0, 4).map((i) => ({ pexels: /pexels/.test(i.getAttribute('src') || ''), w: i.naturalWidth })));
ok(drawn.length === 4 && drawn.every((i) => !i.pexels && i.w > 1), 'фото недоступны совсем → в карточках рисунки вещей, пустых мест нет');

console.log('\n▸ Сайт не работает впустую');
shop.mode = 'hang'; // фото «зависли»: раньше под каждым без конца переливалась заглушка
await open('#/catalog', '.pcard');
await p.waitForTimeout(2500);
const idleCatalog = await endless();
await open('#/tryon', '.pick-img, .tryon-landing');
await p.waitForTimeout(2500);
const idleTryon = await endless();
ok(idleCatalog === 0 && idleTryon === 0, `каталог и выбор вещи в покое: бесконечных анимаций нет (${idleCatalog} и ${idleTryon}), даже пока фото не загрузились`);
shop.mode = 'ok';
await open('#/', '.stage .stage-frame img');
await p.waitForTimeout(900);
const slides = await p.evaluate(() => { const im = [...document.querySelectorAll('.stage-frame img')]; return { all: im.length, loaded: im.filter((i) => i.getAttribute('src')).length }; });
ok(slides.all >= 3 && slides.loaded === 2, `первый экран: из ${slides.all} фото слайдов при открытии грузятся 2 (текущий и следующий), остальные — когда до них дойдёт очередь`);
const live = await endless('.stage');
await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await p.waitForFunction(() => document.querySelector('.stage.paused'), null, { timeout: 5000 }).catch(() => {});
const onIdx = () => p.evaluate(() => [...document.querySelectorAll('.stage-frame img')].findIndex((i) => i.classList.contains('on')));
const before = await onIdx();
await p.waitForTimeout(6200); // слайд сменился бы через 5,2 с
const paused = { cls: !!(await p.$('.stage.paused')), anims: await endless('.stage'), same: (await onIdx()) === before };
ok(live >= 1 && paused.cls && paused.anims === 0 && paused.same, `первый экран пролистали → слайды и анимации замерли (было анимаций ${live}, стало ${paused.anims})`);
await p.evaluate(() => window.scrollTo(0, 0));
await p.waitForFunction(() => document.querySelector('.stage') && !document.querySelector('.stage.paused'), null, { timeout: 5000 }).catch(() => {});
ok(!(await p.$('.stage.paused')) && (await endless('.stage')) >= 1, 'вернулись наверх → первый экран снова живой');

console.log('\n▸ Телефон после QR: файлы нейросети позы качаются заранее');
// настоящие нейросети здесь не запускаются: проверяется только, что сайт заранее просит нужные файлы (и не просит лишние)
const preloadRun = async (init) => {
  const cx = await browser.newContext(phone);
  if (init) await cx.addInitScript(init);
  const got = [];
  await cx.route(/^https?:\/\//, (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'images.pexels.com') return r.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTO });
    if (u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'storage.googleapis.com') { got.push(u.pathname.split('/').pop()); return r.fulfill({ status: 200, contentType: 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: 'x' }); }
    return r.abort();
  });
  const pg = await cx.newPage();
  await pg.goto(`${PAGE}#tryon-${tok}`);
  await pg.waitForSelector('.m-gallery img', { timeout: 15000 });
  await pg.waitForTimeout(700);
  const early = got.length;
  await pg.waitForTimeout(2600);
  await cx.close();
  return { early, got };
};
const pre = await preloadRun(null);
ok(pre.early === 0 && pre.got.length === 4 && ['vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'pose_landmarker_lite.task'].every((f) => pre.got.includes(f)),
  `пока человек смотрит карточку вещи, в кеш скачиваются движок и нейросеть позы (${pre.got.join(', ')}); страницу это не задерживает`);
ok(!pre.got.some((f) => /selfie_multiclass/.test(f)), 'тяжёлая нейросеть одежды (около 16 МБ) заранее не качается — только в камере');
const saver = await preloadRun(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }); });
ok(saver.got.length === 0, 'включена экономия трафика → заранее ничего не качается');

console.log('\n▸ Камера: один кадр — один расчёт');
// экран обновляется 60–120 раз в секунду, камера даёт до 30 кадров: один и тот же кадр заново не считается
const camFps = async (pg) => Number((/(\d+)\s*FPS/.exec(await pg.textContent('.cam-status').catch(() => '')) || [])[1] || 0);
await open(`#/m/${tok}/tryon`, '.cam-status');
await p.waitForFunction(() => /\d+\s*FPS/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(2300);
const screenRate = await p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(Math.round(n / 1.5)); }; requestAnimationFrame(f); }));
const moving = await camFps(p);
await p.evaluate(() => document.querySelector('.cam-video').pause()); // кадры перестали приходить
await p.waitForTimeout(2700);
const still = await camFps(p);
await p.evaluate(() => document.querySelector('.cam-video').play());
await p.waitForTimeout(2700);
const again = await camFps(p);
ok(moving >= 8 && moving <= 31, `примерка считается ${moving} раз в секунду — не чаще, чем приходят кадры камеры (экран при этом обновляется ${screenRate} раз в секунду)`);
ok(still <= 6 && again >= 8, `новых кадров нет → картинка не пересчитывается (${still} в секунду вместо ${moving}); кадры пошли — снова ${again}`);

// браузер, в котором «время видео» не двигается: примерка не должна замереть на 4 кадрах
const odd = await browser.newContext(phone);
await odd.addInitScript(FAKES);
await odd.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { get() { return 0; }, set() {}, configurable: true }); });
await odd.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTO }) : r.abort()));
const o = await odd.newPage();
o.on('pageerror', (e) => errors.push(e.message));
await o.goto(`${PAGE}#/m/${tok}/tryon`);
await o.waitForSelector('.cam-status', { timeout: 15000 });
await o.waitForFunction(() => /\d+\s*FPS/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
await o.waitForTimeout(3300);
const oddFps = await camFps(o);
const oddText = (await o.textContent('.cam-status').catch(() => '')).replace(/\s+/g, ' ');
ok(oddFps >= 20 && /Фигура распознана/.test(oddText), `«время видео» стоит на месте → примерка всё равно идёт: ${oddFps} раз в секунду, фигура распознана`);
await odd.close();

console.log('\n▸ Камера на медленном телефоне');
const slow = await browser.newContext(phone);
await slow.addInitScript(FAKES);
await slow.addInitScript(() => { window.__slowPose = 70; window.__NOIR_TEST_GOVERNOR = true; });
await slow.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
const c = await slow.newPage();
c.on('pageerror', (e) => errors.push(e.message));
await c.goto(`${PAGE}#/m/${tok}/tryon`);
await c.waitForSelector('.cam-status', { timeout: 15000 });
const fpsNow = async () => Number((/(\d+)\s*FPS/.exec(await c.textContent('.cam-status').catch(() => '')) || [])[1] || 0);
const rate = async (ms) => { const a = await c.evaluate(() => window.__poseCalls); await c.waitForTimeout(ms); return ((await c.evaluate(() => window.__poseCalls)) - a) / (ms / 1000); };
await c.waitForFunction(() => /\d+\s*FPS/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
const fps0 = await fpsNow();
const lite = await c.waitForSelector('.cam-status [data-lite]', { timeout: 20000 }).then(() => true).catch(() => false);
await c.waitForFunction(() => Number((document.querySelector('.cam-status [data-lite]') || { dataset: {} }).dataset.lite) >= 2, null, { timeout: 15000 }).catch(() => {});
await c.waitForTimeout(3200);
const level = Number(await c.getAttribute('.cam-status [data-lite]', 'data-lite').catch(() => 0));
const fps1 = await fpsNow();
const poseRate = await rate(2000);
const statusText = (await c.textContent('.cam-status').catch(() => '')).replace(/\s+/g, ' ').trim();
ok(lite && /экономный режим/.test(statusText), `мало кадров (${fps0} в секунду) → сайт сам включил «экономный режим» (в строке состояния: «${statusText.slice(0, 70)}»)`);
ok(level >= 2 && fps1 >= fps0 * 1.3 && poseRate < fps1 * 0.75, `экономный режим: поза считается через кадр (${poseRate.toFixed(0)} раз в секунду), кадров стало ${fps1} вместо ${fps0}`);
await slow.close();

console.log('\n▸ Сохранённые примерки и хранилище браузера');
shop.mode = 'ok';
await open(`#tryon-${tok}`, '.m-gallery img');
const saved = await p.evaluate(async (token) => {
  const api = window.__NOIR_DEMO_API;
  const key = Object.keys(localStorage).find((k) => /^noir_demo_db[^]*$/.test(k) && !/_r\d+$/.test(k));
  const dbLen = () => localStorage.getItem(key).length;
  const stored = () => JSON.parse(localStorage.getItem(key));
  const imgKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(key + '_r'));
  const base = dbLen();
  // «результат нейросети» 1536×2048 — как у Gemini с чёткостью 2K
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 2048; const x = cv.getContext('2d');
  const im = x.createImageData(cv.width, cv.height); for (let i = 0; i < im.data.length; i += 4) { im.data[i] = (i * 7) % 255; im.data[i + 1] = (i * 13) % 255; im.data[i + 2] = (i * 29) % 255; im.data[i + 3] = 255; } x.putImageData(im, 0, 0);
  const big = cv.toDataURL('image/jpeg', 0.92);
  let last = null;
  for (let i = 0; i < 14; i++) last = await api(`/api/m/${token}/results`, 'POST', { image: big, productId: 1, colorId: 1 });
  const img = await new Promise((res) => { const el = new Image(); el.onload = () => res(el); el.src = localStorage.getItem(`${key}_r${last.id}`); });
  const t0 = performance.now(); for (let i = 0; i < 5; i++) await api(`/api/m/${token}/event`, 'POST', { type: 'size', data: { size: 'M' } }); const perCall = (performance.now() - t0) / 5 - 60;
  const a = { bigLen: big.length, storedLen: localStorage.getItem(`${key}_r${last.id}`).length, w: img.naturalWidth, h: img.naturalHeight, count: stored().results.length, keys: imgKeys().length, grow: dbLen() - base, inline: stored().results.some((r) => r.image), perCall };
  // место кончилось: три примерки, хранилище забито до предела, сохраняем четвёртую — каталог и действия магазина должны уцелеть
  window.__NOIR_DEMO_RESET();
  for (let i = 0; i < 3; i++) await api(`/api/m/${token}/results`, 'POST', { image: big, productId: 1, colorId: 1 });
  const had = stored().results.length;
  let filler = 0;
  try { const chunk = 'x'.repeat(200 * 1024); for (; filler < 60; filler++) localStorage.setItem('fill_' + filler, chunk); } catch { /* предел достигнут */ }
  const more = await api(`/api/m/${token}/results`, 'POST', { image: big, productId: 1, colorId: 1 });
  await api('/api/cart/items', 'POST', {}).catch(() => {}); // любое действие магазина — база должна сохраняться
  await api(`/api/m/${token}/event`, 'POST', { type: 'size', data: { size: 'L' } });
  const after = stored();
  const b = { filler, had, afterCount: after.results.length, keysAfter: imgKeys().length, hasNew: after.results.some((r) => r.id === more.id) && !!localStorage.getItem(`${key}_r${more.id}`), products: after.products.length, lastEvent: (after.sessions.find((s) => s.token === token) || { events: [] }).events.slice(-1)[0] };
  for (let i = 0; i < 60; i++) localStorage.removeItem('fill_' + i);
  // прежние версии сайта: база старого каталога и картинка удалённой примерки — мусор, который занимал место
  localStorage.setItem('noir_demo_db_v4_c1_0', 'x'.repeat(50000)); localStorage.setItem(key + '_r999999', 'x'.repeat(50000));
  // и прежний формат: картинка примерки лежит внутри базы
  const old = stored(); const first = old.results[0]; first.image = localStorage.getItem(`${key}_r${first.id}`); localStorage.removeItem(`${key}_r${first.id}`);
  localStorage.setItem(key, JSON.stringify(old));
  b.oldId = first.id; b.oldLen = first.image.length;
  return { ...a, ...b };
}, tok);
ok(saved.w === 768 && saved.h === 1024 && saved.storedLen < saved.bigLen / 2, `примерка 1536×2048 (${Math.round(saved.bigLen / 1024)} КБ) хранится копией ${saved.w}×${saved.h} (${Math.round(saved.storedLen / 1024)} КБ); на экране остаётся полная`);
ok(saved.count === 12 && saved.keys === 12 && !saved.inline && saved.grow < 4000, `сохранено 14 примерок → лежат 12 последних, картинки — отдельно от базы (база выросла на ${saved.grow} символов, а не на мегабайты)`);
ok(saved.perCall < 40, `обычное действие магазина при 12 сохранённых примерках записывает только базу: ${Math.max(0, saved.perCall).toFixed(0)} мс сверх задержки демо`);
ok(saved.filler < 60 && saved.had === 3 && saved.hasNew && saved.afterCount <= 3 && saved.keysAfter === saved.afterCount && saved.products === ids.n && saved.lastEvent && saved.lastEvent.data.size === 'L',
  `место в хранилище кончилось → новая примерка сохранена, самая старая вытеснена (было ${saved.had}, стало ${saved.afterCount} вместе с новой), каталог цел, действия магазина сохраняются`);
await open('#/catalog', '.pcard');
const tidy = await p.evaluate((o) => {
  const key = Object.keys(localStorage).find((k) => /^noir_demo_db/.test(k) && !/_r\d+$/.test(k));
  const d = JSON.parse(localStorage.getItem(key));
  return { old: localStorage.getItem('noir_demo_db_v4_c1_0'), orphan: Object.keys(localStorage).some((k) => /_r999999$/.test(k)), inline: d.results.some((r) => r.image), moved: (localStorage.getItem(`${key}_r${o.id}`) || '').length === o.len, count: d.results.length };
}, { id: saved.oldId, len: saved.oldLen });
ok(tidy.old === null && !tidy.orphan, 'при следующем открытии сайт убрал из хранилища базу прежней версии каталога и картинку удалённой примерки');
ok(!tidy.inline && tidy.moved && tidy.count === saved.afterCount, 'примерки, сохранённые прежней версией сайта (картинка внутри базы), перенесены в новый вид и не потерялись');

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ').slice(0, 300)}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
