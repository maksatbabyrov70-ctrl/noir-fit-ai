// Проверка AI-примерочной без сети: клиент Gradio (@gradio/client с CDN), статус Space на Hugging Face
// и файл результата подменяются через перехват запросов. Код сайта работает по-настоящему:
// проверка статуса → подключение → отправка фото → очередь/прогресс → результат → показ и сохранение.
// Сценарии: успех, запасная модель, зеркало CatVTON, лимит GPU, отмена, каталог без перезагрузки.
// Запуск: node scripts/build-demo.mjs && node tests/vton-mock.mjs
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
const OUT = process.env.SHOTS || '/tmp/vton';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const RESULT = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));

// заглушка @gradio/client: ведёт журнал и отвечает по плану window.__grPlan[space]
const GRADIO = `
const L = () => (window.__gr = window.__gr || { connects: [], submits: [], cancels: 0 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function handle_file(b) { return b; }
const describe = (a) => a instanceof Blob ? 'blob:' + a.type + ':' + a.size
  : a && typeof a === 'object' ? 'obj:' + Object.keys(a).join(',') + (a.background instanceof Blob ? ':bg-blob' : '')
  : typeof a + ':' + String(a);
export const Client = {
  async connect(space, opts) {
    L().connects.push({ space, events: opts && opts.events, token: !!(opts && (opts.hf_token || opts.token)) });
    const plan = (window.__grPlan || {})[space] || 'ok';
    await wait(80);
    if (plan === 'down') throw new Error('Could not resolve app config');
    return { submit(api, args) {
      const sizes = {};
      const rec = { space, api, n: args.length, args: args.map(describe) };
      L().submits.push(rec);
      // размеры фото человека — проверим кадр 768×1024
      const blob = args[0] instanceof Blob ? args[0] : args[0] && args[0].background;
      if (blob) createImageBitmap(blob).then((b) => { rec.person = b.width + 'x' + b.height; }).catch(() => {});
      let cancelled = false;
      return {
        cancel() { cancelled = true; L().cancels++; return Promise.resolve(); },
        async *[Symbol.asyncIterator]() {
          if (plan === 'fail') { await wait(150); yield { type: 'status', stage: 'error', message: 'CUDA out of memory' }; return; }
          if (plan === 'quota') { yield { type: 'status', stage: 'pending', position: 0, eta: 1 }; await wait(150); yield { type: 'status', stage: 'error', message: 'You have exceeded your GPU quota (60s requested vs. 30s left). Try again in 5:12:00' }; return; }
          yield { type: 'status', stage: 'pending', position: 2, eta: 6 };
          await wait(300);
          if (plan === 'slow') { for (let i = 0; i < 300 && !cancelled; i++) await wait(100); return; }
          yield { type: 'status', stage: 'generating', progress_data: [{ index: 9, length: 30, unit: 'steps' }] };
          await wait(350);
          yield { type: 'status', stage: 'generating', progress_data: [{ index: 29, length: 30, unit: 'steps' }] };
          await wait(150);
          yield { type: 'data', data: [{ url: 'https://mock-hf.example/file=result.jpg', path: '/tmp/gradio/result.jpg' }] };
        },
      };
    } };
  },
};`;

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [23, 0.60, 0.64], [24, 0.40, 0.64], [25, 0.6, 0.8], [26, 0.4, 0.8], [27, 0.6, 0.95], [28, 0.4, 0.95]]);
  const LIVE = vis([[0, 0.5, 0.2], [11, 0.58, 0.40], [12, 0.42, 0.40], [13, 0.61, 0.62], [14, 0.39, 0.62], [15, 0.615, 0.80], [16, 0.385, 0.80], [23, 0.555, 0.78], [24, 0.445, 0.78]]);
  window.__NOIR_TEST_LANDMARKER = { detectForVideo(frame) { return { landmarks: [(frame.height || frame.videoHeight) > (frame.width || frame.videoWidth) ? POSE : LIVE], segmentationMasks: [] }; } };
  const classify = (canvas) => {
    const w = canvas.width || canvas.videoWidth, h = canvas.height || canvas.videoHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, arr = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; if (Math.abs(r - 125) < 30 && Math.abs(g - 125) < 30 && Math.abs(b - 128) < 30) arr[i] = 4; else if (r > 180 && g > 110 && g < 200 && b > 70 && b < 160) arr[i] = 2; }
    return { categoryMask: { width: w, height: h, getAsUint8Array: () => arr, close() {} } };
  };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = classify(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = classify(c); if (cb) cb(r); return r; } };
  window.__makePhoto = () => {
    const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = 'rgb(28,28,31)'; x.fillRect(0, 0, 768, 1024);
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 66, 0, 7); x.fill(); x.fillRect(356, 250, 56, 90);
    x.fillStyle = 'rgb(125,125,128)'; x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    x.strokeStyle = 'rgb(125,125,128)'; x.lineCap = 'round'; x.lineWidth = 70;
    x.beginPath(); x.moveTo(250, 350); x.lineTo(200, 520); x.lineTo(190, 680); x.stroke();
    x.beginPath(); x.moveTo(518, 350); x.lineTo(568, 520); x.lineTo(578, 680); x.stroke();
    return c.toDataURL('image/png');
  };
  window.__pageId = Math.random(); // если страница перезагрузится — значение сменится
};

const status = { 'zhengchong/CatVTON': 'RUNTIME_ERROR' };
const hfHits = [];
async function setup(ctx) {
  await ctx.addInitScript(FAKES);
  await Promise.all(['https://cdn.jsdelivr.net/npm/@gradio/client@1/+esm', 'https://esm.sh/@gradio/client@1'].map((u) => ctx.route(u, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: GRADIO }))));
  await ctx.route(/https:\/\/huggingface\.co\/api\/spaces\/.*\/runtime/, (r) => {
    const space = r.request().url().replace('https://huggingface.co/api/spaces/', '').replace('/runtime', '');
    hfHits.push(space);
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stage: status[space] || 'RUNNING', hardware: { current: 'zero-a10g' } }) });
  });
  await ctx.route('https://mock-hf.example/**', (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: RESULT }));
}

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await setup(ctx);
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
const gr = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__gr || { connects: [], submits: [], cancels: 0 })));
const plan = (o) => p.evaluate((x) => { window.__grPlan = x; window.__gr = { connects: [], submits: [], cancels: 0 }; }, o);
const toastText = async () => { await p.waitForSelector('.toast', { timeout: 8000 }); return (await p.locator('.toast').allTextContents()).join(' | '); };

console.log('\n▸ Режим «AI Live» → «По фото»');
await p.goto(PAGE + '#/product/zara-soft-knit-sweater');
await p.waitForSelector('.pinfo h1');
await p.click('.pinfo .btn-ai');
await p.waitForSelector('.cam-top .mode-switch', { timeout: 15000 });
ok((await p.textContent('.cam-top .mode-switch')).includes('AI Live') && (await p.textContent('.cam-top .mode-switch')).includes('По фото'), 'в камере переключатель режимов «AI Live / По фото»');
await p.waitForTimeout(1200);
await p.click('.cam-toggles button:nth-child(2)'); // точки тела
await p.click('.cam-toggles button:nth-child(3)'); // контур
await p.waitForTimeout(700);
await p.screenshot({ path: `${OUT}/01-live.png` });
const lit = await p.evaluate(() => { const c = document.querySelector('.cam-canvas'); const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 200 && d[i] < 140 && d[i + 1] < 160) n++; return n; });
ok(lit > 40, `точки тела и контур нарисованы кобальтом (${lit} px)`);
await p.click('.cam-top .mode-switch button:last-child');
await p.waitForSelector('.photo-try', { timeout: 8000 });
ok(await p.locator('.pp-step').count() === 3, 'режим «По фото»: три шага — фото, вещь, AI-генерация');
await p.waitForSelector('.ai-chip.ok', { timeout: 8000 });
const chips = (await p.locator('.ai-chip').allTextContents()).join(' | ');
ok(/IDM-VTON: работает/.test(chips) && /Leffa: работает/.test(chips) && /CatVTON: работает/.test(chips), `статус нейросетей с Hugging Face: ${chips}`);
ok(hfHits.includes('zhengchong/CatVTON') && hfHits.includes('multimodalart/CatVTON-zerogpu'), 'официальный CatVTON сломан → проверено зеркало CatVTON');

// своё фото → предпросмотр с честной подписью
await p.evaluate(async () => {
  const b = await (await fetch(window.__makePhoto())).blob();
  const dt = new DataTransfer(); dt.items.add(new File([b], 'me.png', { type: 'image/png' }));
  const inp = document.querySelectorAll('.photo-upload input[type=file]')[1]; inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
});
await p.waitForSelector('.photo-fitted', { timeout: 15000 });
ok((await p.textContent('.photo-badge')).includes('Предпросмотр') && (await p.textContent('.photo-ai-ok')).includes('не сгенерирована'), 'предпросмотр подписан как наложение, а не генерация');
await p.screenshot({ path: `${OUT}/02-photo-preview.png`, fullPage: true });

// генерация: IDM-VTON с очередью и прогрессом
await plan({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.ai-progress .ai-bar', { timeout: 8000 });
await p.waitForTimeout(500);
const prog = await p.textContent('.ai-progress');
await p.screenshot({ path: `${OUT}/03-progress.png` });
ok(/IDM-VTON/.test(prog) && /Hugging Face/.test(prog) && (await p.locator('.ai-cancel').count()) === 1, `экран ожидания: модель, куда ушло фото, кнопка «Отменить» («${prog.replace(/\s+/g, ' ').slice(0, 90)}…»)`);
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
let g = await gr();
const sub = g.submits[0] || {};
ok(g.connects[0] && g.connects[0].space === 'yisol/IDM-VTON' && (g.connects[0].events || []).includes('status'), 'подключение к yisol/IDM-VTON со статусами очереди (events: status)');
ok(sub.api === '/tryon' && sub.n === 7 && /obj:background,layers,composite:bg-blob/.test(sub.args[0]) && /^blob:image\/jpeg/.test(sub.args[1]) && sub.args[3] === 'boolean:true' && sub.args[5] === 'number:30', `фото и вещь отправлены в /tryon: ${(sub.args || []).join(' ; ').slice(0, 160)}`);
ok(sub.person === '768x1024', `кадр человека 3:4 без искажений: ${sub.person}`);
const res = await p.textContent('.cam-result');
ok(/AI-генерация · IDM-VTON/.test(res) && /Сгенерировано нейросетью/.test(res), 'результат подписан: AI-генерация · IDM-VTON');
const img = await p.evaluate(() => { const i = document.querySelector('.cam-result .compare > img'); return { src: i.src.slice(0, 22), w: i.naturalWidth, h: i.naturalHeight }; });
ok(img.src.startsWith('data:image/jpeg') && img.w === 768 && img.h === 1024, `результат скопирован к себе и открывается (${img.w}×${img.h})`);
ok((await p.locator('.cam-result a[download]').count()) === 1, 'кнопка «Скачать» у результата');
await p.screenshot({ path: `${OUT}/04-result.png` });
await p.click('.cam-result .cam-btn');

// запасная модель: IDM-VTON падает → Leffa
await plan({ 'yisol/IDM-VTON': 'fail' });
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
g = await gr();
ok(g.submits.map((s) => s.space).join(',') === 'yisol/IDM-VTON,franciszzj/Leffa' && /Leffa/.test(await p.textContent('.cam-result .tag')), 'IDM-VTON ошибся → автоматически Leffa');
ok(g.submits[1] && g.submits[1].api === '/leffa_predict_vt' && g.submits[1].args[6] === 'string:viton_hd' && g.submits[1].args[7] === 'string:upper_body', 'Leffa получает верные параметры для верха');
await p.click('.cam-result .cam-btn');

// лимит GPU: остаток 30 с не хватит Leffa/CatVTON (по 120 с) — честное сообщение
await plan({ 'yisol/IDM-VTON': 'quota' });
await p.click('.pp-step .btn-ai');
const qt = await toastText();
g = await gr();
ok(/лимит/i.test(qt) && /5:12:00/.test(qt) && g.submits.length === 1, `лимит ZeroGPU: «${qt.slice(0, 120)}…», другие модели не дёргаем`);
await p.waitForTimeout(400);

// отмена
await plan({ 'yisol/IDM-VTON': 'slow' });
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.ai-cancel', { timeout: 8000 });
await p.waitForTimeout(600);
await p.click('.ai-cancel');
await p.waitForSelector('.ai-progress', { state: 'detached', timeout: 5000 });
const ct = await toastText();
g = await gr();
ok(/отменена/i.test(ct) && g.cancels >= 1 && !(await p.locator('.cam-result').count()), 'генерацию можно отменить — страница не зависает');

// каталог без перезагрузки: джинсы → Leffa (низ) → CatVTON (зеркало)
const id0 = await p.evaluate(() => window.__pageId);
await p.click('.toc-cats button:has-text("Джинсы")');
await p.waitForTimeout(600);
await p.locator('.toc-card').first().click();
await p.waitForTimeout(800);
const name = await p.textContent('.top-title');
ok(/джинс/i.test(name) && (await p.evaluate(() => window.__pageId)) === id0, `вещь сменилась из каталога без перезагрузки: ${name}`);
ok(/(сом|KGS)/.test(await p.textContent('.top-info')) && (await p.locator('.top-info .size-btn').count()) > 2 && (await p.locator('.top-info .top-link').count()) === 1, 'у вещи видны цена, размеры, цвета и ссылка «Открыть страницу товара»');
await plan({ 'franciszzj/Leffa': 'fail' });
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
g = await gr();
ok(g.submits.map((s) => s.space).join(',') === 'franciszzj/Leffa,multimodalart/CatVTON-zerogpu' && g.submits[1].args[2] === 'string:lower', `джинсы: Leffa ошибся → CatVTON на рабочем зеркале (${g.submits.map((s) => s.space).join(' → ')})`);
await p.click('.cam-result .cam-btn');
await p.screenshot({ path: `${OUT}/05-catalog.png`, fullPage: true });

/* ---------- Камера: AI-фото из живого режима ---------- */
console.log('\n▸ Камера: каталог и AI-фото');
await p.click('.photo-top .mode-switch button:first-child');
await p.waitForSelector('.cam-sheet .toc', { timeout: 10000 });
await p.waitForTimeout(800);
await p.click('.cam-sheet .toc-cats button:has-text("Худи")');
await p.waitForTimeout(600);
await p.locator('.cam-sheet .toc-card').nth(1).click();
await p.waitForTimeout(700);
const line = await p.textContent('.cam-line');
ok((await p.evaluate(() => window.__pageId)) === id0 && /(сом|KGS)/.test(line), `в камере вещь меняется из каталога, видны бренд, название и цена: ${line.replace(/\s+/g, ' ').slice(0, 70)}`);
await p.screenshot({ path: `${OUT}/06-camera-catalog.png` });
await plan({});
await p.click('.cam-action.ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok((await p.locator('.cam-result .look-animate').count()) === 1, 'AI-фото из камеры: результат и кнопка «Оживить в камере»');
await p.click('.cam-result .cam-btn');

/* ---------- Страница сессии: «Примерить также» без перезагрузки ---------- */
console.log('\n▸ Страница вещи на телефоне');
await p.click('.cam-top a.cam-btn');
await p.waitForSelector('.m-body h1', { timeout: 10000 });
const before = await p.textContent('.m-body h1');
await p.locator('.m-mini').first().click();
await p.waitForTimeout(900);
const after = await p.textContent('.m-body h1');
ok(after !== before && (await p.evaluate(() => window.__pageId)) === id0, `«Примерить также» меняет вещь без перезагрузки (${before.slice(0, 28)} → ${after.slice(0, 28)})`);
ok((await p.locator('a:has-text("Примерить по фото")').count()) === 1, 'на странице вещи есть «Примерить по фото (AI)»');

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ')}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
