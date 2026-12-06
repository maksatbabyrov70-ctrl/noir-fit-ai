// Живая примерка не должна «молчать». Демо-сборка, без сети, экран как у телефона, камера — подставная.
// Нейросеть позы заменена управляемой подделкой (window.__NOIR_TEST_MP): её можно «сломать» так, как это бывает
// на настоящих телефонах, — и проверить, что сайт сам находит рабочий вариант, а человеку всё видно и понятно:
//  1) видеокарта возвращает пустой ответ без ошибок → сайт переходит на процессор и запоминает это;
//  2) человека просто не было в кадре → исправная видеокарта остаётся основной, лишняя нейросеть закрывается;
//  3) нейросеть падает с ошибкой → переход сразу, ошибка видна в диагностике;
//  4) телефону не хватило памяти на уменьшенную копию кадра → нейросеть получает само видео;
//  5) в кадре никого нет → подсказка видна на экране (раньше её обрезала нижняя панель), диагностика открывается сама;
//  6) пока нейросеть грузится, камера уже показывает картинку и кнопки работают;
//  7) режим переключили, пока камера запускалась → вторая камера и второй расчёт не остаются работать;
//  8) страницу сворачивали, телефон забрал камеру → при возврате камера запускается заново;
//  9) ошибка внутри расчёта кадра не «немая»: примерка идёт дальше, ошибка видна в диагностике.
// Настоящий MediaPipe этот тест не вызывает. Запуск: node scripts/build-demo.mjs && node tests/pose-heal.mjs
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
const OUT = '/tmp/pose-heal';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const PHOTO = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));

// plan: как ведёт себя нейросеть на видеокарте и на процессоре; person — есть ли человек в кадре
const FAKES = (plan) => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.2], [11, 0.58, 0.40], [12, 0.42, 0.40], [13, 0.61, 0.62], [14, 0.39, 0.62], [15, 0.615, 0.80], [16, 0.385, 0.80], [23, 0.555, 0.78], [24, 0.445, 0.78]]);
  window.__plan = { GPU: 'ok', CPU: 'ok', person: true, loadMs: 0, ...plan };
  window.__mp = { made: [], closed: [], calls: { GPU: 0, CPU: 0 }, last: null, stamps: { GPU: [], CPU: [] } };
  window.__NOIR_TEST_PATIENCE = 1200;
  window.__NOIR_TEST_MP = async (mode, delegate) => {
    if (window.__plan[delegate] === 'nocreate') return null;
    if (window.__plan.loadMs) await new Promise((r) => setTimeout(r, window.__plan.loadMs));
    window.__mp.made.push(`${mode}:${delegate}`);
    return {
      detectForVideo(frame, ts) {
        const m = window.__mp;
        m.calls[delegate] += 1; m.stamps[delegate].push(ts);
        m.last = { delegate, tag: frame.tagName, w: frame.width || frame.videoWidth, h: frame.height || frame.videoHeight };
        const how = window.__plan[delegate];
        if (how === 'throw') throw new Error('GL_INVALID_OPERATION: texImage2D failed');
        if (how === 'silent' || !window.__plan.person) return { landmarks: [], segmentationMasks: [] };
        if (how === 'short') return { landmarks: [POSE.slice(0, 5)], segmentationMasks: [] }; // «битый» ответ: точек меньше, чем нужно
        return { landmarks: [POSE], segmentationMasks: [] };
      },
      close() { window.__mp.closed.push(`${mode}:${delegate}`); },
    };
  };
  const empty = (c) => { const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = empty(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = empty(c); if (cb) cb(r); return r; } };
  // «не хватило памяти на холст»: уменьшенная копия кадра для нейросети не создаётся
  if (window.__plan.noCopy) {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) { if (type === '2d' && !this.isConnected && Math.max(this.width, this.height) === 480) return null; return orig.call(this, type, ...rest); };
  }
  // все включённые камеры на счету; camMs — «камера включается медленно»
  window.__streams = [];
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) { // на пустой странице камеры нет
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { if (window.__plan.camMs) await new Promise((r) => setTimeout(r, window.__plan.camMs)); const st = await gum(c); window.__streams.push(st); return st; };
  }
  window.__liveCams = () => window.__streams.filter((st) => st.getVideoTracks().some((t) => t.readyState === 'live')).length;
  try { sessionStorage.setItem('noir_demo_banner', '0'); } catch { /* ignore */ }
};

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ru-RU', permissions: ['camera'] };
const errors = [];
let tok = null;
/** Новый «телефон»: чистое хранилище и заново загруженный сайт */
const device = async (plan) => {
  const ctx = await browser.newContext(phone);
  await ctx.addInitScript(FAKES, plan);
  await ctx.route(/^https?:\/\//, (r) => (new URL(r.request().url()).hostname === 'images.pexels.com' ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }) : r.abort()));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  if (!tok) {
    await p.goto(`${PAGE}#/catalog`);
    await p.waitForFunction(() => Object.keys(localStorage).some((x) => x.startsWith('noir_demo_db')), null, { timeout: 15000 });
    const pid = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('noir_demo_db')); const d = JSON.parse(localStorage.getItem(k)); const pr = d.products.find((x) => /hoodie/i.test(x.slug)) || d.products[0]; return pr.id; });
    tok = `${'a'.repeat(32)}_${pid}_1`;
    await p.goto('about:blank');
  }
  const openCam = async () => { await p.goto('about:blank'); await p.goto(`${PAGE}#/m/${tok}/tryon`); await p.waitForSelector('.cam-canvas', { timeout: 15000 }); };
  const status = async () => ((await p.textContent('.cam-status').catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  const tracked = (ms = 12000) => p.waitForFunction(() => /Фигура распознана/.test((document.querySelector('.cam-status') || {}).textContent || ''), null, { timeout: ms }).then(() => true).catch(() => false);
  const mp = () => p.evaluate(() => JSON.parse(JSON.stringify({ ...window.__mp, stamps: undefined })));
  const stored = () => p.evaluate(() => localStorage.getItem('noir_pose_delegate'));
  const diag = async () => { if (!(await p.$('.cam-diag'))) await p.click('.cam-status'); await p.waitForSelector('.cam-diag', { timeout: 3000 }); await p.waitForTimeout(1100); return { text: (await p.textContent('.cam-diag')).replace(/\s+/g, ' ').trim(), data: await p.getAttribute('.cam-diag', 'data-diag') }; };
  return { ctx, p, openCam, status, tracked, mp, stored, diag };
};

console.log('\n▸ Видеокарта «молчит»: нейросеть загружена, ошибок нет, человека не находит');
let d = await device({ GPU: 'silent' });
let t0 = Date.now();
await d.openCam();
let seen = await d.tracked();
let took = ((Date.now() - t0) / 1000).toFixed(1);
let m = await d.mp();
ok(seen && m.made[0] === 'VIDEO:GPU' && m.made.includes('VIDEO:CPU') && m.calls.CPU > 0, `сайт сам перешёл на расчёт процессором и нашёл человека — через ${took} с (раньше «Ищем человека…» висело бесконечно)`);
await d.p.waitForFunction(() => localStorage.getItem('noir_pose_delegate') === 'CPU', null, { timeout: 5000 }).catch(() => {});
m = await d.mp();
ok((await d.stored()) === 'CPU' && m.closed.includes('VIDEO:GPU'), 'запасной вариант сверен с основным на тех же кадрах: видеокарта трижды промолчала → устройство запомнено, лишняя нейросеть закрыта');
let dg = await d.diag();
ok(/MediaPipe test · CPU/.test(dg.text) && /поз [1-9]/.test(dg.text) && /ошибок 0/.test(dg.text), `нажатие на строку состояния открывает диагностику: «${dg.text.slice(0, 96)}»`);
await d.p.screenshot({ path: `${OUT}/01-cpu.png` });
t0 = Date.now();
await d.openCam();
seen = await d.tracked(6000);
took = ((Date.now() - t0) / 1000).toFixed(1);
m = await d.mp();
ok(seen && m.made.length === 1 && m.made[0] === 'VIDEO:CPU' && Number(took) < 4, `следующий запуск на этом телефоне начинается сразу с рабочего варианта: человек найден за ${took} с, видеокарту сайт не трогал`);
await d.ctx.close();

console.log('\n▸ Человека не было в кадре: исправная видеокарта остаётся основной');
d = await device({ person: false });
await d.openCam();
await d.p.waitForFunction(() => window.__mp.made.includes('VIDEO:CPU'), null, { timeout: 8000 }).catch(() => {});
m = await d.mp();
const triedCpu = m.made.includes('VIDEO:CPU');
await d.p.evaluate(() => { window.__plan.person = true; });
seen = await d.tracked();
await d.p.waitForFunction(() => window.__mp.closed.length > 0, null, { timeout: 5000 }).catch(() => {});
m = await d.mp();
dg = await d.diag();
ok(triedCpu && seen && /· GPU ·/.test(dg.text) && m.closed.includes('VIDEO:CPU') && !m.closed.includes('VIDEO:GPU') && (await d.stored()) === null,
  'пока человека не было, сайт попробовал процессор; человек вошёл в кадр — видеокарта тоже его видит → она осталась основной, запасная нейросеть закрыта, ничего не запомнено');
const before = (await d.mp()).made.length;
await d.p.evaluate(() => { window.__plan.person = false; });
await d.p.waitForTimeout(3200);
ok((await d.mp()).made.length === before, 'рабочий вариант известен → человек вышел из кадра, и сайт не дёргает нейросети зря');
await d.ctx.close();

console.log('\n▸ Нейросеть падает с ошибкой на каждом кадре');
d = await device({ GPU: 'throw' });
t0 = Date.now();
await d.openCam();
seen = await d.tracked();
took = ((Date.now() - t0) / 1000).toFixed(1);
dg = await d.diag();
ok(seen && Number(took) < 4 && /· CPU ·/.test(dg.text), `ошибки идут подряд → переход на запасной вариант сразу, не дожидаясь паузы: человек найден за ${took} с`);
ok(/ошибок [1-9]\d*/.test(dg.text) && /texImage2D failed/.test(dg.text), `ошибка не теряется: её текст виден в диагностике («…${dg.text.slice(-60)}»)`);
await d.ctx.close();

console.log('\n▸ Телефону не хватило памяти на уменьшенную копию кадра');
d = await device({ noCopy: true });
await d.openCam();
seen = await d.tracked();
m = await d.mp();
dg = await d.diag();
ok(seen && m.last && m.last.tag === 'VIDEO' && m.made.length === 1 && /кадр без уменьшения/.test(dg.text), `нейросеть получает само видео (${m.last && m.last.w}×${m.last && m.last.h}) — примерка работает, второй нейросети не понадобилось`);
await d.ctx.close();

console.log('\n▸ В кадре никого нет');
d = await device({ person: false });
await d.openCam();
await d.p.waitForSelector('.cam-hint', { timeout: 8000 });
const hint = await d.p.evaluate(() => {
  const el = document.querySelector('.cam-hint'), r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { text: el.textContent.trim(), onTop: !!top && (top === el || el.contains(top)), inView: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth, h: r.height };
});
ok(/В кадре должны быть лицо, плечи и талия/.test(hint.text) && hint.onTop && hint.inView && hint.h > 20, `подсказка видна на экране телефона, а не обрезана нижней панелью: «${hint.text.slice(0, 70)}…»`);
await d.p.screenshot({ path: `${OUT}/02-hint.png` });
await d.p.waitForSelector('.cam-diag', { timeout: 12000 }).catch(() => {});
await d.p.waitForFunction(() => /Человека всё ещё не видно/.test((document.querySelector('.cam-hint') || {}).textContent || ''), null, { timeout: 4000 }).catch(() => {});
const long = (await d.p.textContent('.cam-hint').catch(() => '')).trim();
dg = (await d.p.$('.cam-diag')) ? await d.diag() : { text: '' };
m = await d.mp();
ok(/Человека всё ещё не видно/.test(long) && /обновите страницу/.test(long) && /поз 0/.test(dg.text) && m.made.includes('VIDEO:GPU') && m.made.includes('VIDEO:CPU'),
  'все варианты перебраны, человека нет → подсказка говорит, что делать, а диагностика открылась сама («расчётов N · поз 0»)');
await d.p.screenshot({ path: `${OUT}/03-stuck.png` });
await d.p.evaluate(() => { window.__plan.person = true; });
seen = await d.tracked();
await d.p.waitForTimeout(1300);
ok(seen && !(await d.p.$('.cam-diag')) && !/Человека всё ещё не видно/.test((await d.p.textContent('.cam-hint').catch(() => '')) || ''), 'человек вошёл в кадр → фигура распознана, диагностика и подсказка убраны');
const st = await d.p.evaluate(() => { const s = window.__mp.stamps; return ['GPU', 'CPU'].every((k) => s[k].every((v, i) => i === 0 || v > s[k][i - 1])); });
ok(st, 'метки времени кадров у каждой нейросети только растут (иначе MediaPipe отказывается считать)');
await d.ctx.close();

console.log('\n▸ Пока нейросеть грузится');
d = await device({ loadMs: 2500 });
await d.openCam();
await d.p.waitForSelector('.cam-pills', { timeout: 6000 }).catch(() => {});
const early = { text: await d.status(), pills: !!(await d.p.$('.cam-pills')), aiOff: await d.p.evaluate(() => { const b = document.querySelector('.cam-action.ai'); return !b || b.disabled; }), made: (await d.mp()).made.length };
ok(early.made === 0 && /Загружаем нейросеть позы/.test(early.text) && early.pills && !early.aiOff, `камера уже показывает картинку, кнопки активны, в строке состояния — «${early.text.slice(0, 40)}» (раньше всё это время висело «Запуск камеры…»)`);
seen = await d.tracked();
ok(seen, 'нейросеть догрузилась → фигура распознана');
await d.ctx.close();

console.log('\n▸ Режим переключили, пока камера ещё запускалась');
d = await device({ camMs: 900 });
await d.openCam();
await d.p.waitForSelector('.mode-switch', { timeout: 6000 });
await d.p.click('.mode-switch button:nth-child(2)'); // «По фото» — камера первого запуска ещё не включилась
await d.p.waitForTimeout(150);
await d.p.click('.mode-switch button:nth-child(1)'); // обратно в «AI Live»
seen = await d.tracked();
await d.p.waitForTimeout(1600);
const cams = await d.p.evaluate(() => ({ asked: window.__streams.length, live: window.__liveCams() }));
const r1 = await d.p.evaluate(() => window.__mp.calls.GPU + window.__mp.calls.CPU);
await d.p.waitForTimeout(1000);
const perSec = (await d.p.evaluate(() => window.__mp.calls.GPU + window.__mp.calls.CPU)) - r1;
ok(seen && cams.asked >= 2 && cams.live === 1 && perSec <= 34, `камеру просили ${cams.asked} раза, работать осталась одна, поза считается ${perSec} раз в секунду (а не вдвое чаще от «призрака» прежнего запуска)`);

console.log('\n▸ Страницу сворачивали, и телефон забрал камеру');
await d.p.evaluate(() => { window.__streams.forEach((st) => st.getTracks().forEach((t) => t.stop())); document.dispatchEvent(new Event('visibilitychange')); });
await d.p.waitForFunction(() => window.__liveCams() === 1, null, { timeout: 6000 }).catch(() => {});
await d.p.waitForTimeout(1500);
const back = await d.p.evaluate(() => ({ live: window.__liveCams(), asked: window.__streams.length }));
ok(back.live === 1 && back.asked === cams.asked + 1 && /Фигура распознана/.test(await d.status()), 'при возврате на страницу камера запущена заново, фигура снова распознана (раньше оставалась застывшая картинка)');
await d.ctx.close();

console.log('\n▸ Ошибка внутри расчёта кадра');
d = await device({ GPU: 'short', CPU: 'short' });
await d.openCam();
await d.p.waitForSelector('.cam-pills', { timeout: 8000 });
await d.p.waitForTimeout(2500);
dg = await d.diag();
const alive = await d.p.evaluate(async () => { const c = document.querySelector('.cam-canvas'); const a = c.toDataURL('image/jpeg', 0.2); await new Promise((r) => setTimeout(r, 600)); return a !== c.toDataURL('image/jpeg', 0.2); });
ok(/сбоев кадра [1-9]\d*: /.test(dg.text) && alive && !errors.length, `сбой не «немой» и не останавливает камеру: картинка идёт, в диагностике — «${(/сбоев кадра.*/.exec(dg.text) || [''])[0].slice(0, 70)}»`);
await d.ctx.close();

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ').slice(0, 300)}` : 'ошибок JS нет');
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
await browser.close();
process.exit(failed ? 1 : 0);
