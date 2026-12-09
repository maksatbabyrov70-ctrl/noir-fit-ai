// AI-примерка через Google Gemini без сети и без денег: ответы generativelanguage.googleapis.com подменяются,
// код сайта работает по-настоящему. Проверяется: окно ключа (формат, бесплатная проверка ключа, модели и цены),
// запрос в Google (ключ только в заголовке, фото человека и вещи, текст задания, пропорции), результат,
// ошибки (нет оплаты, неверный ключ, нет картинки, частота), переход на бесплатные модели, обувь, отмена,
// удаление ключа, AI-фото из камеры. Ключ не должен уходить никуда, кроме Google.
// Запуск: node scripts/build-demo.mjs && node tests/gemini-mock.mjs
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
const OUT = process.env.SHOTS || '/tmp/gemini';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const RESULT = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'AIzaSyTEST-key_0123456789abcdefghijklm';
const BAD = 'AIzaSyBAD-key_0123456789abcdefghijklmn';
const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='; // 1×1
const jpegSize = (buf) => { for (let i = 2; i < buf.length - 9; i++) if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) return `${buf.readUInt16BE(i + 7)}x${buf.readUInt16BE(i + 5)}`; return '?'; };

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [23, 0.60, 0.64], [24, 0.40, 0.64], [25, 0.6, 0.8], [26, 0.4, 0.8], [27, 0.6, 0.95], [28, 0.4, 0.95]]);
  const LIVE = vis([[0, 0.5, 0.2], [11, 0.58, 0.40], [12, 0.42, 0.40], [13, 0.61, 0.62], [14, 0.39, 0.62], [15, 0.615, 0.80], [16, 0.385, 0.80], [23, 0.555, 0.78], [24, 0.445, 0.78]]);
  window.__NOIR_TEST_LANDMARKER = { detectForVideo(frame) { return { landmarks: [(frame.height || frame.videoHeight) > (frame.width || frame.videoWidth) ? POSE : LIVE], segmentationMasks: [] }; } };
  const empty = (c) => { const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = empty(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = empty(c); if (cb) cb(r); return r; } };
  window.__makePhoto = () => {
    const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = 'rgb(28,28,31)'; x.fillRect(0, 0, 768, 1024);
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 66, 0, 7); x.fill(); x.fillRect(356, 250, 56, 90);
    x.fillStyle = 'rgb(125,125,128)'; x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    return c.toDataURL('image/png');
  };
};

// «Google Gemini API»: план ответа (или план по модели) и журнал запросов
const gem = { plan: 'ok', log: [] };
const setGem = (plan) => { gem.plan = plan; gem.log = []; };
const gens = () => gem.log.filter((x) => x.action === 'generateContent');
const inters = () => gem.log.filter((x) => x.action === 'interactions');
const calls = () => gem.log.filter((x) => x.action === 'interactions' || x.action === 'generateContent').map((x) => `${x.action}:${x.model}`).join(' → ');
async function google(route) {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { 'access-control-allow-origin': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' } });
  const key = req.headers()['x-goog-api-key'];
  const m = /\/v1beta\/models\/([^:/]+)(?::(\w+))?$/.exec(u.pathname) || [];
  const inter = u.pathname === '/v1beta/interactions';
  const list = u.pathname === '/v1beta/models';
  const entry = { method: req.method(), model: m[1], action: inter ? 'interactions' : list ? 'list' : m[2] || null, key, query: u.search };
  gem.log.push(entry);
  const json = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: cors, body: JSON.stringify(o) }).catch(() => {});
  if (key === BAD) return json({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com' }] } }, 400);
  // бесплатная проверка ключа: список моделей
  if (list) return json({ models: ['gemini-nano-banana-2.1', 'gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-3.5-flash'].map((n) => ({ name: `models/${n}`, displayName: n })) });
  if (req.method() === 'GET') return json({ name: `models/${entry.model}`, displayName: entry.model });
  entry.body = JSON.parse(req.postData() || '{}');
  if (inter) entry.model = entry.body.model;
  const plan = typeof gem.plan === 'object' ? gem.plan[entry.model] || 'ok' : gem.plan;
  await wait(plan === 'slow' ? 20000 : 500);
  // причины, одинаковые для обоих интерфейсов
  if (plan === 'billing') return json({ error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: ' + entry.model, status: 'RESOURCE_EXHAUSTED' } }, 429);
  if (plan === 'billing402') return json({ error: { code: 402, message: 'Payment required: no available credits on the billing account.', status: 'FAILED_PRECONDITION' } }, 402);
  if (plan === 'rate') return json({ error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }] } }, 429);
  if (inter) {
    // Interactions API — основной интерфейс: картинка в шаге model_output, перед ним бывает шаг thought
    if (plan === '404' || plan === 'inter404' || plan === 'oldcfg') return json({ error: { code: 404, message: `Model ${entry.model} not found.`, status: 'NOT_FOUND' } }, 404);
    if (plan === 'fmt' && entry.body.response_format && entry.body.response_format.mime_type) return json({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "mime_type" at \'response_format\': Cannot find field.', status: 'INVALID_ARGUMENT' } }, 400);
    if (plan === 'noimage' || (plan === 'noimage-once' && inters().length === 1)) return json({ id: 'v1_test', status: 'failed', steps: [{ type: 'model_output', content: [{ type: 'text', text: "I can't create that image." }] }] });
    return json({ id: 'v1_test', status: 'completed', object: 'interaction', model: entry.model, steps: [{ type: 'thought', signature: 'x', content: [{ type: 'image', mime_type: 'image/png', data: PNG1 }] }, { type: 'model_output', content: [{ type: 'text', text: 'Done.' }, { type: 'image', mime_type: 'image/jpeg', data: RESULT.toString('base64') }] }] });
  }
  // generateContent — запасной интерфейс
  if (plan === '404') return json({ error: { code: 404, message: `models/${entry.model} is not found for API version v1beta, or is not supported for generateContent.`, status: 'NOT_FOUND' } }, 404);
  if (plan === 'oldcfg' && entry.body.generationConfig && entry.body.generationConfig.responseFormat) return json({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "responseFormat" at \'generation_config\': Cannot find field.', status: 'INVALID_ARGUMENT' } }, 400);
  if (plan === 'noimage') return json({ candidates: [{ content: { role: 'model', parts: [{ text: "I can't create that image." }] }, finishReason: 'IMAGE_SAFETY' }] });
  // черновая «мысль» 1×1 впереди — сайт должен взять итоговую картинку
  return json({ candidates: [{ content: { role: 'model', parts: [{ text: 'Here is the try-on.' }, { thought: true, inlineData: { mimeType: 'image/png', data: PNG1 } }, { inlineData: { mimeType: 'image/jpeg', data: RESULT.toString('base64') } }] }, finishReason: 'STOP' }] });
}

// бесплатные модели Hugging Face (для перехода с Gemini): IDM-VTON по протоколу Gradio
const lite = { plan: {}, log: [] };
const setLite = (plan) => { lite.plan = plan; lite.log = []; };
const joins = () => lite.log.filter((x) => x.join);
async function hfSpace(route) {
  const req = route.request();
  const u = new URL(req.url());
  const sub = u.host.replace('.hf.space', '');
  const cors = { 'access-control-allow-origin': '*' };
  const json = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: cors, body: JSON.stringify(o) }).catch(() => {});
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' }, body: 'OK' });
  const plan = lite.plan[sub] || 'ok';
  const p = u.pathname;
  lite.log.push({ sub, path: p, method: req.method() });
  if (p === '/config') return json({ version: '4.24.0', protocol: 'sse_v3', root: `https://${u.host}`, dependencies: [{ api_name: 'a' }, { api_name: 'b' }, { api_name: sub.includes('leffa') ? 'leffa_predict_vt' : sub.includes('catvton') ? 'submit_function' : 'tryon', targets: [[25, 'click']] }] });
  if (p === '/upload') {
    const n = (req.postDataBuffer() || Buffer.alloc(0)).toString('latin1').split('name="files"').length - 1;
    return json(Array.from({ length: n }, (_, i) => `/tmp/gradio/${sub}/f${i}.jpg`));
  }
  if (p === '/queue/join') { lite.log.push({ sub, join: true }); return json({ event_id: 'ev' }); }
  if (p === '/queue/data') {
    const msgs = plan === 'quota'
      ? [{ msg: 'process_completed', event_id: 'ev', success: false, output: { error: 'You have exceeded your GPU quota (60s requested vs. 30s left). Try again in 5:12:00' } }]
      : [{ msg: 'process_starts', event_id: 'ev' }, { msg: 'process_completed', event_id: 'ev', success: true, output: { data: [{ path: '/tmp/gradio/r.jpg', url: `https://${u.host}/file=/tmp/gradio/r.jpg` }] } }];
    await wait(400);
    return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: cors, body: msgs.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') }).catch(() => {});
  }
  if (p.startsWith('/file=')) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: RESULT });
  return route.fulfill({ status: 404, headers: cors, body: 'nf' });
}

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
await ctx.route(/https:\/\/huggingface\.co\/api\/spaces\/.*\/runtime/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stage: r.request().url().includes('zhengchong') ? 'RUNTIME_ERROR' : 'RUNNING' }) }));
await ctx.route(/^https:\/\/[a-z0-9-]+\.hf\.space\//, hfSpace);
await ctx.route(/^https:\/\/generativelanguage\.googleapis\.com\//, google);
// фото с витрины (Pexels): отдаём картинку с CORS или «нет сети» — тогда сайт возьмёт рисунок вещи
const shop = { ok: true, hits: 0 };
await ctx.route(/^https:\/\/images\.pexels\.com\//, (r) => { shop.hits++; return shop.ok ? r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: RESULT }) : r.abort('failed'); });
// ключ не должен уходить никуда, кроме Google, и никогда — в адресе запроса
const leaks = [];
ctx.on('request', (r) => {
  const url = r.url();
  const inHeaders = Object.entries(r.headers()).some(([, v]) => String(v).includes(KEY));
  if (url.includes(KEY) || (inHeaders && !url.startsWith('https://generativelanguage.googleapis.com/'))) leaks.push(url.slice(0, 80));
});
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
if (process.env.DEBUG) p.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
const stored = () => p.evaluate(() => localStorage.getItem('noir_gemini_key'));
const toastText = async () => { await p.waitForSelector('.toast', { timeout: 8000 }); return (await p.locator('.toast').allTextContents()).join(' | '); };
const closeResult = () => p.click('.cam-result .cam-btn');
const step3 = () => p.locator('.pp-step').nth(2).textContent();

console.log('\n▸ Подключение Gemini');
await p.goto(PAGE + '#/product/zara-soft-knit-sweater');
await p.waitForSelector('.pinfo h1');
await p.click('.pinfo .btn-ai');
await p.waitForSelector('.cam-top .mode-switch', { timeout: 15000 });
await p.click('.cam-top .mode-switch button:last-child');
await p.waitForSelector('.photo-try', { timeout: 8000 });
await p.evaluate(async () => {
  const b = await (await fetch(window.__makePhoto())).blob();
  const dt = new DataTransfer(); dt.items.add(new File([b], 'me.png', { type: 'image/png' }));
  const inp = document.querySelectorAll('.photo-upload input[type=file]')[1]; inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
});
await p.waitForSelector('.photo-fitted', { timeout: 15000 });
ok(/Подключить Gemini — мощнее, без дневного лимита/.test(await p.textContent('.pp-gemini')) && !gem.log.length, 'без ключа: ссылка «Подключить Gemini», в Google ничего не отправляется');

await p.click('.pp-gemini');
await p.waitForSelector('.gemini-settings');
const modal = await p.textContent('.modal');
ok(/Google Gemini — мощная AI-примерка/.test(modal) && (await p.locator('.gemini-models:not(.gemini-sizes) .gemini-model').count()) === 2 && (await p.locator('.gemini-sizes .gemini-model').count()) === 2 && /Nano Banana 2\.1/.test(modal) && /\$0\.06/.test(modal) && /\$0\.15/.test(modal) && /платно/.test(modal) && /от \$5/.test(modal) && (await p.locator('.gemini-sizes input:checked').inputValue()) === '2K', 'окно подключения: две модели с ценами, чёткость 1K или 2K (по умолчанию 2K), сказано, что это платно');
await p.screenshot({ path: `${OUT}/01-key-modal.png` });
const field = '.gemini-settings input[type=password]';
const submit = '.gemini-settings button[type=submit]';
await p.fill(field, 'abc');
await p.click(submit);
ok(/не ключ/.test(await p.textContent('.gemini-settings .field-error')) && !gem.log.length, 'не похоже на ключ — подсказка, без запроса в Google');
// частые ошибки при вставке: сайт говорит, что именно не так, и в Google ничего не отправляет
await p.fill(field, 'АQ.' + KEY.slice(3)); // первая буква — русская «А»: ключ набирали руками на русской раскладке
await p.click(submit);
const hintCyr = await p.textContent('.gemini-settings .field-error');
await p.fill(field, 'AIza…ijklm');
await p.click(submit);
const hintDots = await p.textContent('.gemini-settings .field-error');
ok(/русские буквы/.test(hintCyr) && /сокращённая запись/.test(hintDots) && !gem.log.length, 'подсказка называет причину: русские буквы в ключе или скопирована сокращённая запись с точками');
await p.fill(field, BAD);
await p.click(submit);
await p.waitForSelector('.gemini-settings .field-error', { timeout: 8000 });
ok(/не подошёл/.test(await p.textContent('.gemini-settings .field-error')) && !(await stored()) && gem.log.some((x) => x.method === 'GET' && x.action === 'list' && x.key === BAD), 'неверный ключ: проверка бесплатным запросом (список моделей), ключ не сохранён');
// ключ вставлен «как из мессенджера»: в кавычках, с пробелами и переносом строки — лишнее убирается само
await p.fill(field, `  "${KEY.slice(0, 12)} ${KEY.slice(12)}"\n`);
await p.click(submit);
await p.waitForSelector('.gemini-settings', { state: 'detached', timeout: 8000 });
const t1 = await toastText();
ok(/Gemini подключён/.test(t1) && (await stored()) === KEY && gem.log.some((x) => x.method === 'GET' && x.action === 'list' && x.key === KEY) && !gem.log.some((x) => x.method === 'POST'), 'верный ключ проверен бесплатным запросом и сохранён только в этом браузере');
const s3 = await step3();
ok(/Gemini подключён — изменить/.test(await p.textContent('.pp-gemini')) && /Gemini: ваш ключ/.test(await p.textContent('.ai-status')) && /Google Gemini \(Nano Banana 2\.1, 2K\)/.test(s3) && /\$0\.06/.test(s3), 'подключено: на шаге 3 — Gemini, модель, чёткость и цена');

// ключ нового вида (не «AIza…», с точками) не отсекается по формату: настоящая проверка — запрос в Google
await p.click('.pp-gemini');
await p.waitForSelector('.gemini-settings');
await p.fill(field, 'AQ.Ab8RN6K-new_style.key0123456789abcdefghij');
await p.click(submit);
await p.waitForSelector('.gemini-settings', { state: 'detached', timeout: 8000 });
ok((await stored()) === 'AQ.Ab8RN6K-new_style.key0123456789abcdefghij', 'ключ другого вида (не «AIza…») принят: формат не угадываем, проверяем запросом');
await p.evaluate((k) => { localStorage.setItem('noir_gemini_key', k); window.dispatchEvent(new Event('noir:gemini')); }, KEY);
await p.waitForTimeout(300);

console.log('\n▸ Генерация через Gemini');
setGem('ok'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForFunction(() => /Google Gemini/.test((document.querySelector('.ai-progress') || {}).textContent || ''), null, { timeout: 8000 });
const prog = await p.textContent('.ai-progress');
await p.screenshot({ path: `${OUT}/02-progress.png` });
ok(/Gemini · Nano Banana/.test(prog) && /Google Gemini/.test(prog) && !/Hugging Face/.test(prog), `экран ожидания: «${prog.replace(/\s+/g, ' ').slice(0, 90)}…»`);
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
let g = inters()[0];
const parts = (g && g.body.input) || [];
const imgs = parts.filter((x) => x.type === 'image');
ok(g && g.model === 'gemini-nano-banana-2.1' && g.key === KEY && !/key=/i.test(g.query) && calls() === 'interactions:gemini-nano-banana-2.1', 'один запрос в основной интерфейс Google (Interactions API): модель Nano Banana 2.1, ключ в заголовке, а не в адресе');
ok(imgs.length === 2 && imgs.every((x) => x.mime_type === 'image/jpeg' && x.data.length > 1000) && jpegSize(Buffer.from(imgs[0].data, 'base64')) === '768x1024', 'в Google ушли два изображения: человек целиком (768×1024, без увеличения) и вещь');
const prompt = parts.map((x) => x.text || '').join(' ');
ok(/Preserve exactly/.test(prompt) && /Zara Soft Knit Sweater/.test(prompt) && /long-sleeve top/.test(prompt) && /shows the product/.test(prompt) && !/flat illustration/.test(prompt) && g.body.response_format.type === 'image' && g.body.response_format.aspect_ratio === '3:4' && g.body.response_format.image_size === '2K',
  'задание: сохранить лицо, позу и фон; вещь — с фото на витрине (как видит покупатель); пропорции 3:4, чёткость 2K');
ok(!joins().length, 'бесплатные модели не запускались — Gemini справился');
ok((await p.textContent('.cam-result .tag')).trim() === 'AI-генерация · Gemini · Nano Banana 2.1' && !(await p.$('.res-better')), 'результат подписан: AI-генерация · Gemini · Nano Banana 2.1, без подсказки «подключить Gemini»');
const im = await p.evaluate(() => { const a = document.querySelector('.cam-result .compare > img'); const b = document.querySelector('.cam-result .compare-before img'); return { src: a.src.slice(0, 22), w: a.naturalWidth, h: a.naturalHeight, bw: b.naturalWidth, bh: b.naturalHeight }; });
ok(im.src.startsWith('data:image/jpeg') && im.w === 768 && im.h === 1024 && im.bw === 768 && im.bh === 1024, `итоговая картинка (черновая «мысль» пропущена) ${im.w}×${im.h}, «до» в тех же пропорциях`);
ok(/Вещь взята с фото товара на витрине/.test(await p.textContent('.cam-result .res-meta')), 'у результата честно: вещь взята с фото на витрине');
await p.screenshot({ path: `${OUT}/03-result.png` });
await closeResult();
// фото с витрины не загрузилось → рисунок вещи (и это указано в задании); другая вещь — её фото ещё не загружалось
shop.ok = false; setGem('ok');
await p.locator('.toc-card').nth(1).click();
await p.waitForTimeout(900);
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(/flat illustration/.test(inters()[0].body.input.map((x) => x.text || '').join(' ')) && /ушёл её рисунок/.test(await p.textContent('.cam-result .res-meta')), 'фото с витрины недоступно → рисунок вещи, и это сказано и нейросети, и покупателю');
await closeResult();
shop.ok = true;

console.log('\n▸ Ошибки Gemini');
setGem('billing'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare, .ai-error', { timeout: 15000 });
if (process.env.DEBUG) console.log('DBG', await p.evaluate(() => (document.querySelector('.cam-result') || document.querySelector('.ai-error') || {}).textContent), JSON.stringify(lite.log), JSON.stringify(gens().map((x) => x.model)));
ok(/IDM-VTON/.test(await p.textContent('.cam-result .tag')) && /Gemini не сработал \(нет денег на счёте или не включена оплата\)/.test(await p.textContent('.cam-result .res-notice')) && calls() === 'interactions:gemini-nano-banana-2.1' && joins().length === 1,
  'нет оплаты в Google → один запрос (второй интерфейс не дёргается), результат сделала бесплатная IDM-VTON, причина видна у результата');
await p.screenshot({ path: `${OUT}/04-fallback.png` });
await closeResult();

setGem('billing'); setLite({ 'yisol-idm-vton': 'quota' });
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.ai-error', { timeout: 15000 });
let et = await p.textContent('.ai-error');
ok(/Gemini — нет денег на счёте или не включена оплата/.test(et) && /IDM-VTON — дневной лимит/.test(et) && /пополните счёт проекта ключа/.test(et) && (await p.locator('.ai-error button:has-text("Ключ Gemini")').count()) === 1,
  'всё отказало: причина по Gemini и по бесплатной модели, совет включить оплату, кнопка «Ключ Gemini»');
await p.click('.ai-error .ai-recheck');
ok(/limit: 0/.test(await p.textContent('.ai-error')), 'технические подробности: ответ Google как есть');
await p.screenshot({ path: `${OUT}/05-error.png` });
await p.click('.ai-error button:has-text("Ключ Gemini")');
await p.waitForSelector('.gemini-settings');
const onTop = await p.evaluate(() => { const r = document.querySelector('.modal').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + 40); return !!(el && el.closest('.modal')); });
ok(onTop, 'окно ключа открывается поверх панели ошибки');
await p.click('.modal-head .icon-btn');
await p.click('.ai-error .ai-cancel');

// выбранная модель недоступна ключу → другая модель Nano Banana
await p.click('.pp-gemini');
await p.waitForSelector('.gemini-settings');
await p.locator('.gemini-model').nth(1).click();
await p.click(submit);
await p.waitForSelector('.gemini-settings', { state: 'detached', timeout: 8000 });
setGem({ 'gemini-3-pro-image': '404' }); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(calls() === 'interactions:gemini-3-pro-image → generateContent:gemini-3-pro-image → interactions:gemini-nano-banana-2.1' && (await p.textContent('.cam-result .tag')).trim() === 'AI-генерация · Gemini · Nano Banana 2.1',
  'выбрана Nano Banana Pro, но её нет ни в одном интерфейсе Google → автоматически Nano Banana 2.1');
ok(inters()[1].body.response_format.image_size === '2K', 'запасная модель получила тот же запрос: чёткость 2K');
await closeResult();
await p.click('.pp-gemini');
await p.waitForSelector('.gemini-settings');
await p.locator('.gemini-model').nth(0).click();
await p.click(submit);
await p.waitForSelector('.gemini-settings', { state: 'detached', timeout: 8000 });

console.log('\n▸ Интерфейсы Google: основной Interactions API и запасной generateContent');
// сайт запоминает, какой интерфейс и какой формат сработали; смена настроек Gemini сбрасывает память — так сценарии независимы
const forget = () => p.evaluate(() => window.dispatchEvent(new Event('noir:gemini')));
// основной интерфейс не знает модель → тот же запрос уходит в generateContent
setGem('inter404'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
let gc = gens()[0];
ok(calls() === 'interactions:gemini-nano-banana-2.1 → generateContent:gemini-nano-banana-2.1' && gc.key === KEY && gc.body.contents[0].parts.filter((x) => x.inline_data && x.inline_data.mime_type === 'image/jpeg' && x.inline_data.data.length > 1000).length === 2
  && /Preserve exactly/.test(gc.body.contents[0].parts.map((x) => x.text || '').join(' ')) && gc.body.generationConfig.responseFormat.image.aspectRatio === '3:4' && gc.body.generationConfig.responseFormat.image.imageSize === '2K'
  && (await p.textContent('.cam-result .tag')).trim() === 'AI-генерация · Gemini · Nano Banana 2.1' && !joins().length,
'Interactions API не знает модель → тот же запрос ушёл в generateContent (два фото, задание, 3:4, 2K), итоговая картинка без черновой «мысли»');
await closeResult();
// сработавший интерфейс запомнен: следующая примерка сразу идёт в него, без лишней попытки
setGem('ok'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(calls() === 'generateContent:gemini-nano-banana-2.1', 'какой интерфейс сработал — запомнено: следующая примерка идёт сразу в него');
await closeResult();
await forget();
// Google не принял поле настроек картинки → повтор без него (и тоже запоминается)
setGem('fmt'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(inters().length === 2 && !gens().length && inters()[0].body.response_format.mime_type === 'image/jpeg' && !inters()[1].body.response_format.mime_type && inters()[1].body.response_format.image_size === '2K' && /Gemini/.test(await p.textContent('.cam-result .tag')) && !joins().length,
  'поле настроек картинки не принято → повтор без него в том же интерфейсе, результат от Gemini');
await closeResult();
await forget();
// то же в запасном интерфейсе: поле responseFormat не принято → imageConfig
setGem('oldcfg'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(gens().length === 2 && gens()[0].body.generationConfig.responseFormat && !gens()[1].body.generationConfig.responseFormat && gens()[1].body.generationConfig.imageConfig.aspectRatio === '3:4' && gens()[1].body.generationConfig.imageConfig.imageSize === '2K' && /Gemini/.test(await p.textContent('.cam-result .tag')),
  'в запасном интерфейсе поле responseFormat не принято → повтор с imageConfig, результат от Gemini');
await closeResult();
await forget();
// картинка не пришла с первого раза (сбой) → один повтор, без перехода на бесплатные модели
setGem('noimage-once'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(inters().length === 2 && !gens().length && /Gemini/.test(await p.textContent('.cam-result .tag')) && !(await p.$('.cam-result .res-notice')) && !joins().length, 'Gemini не вернул картинку с первого раза → повтор, результат от Gemini');
await closeResult();
// на предоплаченном счёте кончились деньги: Google отвечает 402
setGem('billing402'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(/IDM-VTON/.test(await p.textContent('.cam-result .tag')) && /Gemini не сработал \(нет денег на счёте или не включена оплата\)/.test(await p.textContent('.cam-result .res-notice')) && calls() === 'interactions:gemini-nano-banana-2.1', 'на счёте кончились деньги (402) → причина названа, второй интерфейс не дёргается');
await closeResult();

console.log('\n▸ Gemini не вернул картинку или ограничил частоту → бесплатные нейросети');
setGem('noimage'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(/IDM-VTON/.test(await p.textContent('.cam-result .tag')) && /Gemini не сработал \(Google не вернул изображение\)/.test(await p.textContent('.cam-result .res-notice')), 'Google не вернул картинку (фильтр) → результат от бесплатной IDM-VTON, причина видна');
await closeResult();

setGem('noimage'); setLite({ 'yisol-idm-vton': 'quota' });
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.ai-error', { timeout: 15000 });
et = await p.textContent('.ai-error');
ok(/Gemini — Google не вернул изображение/.test(et) && /другое фото/.test(et), 'всё отказало: у Gemini причина «не вернул изображение» и совет взять другое фото');
await p.click('.ai-error .ai-recheck');
ok(/can.t create that image/.test(await p.textContent('.ai-error')), 'в подробностях — ответ Google как есть');
await p.click('.ai-error .ai-cancel');

setGem('rate'); setLite({});
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
ok(/Gemini не сработал \(слишком много запросов — нужна пауза\)/.test(await p.textContent('.cam-result .res-notice')), 'Gemini ограничил частоту → бесплатная модель, причина видна');
await closeResult();

setGem('slow');
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.ai-cancel', { timeout: 8000 });
await p.waitForTimeout(800);
await p.click('.ai-progress .ai-cancel');
await p.waitForSelector('.ai-progress', { state: 'detached', timeout: 5000 });
ok(/отменена/i.test(await toastText()) && !(await p.locator('.cam-result').count()), 'генерацию Gemini можно отменить');

console.log('\n▸ Удаление ключа');
await p.click('.pp-gemini');
await p.waitForSelector('.gemini-settings');
await p.click('.gemini-settings button:has-text("Удалить ключ")');
await p.waitForSelector('.gemini-settings', { state: 'detached', timeout: 8000 });
await p.waitForTimeout(300);
ok(!(await stored()) && /Подключить Gemini/.test(await p.textContent('.pp-gemini')) && /Hugging Face/.test(await step3()) && !(await p.locator('.ai-chip.gem').count()), 'ключ удалён: снова бесплатные нейросети Hugging Face, предложено подключить Gemini');
await p.screenshot({ path: `${OUT}/06-no-key.png`, fullPage: true });

console.log('\n▸ AI-фото из камеры через Gemini');
await p.evaluate((k) => { localStorage.setItem('noir_gemini_key', k); window.dispatchEvent(new Event('noir:gemini')); }, KEY);
await p.click('.photo-top .mode-switch button:first-child');
await p.waitForSelector('.cam-sheet .toc', { timeout: 10000 });
await p.waitForTimeout(800);
await p.click('.cam-sheet .toc-cats button:has-text("Худи")');
await p.waitForTimeout(600);
await p.locator('.cam-sheet .toc-card').first().click();
await p.waitForTimeout(800);
setGem('ok'); setLite({});
await p.click('.cam-action.ai');
await p.waitForSelector('.cam-result .compare', { timeout: 15000 });
g = inters()[0];
ok(g && g.key === KEY && /hoodie/.test(g.body.input.map((x) => x.text || '').join(' ')) && /Gemini/.test(await p.textContent('.cam-result .tag')) && (await p.locator('.cam-result .look-animate').count()) === 1, 'кадр с камеры → Gemini → результат и «Оживить в камере»');
await closeResult();

ok(!leaks.length, leaks.length ? `ключ ушёл не туда: ${leaks.join(', ')}` : 'ключ уходил только в Google и только в заголовке');
ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ')}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
