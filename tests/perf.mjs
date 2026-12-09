// Скорость на телефоне: сайт не должен работать впустую. Демо-сборка, без сети, экран как у телефона.
// Проверяется:
//  1) фото под размер места: миниатюры и карточки не грузятся как фото 900 px; запасные варианты фото работают;
//  2) на страницах со списками нет бесконечных анимаций, первый экран замирает, когда его пролистали,
//     а фото слайдов грузятся по очереди;
//  3) камера: если телефон не успевает за камерой, тяжёлые расчёты расходятся по разным кадрам (ступени скорости),
//     кадров становится больше, ступень запоминается; если редко снимает сама камера — качество не снижается;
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

// нейросети позы и одежды заменены готовыми ответами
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

console.log('\n▸ Телефон после QR: до камеры ничего лишнего не качается');
// Нейросети (около 20 МБ) грузятся только на экране камеры. Заранее сайт их не качает: на мобильном интернете
// это тормозило страницу и удваивало трафик, а браузер после первого раза и так берёт их из своего кеша.
{
  const cx = await browser.newContext(phone);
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
  await pg.waitForTimeout(3300);
  await cx.close();
  ok(got.length === 0, `карточка вещи после QR: файлы нейросетей не запрашиваются (${got.length} запросов) — они грузятся только в камере`);
}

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

console.log('\n▸ Телефон не успевает за камерой');
// «Нейросети» с ценой, как на настоящем телефоне: поза 18 мс, чтение силуэта 6 мс, нейросеть одежды 20 мс.
// Если считать всё в одном кадре, выходит вдвое меньше кадров, чем даёт камера. Человек в кадре плавно ходит влево-вправо.
const COSTLY = (cost) => {
  const burn = (ms) => { if (!ms) return; const t = performance.now(); while (performance.now() - t < ms) { /* считаем */ } };
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const base = [[0, 0.5, 0.2], [7, 0.54, 0.19], [8, 0.46, 0.19], [11, 0.62, 0.40], [12, 0.38, 0.40], [13, 0.66, 0.60], [14, 0.34, 0.60], [15, 0.67, 0.78], [16, 0.33, 0.78], [23, 0.57, 0.80], [24, 0.43, 0.80]];
  window.__truth = (t) => 0.62 + Math.sin(t / 900) * 0.08; // где на самом деле левое плечо в момент t
  window.__cost = { pose: 0, mask: 0, seg: 0 };
  let W = 0, H = 0, arr = null;
  window.__NOIR_TEST_LANDMARKER = {
    detectForVideo(frame) {
      const t = performance.now();
      window.__cost.pose++; burn(cost.pose);
      const w = frame.width || frame.videoWidth, h = frame.height || frame.videoHeight, dx = window.__still ? 0 : Math.sin(t / 900) * 0.08;
      if (w !== W || h !== H) { W = w; H = h; arr = new Float32Array(w * h).fill(1); }
      const mask = { width: w, height: h, getAsFloat32Array() { window.__cost.mask++; burn(cost.mask); return arr; }, close() {} };
      return { landmarks: [vis(base.map(([i, x, y]) => [i, x + dx, y]))], segmentationMasks: [mask] };
    },
  };
  const segOut = (c) => { window.__cost.seg++; burn(cost.seg); const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h).fill(4), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = segOut(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = segOut(c); if (cb) cb(r); return r; } };
  window.__NOIR_TEST_GOVERNOR = true;
  window.__NOIR_TEST_ENGINE = (e) => { window.__eng = e; };
  // подставная камера Chromium называет себя «20 кадров в секунду», хотя даёт 30 — как настоящая камера телефона
  try { const gs = MediaStreamTrack.prototype.getSettings; MediaStreamTrack.prototype.getSettings = function getSettings() { return { ...gs.call(this), frameRate: 30 }; }; } catch { /* нет камеры */ }
};
// новый телефон (о нём ещё ничего не известно) не ждёт подбора: сразу начинает со второй ступени
const fresh = await browser.newContext(phone);
await fresh.addInitScript(FAKES);
await fresh.addInitScript(COSTLY, { pose: 18, mask: 6, seg: 20 });
await fresh.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
const fr = await fresh.newPage();
fr.on('pageerror', (e) => errors.push(e.message));
await fr.goto(`${PAGE}#/m/${tok}/tryon`);
await fr.waitForSelector('.cam-status', { timeout: 15000 });
await fr.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || '') && Number(document.querySelector('.cam-status').dataset.level) > 0, null, { timeout: 15000 }).catch(() => {});
const frLevel = Number(await fr.getAttribute('.cam-status', 'data-level')) || 0;
await fr.waitForTimeout(2200);
const frFps = Number((/(\d+)\s*FPS/.exec(await fr.textContent('.cam-status')) || [])[1] || 0);
ok(frLevel === 2 && frFps >= 20, `новый телефон сразу начинает со второй ступени: уже в первые секунды ${frFps} кадров в секунду, без ожидания подбора`);
await fresh.close();

const slow = await browser.newContext(phone);
await slow.addInitScript(FAKES);
await slow.addInitScript(COSTLY, { pose: 18, mask: 6, seg: 20 });
// «до» меряем на ступени 0 — как у телефона, который в прошлый раз обходился без ступеней (один раз, дальше ступень живёт сама)
await slow.addInitScript(() => { try { if (!sessionStorage.getItem('lv0')) { sessionStorage.setItem('lv0', '1'); localStorage.setItem('noir_fit_level', '0'); } } catch { /* ignore */ } });
await slow.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
const c = await slow.newPage();
c.on('pageerror', (e) => errors.push(e.message));
const fpsOf = async (pg) => Number((/(\d+)\s*FPS/.exec(await pg.textContent('.cam-status').catch(() => '')) || [])[1] || 0);
const levelOf = async (pg) => Number(await pg.getAttribute('.cam-status', 'data-level').catch(() => 0)) || 0;
const avgFps = async (pg, n = 3) => { let sum = 0; for (let i = 0; i < n; i++) { await pg.waitForTimeout(1050); sum += await fpsOf(pg); } return sum / n; };
const rates = async (pg, ms) => { const a = await pg.evaluate(() => ({ ...window.__cost })); await pg.waitForTimeout(ms); const b = await pg.evaluate(() => ({ ...window.__cost })); const k = 1000 / ms; return { pose: (b.pose - a.pose) * k, mask: (b.mask - a.mask) * k, seg: (b.seg - a.seg) * k }; };
await c.goto(`${PAGE}#/m/${tok}/tryon`);
await c.waitForSelector('.cam-status', { timeout: 15000 });
await c.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || '') && /\d+\s*FPS/.test(document.querySelector('.cam-status').textContent), null, { timeout: 15000 }).catch(() => {});
const fps0 = await fpsOf(c);
const lv0 = await levelOf(c);
const stepped = await c.waitForFunction(() => Number(document.querySelector('.cam-status').dataset.level) >= 2, null, { timeout: 20000 }).then(() => true).catch(() => false);
await c.waitForTimeout(4200); // регулятор может дойти до третьей ступени
const level = await levelOf(c);
const fps1 = await avgFps(c, 3);
const r1 = await rates(c, 2000);
ok(lv0 === 0 && fps0 > 0 && fps0 <= 19, `всё в одном кадре: обработано ${fps0} кадров в секунду из 30, которые даёт камера`);
ok(stepped && level >= 2 && fps1 >= fps0 * 1.4, `сайт сам разнёс расчёты по разным кадрам (ступень ${level}): кадров стало ${fps1.toFixed(0)} вместо ${fps0}`);
ok(r1.pose < fps1 * 0.75 && r1.mask <= r1.pose * 0.8 && r1.seg <= 7, `в секунду: поза ${r1.pose.toFixed(0)} раз, чтение силуэта ${r1.mask.toFixed(0)}, нейросеть одежды ${r1.seg.toFixed(0)} — а кадров нарисовано ${fps1.toFixed(0)}`);
// между расчётами позы точки тела продолжают движение: вещь не «прилипает» к месту на пропущенных кадрах
const motion = await c.evaluate(() => new Promise((res) => {
  const e = window.__eng, rows = [];
  const draw = e.drawGarment.bind(e);
  e.drawGarment = (P, g) => { const t = performance.now(); rows.push({ fresh: e.cur === e.smooth, cur: Math.abs(e.cur[11].x - window.__truth(t)), stale: Math.abs(e.smooth[11].x - window.__truth(t)) }); return draw(P, g); };
  setTimeout(() => { e.drawGarment = draw; const between = rows.filter((r) => !r.fresh); const avg = (k) => between.reduce((s, r) => s + r[k], 0) / Math.max(1, between.length); res({ n: rows.length, between: between.length, cur: avg('cur'), stale: avg('stale') }); }, 4000);
}));
ok(motion.between > motion.n * 0.4 && motion.cur < motion.stale * 0.9, `кадры между расчётами позы (${motion.between} из ${motion.n}): точки тела идут дальше с прежней скоростью — ошибка положения плеча ${(motion.cur * 100).toFixed(2)}% кадра вместо ${(motion.stale * 100).toFixed(2)}%`);
await c.click('.cam-status');
await c.waitForSelector('.cam-diag-perf', { timeout: 4000 }).catch(() => {});
await c.waitForTimeout(1100);
const perfText = ((await c.textContent('.cam-diag-perf').catch(() => '')) || '').replace(/\s+/g, ' ').trim();
ok(/Камера 30 к\/с · обработано \d+ · ступень [234]/.test(perfText) && /Кадр \d+ мс: поза \d+ мс ×\d+ · силуэт \d+ ×\d+ · одежда \d+ ×\d+ · вещь \d+/.test(perfText), `в диагностике видно, на что уходит время: «${perfText.slice(0, 110)}»`);
const savedLevel = await c.evaluate(() => Number(localStorage.getItem('noir_fit_level')));
await c.goto('about:blank');
await c.goto(`${PAGE}#/m/${tok}/tryon`);
await c.waitForSelector('.cam-status', { timeout: 15000 });
await c.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || '') && /\d+\s*FPS/.test(document.querySelector('.cam-status').textContent), null, { timeout: 15000 }).catch(() => {});
await c.waitForTimeout(2300);
const again1 = { level: await levelOf(c), fps: await fpsOf(c) };
ok(savedLevel >= 2 && again1.level >= 2 && again1.fps >= fps0 * 1.3, `ступень запомнена для устройства (${savedLevel}): при следующем открытии камеры примерка сразу идёт быстро — ${again1.fps} кадров в секунду без разгона`);
// посадку «по фигуре» выключили: вещь просто накладывается по точкам тела — силуэт и нейросеть одежды больше не нужны
const keptLevel = await c.evaluate(() => Number(localStorage.getItem('noir_fit_level')));
await c.click('.cam-toggles button:nth-child(1)');
await c.waitForFunction(() => Number(document.querySelector('.cam-status').dataset.level) === 0, null, { timeout: 5000 }).catch(() => {});
await c.waitForTimeout(1500);
const rOff = await rates(c, 2000);
const off1 = { fps: await fpsOf(c), level: await levelOf(c), saved: await c.evaluate(() => Number(localStorage.getItem('noir_fit_level'))) };
ok(rOff.mask === 0 && rOff.seg === 0 && off1.level === 0 && rOff.pose >= off1.fps * 0.85 && off1.fps >= 25 && keptLevel >= 2 && off1.saved === keptLevel, `без посадки по фигуре силуэт и нейросеть одежды не считаются (${rOff.mask.toFixed(0)} и ${rOff.seg.toFixed(0)} раз в секунду), ступень такой примерки — ${off1.level}: поза в каждом кадре, ${off1.fps} кадров в секунду; для посадки по фигуре по-прежнему помнится ступень ${off1.saved}`);
await c.click('.cam-toggles button:nth-child(1)');
const back = await c.waitForFunction(() => Number(document.querySelector('.cam-status').dataset.level) >= 2, null, { timeout: 5000 }).then(() => true).catch(() => false);
await c.waitForTimeout(2200);
const rOn = await rates(c, 2000);
const on1 = { fps: await fpsOf(c), level: await levelOf(c) };
ok(back && rOn.seg >= 2 && rOn.mask >= 2 && on1.fps >= fps0 * 1.3, `посадку включили снова: ступень ${on1.level} вернулась сразу, без нового подбора — ${on1.fps} кадров в секунду, силуэт и нейросеть одежды снова работают`);
await slow.close();

// Режим энергосбережения: экран зовёт страницу 30 раз в секунду, и опоздавший кадр уже нельзя «догнать» следующим тактом.
// На ступени 4 вещь в тяжёлых кадрах не перерисовывается (берётся прошлый рисунок, сдвинутый за плечами) — кадры укладываются в такт.
const ecoPage = async (init, costs, level) => {
  const x = await browser.newContext(phone);
  await x.addInitScript(FAKES);
  await x.addInitScript(COSTLY, costs);
  if (init) await x.addInitScript(init);
  await x.addInitScript((lv) => { try { if (!sessionStorage.getItem('lvset')) { sessionStorage.setItem('lvset', '1'); localStorage.setItem('noir_fit_level', String(lv)); } } catch { /* ignore */ } }, level);
  await x.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
  const pg = await x.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`${PAGE}#/m/${tok}/tryon`);
  await pg.waitForSelector('.cam-status', { timeout: 15000 });
  await pg.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  return { x, pg };
};
// сколько раз в секунду вещь рисуется заново и сколько кадров обработано
const redraws = (pg, ms) => pg.evaluate((t) => new Promise((res) => {
  const e = window.__eng, draw = e.drawGarment.bind(e); let n = 0; const t0 = e.tick;
  e.drawGarment = (P, g) => { n++; return draw(P, g); };
  setTimeout(() => { e.drawGarment = draw; res({ draws: (n * 1000) / t, frames: ((e.tick - t0) * 1000) / t }); }, t);
}), ms);
const eco = await ecoPage(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf(() => raf(cb)); }, { pose: 18, mask: 6, seg: 20 }, 0);
const eco0 = await fpsOf(eco.pg);
const ecoTop = await eco.pg.waitForFunction(() => Number(document.querySelector('.cam-status').dataset.level) === 4, null, { timeout: 30000 }).then(() => true).catch(() => false);
await eco.pg.waitForTimeout(2200);
const eco1 = await avgFps(eco.pg, 3);
const ecoDraw = await redraws(eco.pg, 2000);
ok(ecoTop && eco1 >= 23 && eco1 >= eco0 * 1.5 && ecoDraw.draws < ecoDraw.frames * 0.75, `экран обновляется 30 раз в секунду (энергосбережение): ступень 4, вещь рисуется заново ${ecoDraw.draws.toFixed(0)} раз в секунду из ${ecoDraw.frames.toFixed(0)} кадров, остальные — прошлый рисунок со сдвигом; кадров ${eco1.toFixed(0)} вместо ${eco0}`);
await eco.x.close();
// Рисунок вещи на ступени 4 тот же, что на ступени 3. Человек стоит на месте; ступени переключаются по очереди на одной странице.
// камера здесь — неподвижная картинка (один и тот же кадр 30 раз в секунду): свет на вещи не меняется, сравнение честное
const s4 = await ecoPage(() => {
  window.__still = true;
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480;
  const cx = cv.getContext('2d');
  const paint = () => { const g = cx.createLinearGradient(0, 0, 640, 480); g.addColorStop(0, '#9aa0aa'); g.addColorStop(1, '#3d4148'); cx.fillStyle = g; cx.fillRect(0, 0, 640, 480); requestAnimationFrame(paint); };
  paint();
  const stream = cv.captureStream(30);
  navigator.mediaDevices.getUserMedia = async () => stream;
}, { pose: 0, mask: 0, seg: 0 }, 4);
await s4.pg.waitForTimeout(2200);
const setLevel = (lv) => s4.pg.evaluate((n) => { const e = window.__eng; e.q.level = n; e.q.by[e.q.key] = n; e.q.low = 0; e.q.high = 0; e.applyQuality(); }, lv);
const sample = () => s4.pg.evaluate(() => {
  const c = document.querySelector('canvas.cam-canvas'), w = 60, h = 60;
  const d = c.getContext('2d').getImageData(Math.round(c.width / 2 - w / 2), Math.round(c.height * 0.55), w, h).data;
  let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4; return [r / n, g / n, b / n];
});
const seen = { 3: [], 4: [] };
for (let i = 0; i < 14; i++) { const lv = i % 2 ? 3 : 4; await setLevel(lv); await s4.pg.waitForTimeout(260); seen[lv].push(await sample()); }
const midOf = (rows) => [0, 1, 2].map((i) => rows.map((x) => x[i]).sort((a, b) => a - b)[Math.floor(rows.length / 2)]);
const m3 = midOf(seen[3]), m4 = midOf(seen[4]);
const pdiff = Math.max(...m3.map((v, i) => Math.abs(v - m4[i])));
await setLevel(3); await s4.pg.waitForTimeout(300); const d3 = await redraws(s4.pg, 1500);
await setLevel(4); await s4.pg.waitForTimeout(300); const d4 = await redraws(s4.pg, 1500);
ok(m4[0] > 120 && pdiff < 6 && d3.draws >= d3.frames * 0.9 && d4.draws <= d4.frames * 0.7, `картинка на ступени 4 та же, что на ступени 3 (цвет середины вещи отличается на ${pdiff.toFixed(1)} из 255), хотя вещь рисуется заново ${d4.draws.toFixed(0)} раз в секунду вместо ${d3.draws.toFixed(0)}`);
await s4.x.close();

// камера сама даёт мало кадров (в темноте телефоны снимают реже): это не наша задержка, качество не снижается
const DIM = () => { Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { get() { return Math.floor(performance.now() / 66.7) * 0.0667; }, set() {}, configurable: true }); };
const dimPage = async (level) => {
  const x = await browser.newContext(phone);
  await x.addInitScript(FAKES);
  await x.addInitScript(COSTLY, { pose: 2, mask: 0, seg: 2 });
  await x.addInitScript(DIM);
  await x.addInitScript((lv) => { try { if (!sessionStorage.getItem('lvset')) { sessionStorage.setItem('lvset', '1'); localStorage.setItem('noir_fit_level', String(lv)); } } catch { /* ignore */ } }, level);
  await x.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
  const pg = await x.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`${PAGE}#/m/${tok}/tryon`);
  await pg.waitForSelector('.cam-status', { timeout: 15000 });
  await pg.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  return { x, pg };
};
const dimA = await dimPage(0);
await dimA.pg.waitForTimeout(8500);
const dimNow = { fps: await fpsOf(dimA.pg), level: await levelOf(dimA.pg) };
await dimA.pg.click('.cam-status');
await dimA.pg.waitForSelector('.cam-diag[data-dim="1"]', { timeout: 6000 }).catch(() => {});
const dimText = ((await dimA.pg.textContent('.cam-diag-perf').catch(() => '')) || '').replace(/\s+/g, ' ');
ok(dimNow.fps >= 11 && dimNow.fps <= 17 && dimNow.level === 0 && /камера снимает реже обычного/.test(dimText), `камера даёт 15 кадров в секунду, расчёты успевают → обработано ${dimNow.fps}, ступень не снижена (${dimNow.level}), в диагностике сказано, что реже снимает сама камера`);
await dimA.x.close();
// на этом телефоне раньше была выбрана ступень 2 (поза через кадр), а сейчас камера снимает редко:
// времени между кадрами хватает на всё, поэтому поза снова считается в каждом кадре и нейросеть одежды не простаивает
const dimB = await dimPage(2);
await dimB.pg.waitForTimeout(5200);
const rB = await rates(dimB.pg, 3000);
const dimB1 = { fps: await fpsOf(dimB.pg), level: await levelOf(dimB.pg), saved: await dimB.pg.evaluate(() => Number(localStorage.getItem('noir_fit_level'))) };
ok(dimB1.level === 2 && rB.pose >= dimB1.fps * 0.85 && rB.pose >= 11 && rB.seg >= 3, `ступень 2 и редкие кадры камеры: поза считается в каждом кадре (${rB.pose.toFixed(0)} раз в секунду при ${dimB1.fps} кадрах), нейросеть одежды — ${rB.seg.toFixed(0)} раз`);
ok(dimB1.saved === 2, `запомненная ступень при этом не меняется (${dimB1.saved}): она относится к обычной работе камеры`);
await dimB.x.close();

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
