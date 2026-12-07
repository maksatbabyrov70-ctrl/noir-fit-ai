// «Примерка по фото» на телефоне: страницу можно прокрутить пальцем, а кнопка генерации всегда на экране.
// Демо-сборка, без сети, экран как у телефона. Причина проверки — настоящий случай: высокое фото (скриншот 9:19)
// занимало весь экран, на нём стоял запрет прокрутки (touch-action: none), и до «Сгенерировать примерку»
// было не добраться. Жест прокрутки здесь настоящий — сенсорный, через сам браузер, а не программный scrollTo.
// Запуск: node scripts/build-demo.mjs && node tests/photo-phone.mjs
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
const OUT = '/tmp/photo-phone';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const PHOTO = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));
const TALL = path.resolve('tests/fixtures/tall-photo.jpg'); // 600×1300 — пропорции скриншота телефона
const NORMAL = path.resolve('tests/fixtures/vton-result.jpg'); // 3:4

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.3], [11, 0.60, 0.42], [12, 0.40, 0.42], [13, 0.63, 0.55], [14, 0.37, 0.55], [15, 0.64, 0.66], [16, 0.36, 0.66], [23, 0.56, 0.66], [24, 0.44, 0.66]]);
  window.__NOIR_TEST_LANDMARKER = { detectForVideo: () => ({ landmarks: [POSE], segmentationMasks: [] }) };
  const empty = (c) => { const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = empty(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = empty(c); if (cb) cb(r); return r; } };
  try { sessionStorage.setItem('noir_demo_banner', '0'); } catch { /* ignore */ }
};

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
await ctx.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
const cdp = await ctx.newCDPSession(p);
/** Настоящий сенсорный жест: палец ставится в точку (x, y), ведёт вверх на dy пикселей и отпускает */
const swipeUp = async (x, y, dy, steps = 12) => {
  x = Math.round(x); y = Math.round(y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(y - (dy * i) / steps), id: 1 }] }); await p.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(700);
};
const toTop = async () => { await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(200); };
const box = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left, y: r.top, w: r.width, h: r.height, bottom: r.bottom, vh: window.innerHeight, vw: window.innerWidth, onTop: !!top && (top === el || el.contains(top)) }; }, sel);

await p.goto(`${PAGE}#/catalog`);
await p.waitForFunction(() => Object.keys(localStorage).some((x) => x.startsWith('noir_demo_db')), null, { timeout: 15000 });
const pid = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('noir_demo_db')); const d = JSON.parse(localStorage.getItem(k)); return (d.products.find((x) => /hoodie/i.test(x.slug)) || d.products[0]).id; });
await p.goto('about:blank');
await p.goto(`${PAGE}#/m/${'a'.repeat(32)}_${pid}_1/tryon`);
await p.waitForSelector('.mode-switch', { timeout: 15000 });
await p.click('.mode-switch button:nth-child(2)');
await p.waitForSelector('.photo-try', { timeout: 8000 });

console.log('\n▸ До загрузки фото');
let cta = await box('.photo-cta');
ok(cta && cta.onTop && cta.bottom <= cta.vh + 1 && (await p.getAttribute('.photo-cta', 'data-cta')) === 'photo' && /Загрузить фото/.test(await p.textContent('.photo-cta')), 'внизу экрана закреплено первое действие — «Загрузить фото»');

console.log('\n▸ Высокое фото (пропорции скриншота телефона)');
await p.setInputFiles('.photo-cta input[type=file]', TALL);
await p.waitForSelector('.photo-cta[data-cta="ai"] .btn-ai', { timeout: 15000 });
await p.waitForFunction(() => !document.querySelector('.photo-scan'), null, { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(400);
await toTop();
let st = await box('.photo-stage');
cta = await box('.photo-cta .btn-ai');
await p.screenshot({ path: `${OUT}/01-tall.png` });
ok(st && st.h <= st.vh * 0.6 && st.h >= st.vh * 0.4 && Math.abs(st.h / st.w - 1300 / 600) < 0.05, `фото целиком помещается в верхнюю часть экрана: ${Math.round(st.w)}×${Math.round(st.h)} при экране ${st.vw}×${st.vh} (раньше занимало экран целиком и больше)`);
ok(cta && cta.onTop && cta.y > st.bottom - 8 && cta.bottom <= cta.vh + 1 && /Сгенерировать примерку/.test(await p.textContent('.photo-cta .btn-ai')) && !(await p.isDisabled('.photo-cta .btn-ai')),
  'кнопка «Сгенерировать примерку» видна сразу, без прокрутки, и не перекрывает фото');
ok((await p.evaluate(() => getComputedStyle(document.querySelector('.photo-stage')).touchAction)) === 'pan-y', 'на фото разрешена вертикальная прокрутка (touch-action: pan-y)');
const under = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('.photo-stage'); }, [st.x + st.w / 2, st.y + st.h * 0.3]);
await swipeUp(st.x + st.w / 2, st.y + st.h * 0.3, 300);
const moved = await p.evaluate(() => window.scrollY);
ok(under && moved > 150, `палец стоит на фото, жест вверх → страница прокрутилась на ${Math.round(moved)} px (раньше не двигалась совсем)`);
// контроль самой проверки: с прежним запретом тот же жест страницу не двигает
await toTop();
await p.addStyleTag({ content: '.photo-stage{touch-action:none !important}' }).then((h) => h.evaluate((n) => n.setAttribute('data-old', '1')));
await p.waitForTimeout(150);
st = await box('.photo-stage');
await swipeUp(st.x + st.w / 2, st.y + st.h * 0.3, 300);
const stuck = await p.evaluate(() => window.scrollY);
await p.evaluate(() => { document.querySelector('style[data-old]').remove(); });
await toTop();
ok(stuck < 5, `контроль: с прежним запретом прокрутки тот же жест страницу не двигает (${Math.round(stuck)} px) — проверка ловит именно эту ошибку`);
// до шагов и кнопки внутри страницы тоже можно дойти пальцем
for (let i = 0; i < 8; i++) { const seen = await box('.pp-step .btn-ai'); if (seen && seen.y < seen.vh - 140 && seen.y > 0) break; await swipeUp(195, 420, 380); }
const inner = await box('.pp-step .btn-ai');
ok(inner && inner.y > 0 && inner.y < inner.vh - 100, 'пальцем можно дойти до шагов ниже: вещь, размер и кнопка генерации в самой странице');

console.log('\n▸ Обычное фото 3:4');
await toTop();
await p.setInputFiles('.photo-cta input[type=file], .photo-upload input[type=file]:not([capture])', NORMAL).catch(async () => { await p.setInputFiles('.photo-upload label:nth-child(2) input[type=file]', NORMAL); });
await p.waitForFunction(() => { const s = document.querySelector('.photo-stage'); const r = s.getBoundingClientRect(); return Math.abs(r.height / r.width - 4 / 3) < 0.06; }, null, { timeout: 15000 }).catch(() => {});
await p.waitForFunction(() => !document.querySelector('.photo-scan'), null, { timeout: 20000 }).catch(() => {});
await toTop();
st = await box('.photo-stage');
cta = await box('.photo-cta .btn-ai');
await p.screenshot({ path: `${OUT}/02-normal.png` });
ok(st && st.w >= 300 && st.h <= st.vh * 0.6 && cta && cta.onTop && cta.y > st.bottom - 8, `обычное фото не стало мелким (${Math.round(st.w)}×${Math.round(st.h)}), кнопка генерации под ним на том же экране`);

console.log('\n▸ Нажатие на закреплённую кнопку');
await p.tap('.photo-cta .btn-ai');
const started = await p.waitForSelector('.ai-progress', { timeout: 5000 }).then(() => true).catch(() => false);
const hidden = !(await p.$('.photo-cta'));
ok(started && hidden, 'генерация началась: показан ход работы, закреплённая кнопка убрана, чтобы не нажать дважды');
await p.screenshot({ path: `${OUT}/03-progress.png` });

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ').slice(0, 300)}` : 'ошибок JS нет');
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
await browser.close();
process.exit(failed ? 1 : 0);
