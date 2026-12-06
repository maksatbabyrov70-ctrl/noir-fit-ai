// AI-видео из примерки без сети и без денег: ответы Hugging Face Spaces (Wan 2.2) и Google (Gemini Omni Flash)
// подменяются, код сайта работает по-настоящему. Проверяется: кнопка под AI-фото, первый кадр 9:16,
// запрос в бесплатную нейросеть (поля подставляются по описанию самого Space, в том числе у копии с другим
// порядком полей), готовый ролик в <video>, лимит, отмена, запрос в Gemini (тот же ключ, цена, качество),
// ролик 1080p и 8 секунд (первый кадр 1080×1920, файл по ссылке), запасные пути получения ролика без повторной
// оплаты, переход с Gemini на бесплатную нейросеть с названной причиной, экран не гаснет во время генерации.
// Ключ не должен уходить никуда, кроме Google. Настоящих нейросетей этот тест не вызывает.
// Запуск: node scripts/build-demo.mjs && node tests/video-mock.mjs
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
const OUT = process.env.SHOTS || '/tmp/video';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const PHOTO = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));
const PHOTO_2K = fs.readFileSync(path.resolve('tests/fixtures/vton-result-2k.jpg')); // 1536×2048 — как AI-фото в чёткости 2K
const CLIP = fs.readFileSync(path.resolve('tests/fixtures/ai-video.mp4')); // 180×320, 1 секунда
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'AIzaSyTEST-key_0123456789abcdefghijklm';
const jpegSize = (buf) => { for (let i = 2; i < buf.length - 9; i++) if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) return `${buf.readUInt16BE(i + 7)}x${buf.readUInt16BE(i + 5)}`; return '?'; };

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [23, 0.60, 0.64], [24, 0.40, 0.64], [25, 0.6, 0.8], [26, 0.4, 0.8], [27, 0.6, 0.95], [28, 0.4, 0.95]]);
  window.__NOIR_TEST_LANDMARKER = { detectForVideo() { return { landmarks: [POSE], segmentationMasks: [] }; } };
  const empty = (c) => { const w = c.width || c.videoWidth, h = c.height || c.videoHeight; return { categoryMask: { width: w, height: h, getAsUint8Array: () => new Uint8Array(w * h), close() {} } }; };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = empty(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = empty(c); if (cb) cb(r); return r; } };
  window.__makePhoto = () => {
    const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = 'rgb(28,28,31)'; x.fillRect(0, 0, 768, 1024);
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 66, 0, 7); x.fill(); x.fillRect(356, 250, 56, 90);
    x.fillStyle = 'rgb(125,125,128)'; x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    return c.toDataURL('image/png');
  };
  try { sessionStorage.setItem('noir_demo_banner', '0'); } catch { /* ignore */ }
  // «не гасить экран»: считаем, сколько раз сайт попросил и сколько раз отпустил
  window.__wake = { asked: 0, released: 0 };
  try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wake.asked++; return { release: async () => { window.__wake.released++; }, addEventListener() {} }; } } }); } catch { /* ignore */ }
};

/* ---------- «Hugging Face Spaces» ---------- */
const WAN1 = 'zerogpu-aoti-wan2-2-fp8da-aoti-faster', WAN2 = 'r3gm-wan2-2-fp8da-aoti-preview';
const NEG = '色调艳丽，过曝，静态';
// исходное приложение Wan 2.2: девять полей в этом порядке
const CFG1 = {
  version: '5.49.1', api_prefix: '/gradio_api', protocol: 'sse_v3',
  components: [
    { id: 1, type: 'image', props: { label: 'Input Image' } },
    { id: 2, type: 'textbox', props: { label: 'Prompt', value: 'make this image come alive, cinematic motion' } },
    { id: 3, type: 'slider', props: { label: 'Inference Steps', minimum: 1, maximum: 30, value: 6 } },
    { id: 4, type: 'textbox', props: { label: 'Negative Prompt', value: NEG } },
    { id: 5, type: 'slider', props: { label: 'Duration (seconds)', minimum: 0.5, maximum: 5, value: 3.5 } },
    { id: 6, type: 'slider', props: { label: 'Guidance Scale - high noise stage', minimum: 0, maximum: 10, value: 1 } },
    { id: 7, type: 'slider', props: { label: 'Guidance Scale 2 - low noise stage', minimum: 0, maximum: 10, value: 1 } },
    { id: 8, type: 'slider', props: { label: 'Seed', minimum: 0, maximum: 2147483647, value: 42 } },
    { id: 9, type: 'checkbox', props: { label: 'Randomize seed', value: true } },
    { id: 20, type: 'video', props: { label: 'Generated Video' } },
  ],
  dependencies: [{ id: 0, api_name: 'lambda' }, { id: 3, api_name: 'generate_video', inputs: [1, 2, 3, 4, 5, 6, 7, 8, 9], outputs: [20, 8], targets: [[30, 'click']] }],
};
// копия с другим порядком и лишними настройками: второе фото (последний кадр), планировщик, сдвиг потока
const CFG2 = {
  version: '5.50.0', api_prefix: '/gradio_api', protocol: 'sse_v3',
  components: [
    { id: 11, type: 'image', props: { label: 'First Frame' } },
    { id: 12, type: 'image', props: { label: 'Last Frame (optional)' } },
    { id: 13, type: 'textbox', props: { label: 'Prompt', value: '' } },
    { id: 14, type: 'textbox', props: { label: 'Negative Prompt', value: 'blurry, low quality' } },
    { id: 15, type: 'slider', props: { label: 'Video length, seconds', minimum: 1, maximum: 10, value: 5 } },
    { id: 16, type: 'slider', props: { label: 'Steps', minimum: 6, maximum: 12, value: 8 } },
    { id: 17, type: 'dropdown', props: { label: 'Scheduler', value: 'UniPC' } },
    { id: 18, type: 'slider', props: { label: 'Flow shift', minimum: 1, maximum: 10, value: 3 } },
    { id: 19, type: 'number', props: { label: 'Seed', value: 7 } },
    { id: 21, type: 'checkbox', props: { label: 'Randomize seed', value: false } },
    { id: 22, type: 'checkbox', props: { label: 'Show video component', value: true } },
    { id: 23, type: 'video', props: { label: 'Result' } },
  ],
  // и функция называется иначе: сайт находит её по смыслу — принимает фото, возвращает видео
  dependencies: [{ id: 2, api_name: 'clear', inputs: [], outputs: [13] }, { id: 7, api_name: 'animate', inputs: [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22], outputs: [23, 19], targets: [[40, 'click']] }],
};
const hf = { plan: {}, log: [], uploads: [], joins: [], cancels: 0 };
const setHf = (plan = {}) => { hf.plan = plan; hf.log = []; hf.uploads = []; hf.joins = []; hf.cancels = 0; };
async function hfSpace(route) {
  const req = route.request();
  const u = new URL(req.url());
  const sub = u.host.replace('.hf.space', '');
  const cors = { 'access-control-allow-origin': '*' };
  const json = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: cors, body: JSON.stringify(o) }).catch(() => {});
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' }, body: 'OK' });
  const wan = sub === WAN1 || sub === WAN2;
  const plan = hf.plan[sub] || 'ok';
  const p = u.pathname.replace(/^\/gradio_api/, '');
  hf.log.push({ sub, path: p });
  if (u.pathname === '/config') {
    if (plan === 'down') return route.fulfill({ status: 503, headers: cors, body: 'Service Unavailable' });
    if (wan) return json(sub === WAN1 ? CFG1 : CFG2);
    return json({ version: '4.24.0', protocol: 'sse_v3', dependencies: [{ api_name: 'a' }, { api_name: 'b' }, { api_name: sub.includes('leffa') ? 'leffa_predict_vt' : sub.includes('catvton') ? 'submit_function' : 'tryon', targets: [[25, 'click']] }] });
  }
  if (p === '/upload') {
    const buf = req.postDataBuffer() || Buffer.alloc(0);
    const n = buf.toString('latin1').split('name="files"').length - 1;
    if (wan) hf.uploads.push({ sub, n, size: jpegSize(buf) });
    return json(Array.from({ length: n }, (_, i) => `/tmp/gradio/${sub}/f${i}.jpg`));
  }
  if (p === '/queue/join') { const b = JSON.parse(req.postData() || '{}'); if (wan) hf.joins.push({ sub, data: b.data, fn: b.fn_index, trigger: b.trigger_id }); return json({ event_id: 'ev' }); }
  if (p === '/cancel') { hf.cancels++; return json({ ok: true }); }
  if (p === '/queue/data') {
    const done = (data) => ({ msg: 'process_completed', event_id: 'ev', success: true, output: { data } });
    let msgs;
    if (plan === 'quota') msgs = [{ msg: 'process_completed', event_id: 'ev', success: false, output: { error: 'You have exceeded your ZeroGPU runs limit. Try again in 3:10:00' } }];
    else if (plan === 'fail') msgs = [{ msg: 'process_completed', event_id: 'ev', success: false, output: { error: 'CUDA out of memory' } }];
    else if (wan) msgs = [{ msg: 'estimation', event_id: 'ev', rank: 1, queue_size: 3, rank_eta: 12 }, { msg: 'process_starts', event_id: 'ev' }, { msg: 'progress', event_id: 'ev', progress_data: [{ index: 1, length: 4, unit: 'steps' }] },
      done(sub === WAN1 ? [{ video: { path: '/tmp/gradio/out.mp4', url: `https://${u.host}/gradio_api/file=/tmp/gradio/out.mp4`, orig_name: 'out.mp4', mime_type: 'video/mp4' }, subtitles: null }, 42] : [{ path: '/tmp/gradio/out2.mp4', url: null }, 7])];
    else msgs = [{ msg: 'process_starts', event_id: 'ev' }, done([{ path: '/tmp/gradio/r.jpg', url: `https://${u.host}/file=/tmp/gradio/r.jpg` }])];
    await wait(plan === 'slow' ? 20000 : 500);
    return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: cors, body: msgs.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') }).catch(() => {});
  }
  if (p.startsWith('/file=')) return /\.mp4$/.test(p) ? route.fulfill({ status: 200, contentType: 'video/mp4', headers: cors, body: CLIP }) : route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: PHOTO_2K });
  return route.fulfill({ status: 404, headers: cors, body: 'nf' });
}

/* ---------- «Google Gemini API» ---------- */
const gem = { plan: 'ok', log: [], polls: 0 };
const setGem = (plan) => { gem.plan = plan; gem.log = []; gem.polls = 0; };
const videos = () => gem.log.filter((x) => x.video);
const INLINE = () => ({ type: 'video', mime_type: 'video/mp4', data: CLIP.toString('base64') });
async function google(route) {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { 'access-control-allow-origin': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' } });
  const json = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: cors, body: JSON.stringify(o) }).catch(() => {});
  const key = req.headers()['x-goog-api-key'];
  const entry = { method: req.method(), path: u.pathname, key, query: u.search };
  gem.log.push(entry);
  if (u.pathname === '/v1beta/models') return json({ models: [{ name: 'models/gemini-nano-banana-2.1' }, { name: 'models/gemini-omni-1.2-flash' }] });
  if (/^\/v1beta\/files\/.+:download$/.test(u.pathname)) {
    entry.file = true;
    if (gem.plan === 'nofile') return json({ error: { code: 403, message: 'forbidden', status: 'PERMISSION_DENIED' } }, 403);
    return key === KEY ? route.fulfill({ status: 200, contentType: 'video/mp4', headers: cors, body: CLIP }) : json({ error: { code: 403, message: 'forbidden' } }, 403);
  }
  // запись о генерации: в ней ролик лежит целиком, даже если в ответе была только ссылка
  const one = /^\/v1beta\/interactions\/([^/]+)$/.exec(u.pathname);
  if (one && req.method() === 'GET') {
    entry.get = one[1];
    if (one[1] === 'v1_wait' && gem.polls++ < 1) return json({ id: 'v1_wait', status: 'in_progress', steps: [] });
    return json({ id: one[1], status: 'completed', steps: [{ type: 'thought', signature: 'x' }, { type: 'model_output', content: [INLINE()] }] });
  }
  if (u.pathname !== '/v1beta/interactions') return json({ error: { code: 404, message: 'not found', status: 'NOT_FOUND' } }, 404);
  entry.body = JSON.parse(req.postData() || '{}');
  entry.video = !!(entry.body.response_format && entry.body.response_format.type === 'video');
  if (!entry.video) return json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/jpeg', data: PHOTO.toString('base64') }] }] });
  await wait(gem.plan === 'slow' ? 20000 : 600);
  if (gem.plan === 'billing') return json({ error: { code: 402, message: 'Payment required: no available credits on the billing account.', status: 'FAILED_PRECONDITION' } }, 402);
  if (gem.plan === 'novideo') return json({ status: 'failed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'I cannot animate photos of recognizable people.' }] }] });
  if (gem.plan === 'uri') return json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media' }] }] });
  // строгий Google: не знает дополнительных настроек — отклоняет запрос до генерации
  if (gem.plan === 'strict' && ['store', 'background', 'stream'].some((k) => k in entry.body)) return json({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "background": Cannot find field.', status: 'INVALID_ARGUMENT' } }, 400);
  // фоновый режим: Google отвечает сразу, ролик готов позже
  if (gem.plan === 'pending') return json({ id: 'v1_wait', status: 'in_progress', steps: [] });
  // просили ссылку (ролик 1080p) → ссылка на файл и номер записи
  if (entry.body.response_format.delivery === 'uri') return json({ id: 'v1_big', status: 'completed', model: 'gemini-omni-1.2-flash', object: 'interaction', steps: [{ type: 'user_input' }, { type: 'thought', signature: 'x' }, { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://generativelanguage.googleapis.com/v1beta/files/big123:download?alt=media' }] }] });
  // как у Google: шаг размышления, затем готовый ролик в шаге model_output
  return json({ id: 'v1_video', status: 'completed', steps: [{ type: 'thought', signature: 'x' }, { type: 'model_output', content: [{ type: 'text', text: 'Done.' }, INLINE()] }] });
}

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
await ctx.route(/https:\/\/huggingface\.co\/api\/spaces\/.*\/runtime/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stage: r.request().url().includes('zhengchong') ? 'RUNTIME_ERROR' : 'RUNNING' }) }));
await ctx.route(/^https:\/\/[a-z0-9-]+\.hf\.space\//, hfSpace);
await ctx.route(/^https:\/\/generativelanguage\.googleapis\.com\//, google);
await ctx.route(/^https:\/\/images\.pexels\.com\//, (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }));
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
const box = '.cam-result .ai-video';
const state = () => p.getAttribute(box, 'data-video');
const waitState = (s, timeout = 20000) => p.waitForSelector(`${box}[data-video=${s}]`, { timeout });
const text = async (sel = box) => (await p.textContent(sel)).replace(/\s+/g, ' ').trim();
const video = () => p.evaluate(async () => {
  const v = document.querySelector('.cam-result video.ai-video-player');
  if (!v) return null;
  if (v.readyState < 2) await new Promise((res) => { v.addEventListener('loadeddata', res, { once: true }); setTimeout(res, 4000); });
  return { blob: v.src.startsWith('blob:'), w: v.videoWidth, h: v.videoHeight, dur: Math.round(v.duration * 10) / 10, loop: v.loop, muted: v.muted, inline: v.playsInline, poster: (v.poster || '').slice(0, 15) };
});
const setKey = (k) => p.evaluate((key) => { if (key) localStorage.setItem('noir_gemini_key', key); else localStorage.removeItem('noir_gemini_key'); window.dispatchEvent(new Event('noir:gemini')); }, k);

console.log('\n▸ AI-фото → под ним кнопка AI-видео');
setHf();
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
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 20000 });
await waitState('idle', 5000);
const idle = await text();
ok(/Снять AI-видео из этого фото/.test(idle) && /Бесплатно: нейросеть Wan 2\.2 оживит это фото — ролик 3 секунды/.test(idle) && /1–2 ролика в день/.test(idle) && /Чётче \(до 1080p\) и без дневного лимита — с ключом Gemini, около \$0\.28 за ролик/.test(idle),
  'под результатом AI-фото — кнопка «Снять AI-видео»: кто снимает, сколько ждать, какой лимит и сколько стоит платный вариант');
const wake0 = await p.evaluate(() => ({ ...window.__wake }));
ok(wake0.asked >= 1 && wake0.released === wake0.asked, `пока нейросеть рисовала AI-фото, экран не гас; после — блокировка отпущена (просили ${wake0.asked}, отпустили ${wake0.released})`);
ok(!hf.joins.length && !gem.log.length, 'пока кнопка не нажата, ничего никуда не отправляется');
await p.screenshot({ path: `${OUT}/01-idle.png` });

console.log('\n▸ Бесплатно: Wan 2.2 на Hugging Face');
await p.click(`${box} [data-video-make]`);
await waitState('busy', 5000);
await p.waitForFunction(() => /Wan 2\.2/.test(document.querySelector('.cam-result .ai-video').textContent), null, { timeout: 8000 }).catch(() => {});
const busy = await text();
const wake1 = await p.evaluate(() => ({ ...window.__wake }));
await waitState('done');
let v = await video();
const wake2 = await p.evaluate(() => ({ ...window.__wake }));
ok(wake1.asked === wake0.asked + 1 && wake1.released === wake0.released && wake2.released === wake2.asked && /Не блокируйте экран и не сворачивайте страницу/.test(busy),
  'пока снимается ролик, экран не гаснет и сказано не сворачивать страницу; ролик готов — блокировка отпущена');
let j = hf.joins[0] || { data: [] };
ok(/Wan 2\.2/.test(busy) && /Отменить/.test(busy) && /\d:\d\d/.test(busy) && !/-\d/.test(busy) && /на серверах Hugging Face/.test(busy), `во время генерации видно, что происходит и куда ушло фото, идёт время, есть «Отменить» («${busy.slice(0, 70)}»)`);
ok(hf.uploads.length === 1 && hf.uploads[0].sub === WAN1 && hf.uploads[0].n === 1 && hf.uploads[0].size === '720x1280', `первый кадр — AI-фото, обрезанное по центру до 9:16 (${hf.uploads[0] && hf.uploads[0].size} из 1536×2048)`);
ok(j.sub === WAN1 && j.fn === 3 && j.trigger === 30 && j.data.length === 9 && j.data[0] && /f0\.jpg$/.test(j.data[0].path) && /turns the body/.test(j.data[1]) && j.data[2] === 4 && j.data[3] === NEG && j.data[4] === 3 && j.data[5] === 1 && j.data[6] === 1 && j.data[7] === 42 && j.data[8] === true,
  'запрос в Space: фото, описание движения, 4 шага и 3 секунды (меньше расход лимита), остальное — как задал автор Space');
ok(v && v.blob && v.w === 180 && v.h === 320 && v.dur === 1 && v.loop && v.muted && v.inline && /^data:image\/jpeg/.test(v.poster), `готовый ролик открыт в плеере: ${v && v.w}×${v && v.h}, ${v && v.dur} с, по кругу, без звука`);
const done = await text();
ok(/AI-видео · Wan 2\.2 · 3 с · готово за \d+ с\. Кадр 180×320\./.test(done) && /Движения придумала нейросеть/.test(done) && /Чётче \(до 1080p\)/.test(done) && (await p.getAttribute(`${box} a[download]`, 'href')).startsWith('blob:') && (await p.getAttribute(`${box} a[download]`, 'download')) === 'noir-fit-ai-video.mp4',
  'под роликом честно написано, кто его снял, какой у него настоящий размер кадра и что движения придуманы нейросетью; есть «Скачать видео»');
ok(!gem.log.length, 'без ключа Gemini в Google ничего не уходит');
await p.screenshot({ path: `${OUT}/02-done.png` });

console.log('\n▸ Копия Space с другими полями');
setHf({ [WAN1]: 'down' });
await p.click(`${box} .row-gap button:last-child`); // «Снять ещё раз»
await waitState('done');
j = hf.joins[0] || { data: [] };
v = await video();
ok(hf.joins.length === 1 && j.sub === WAN2 && j.fn === 7 && j.data.length === 11 && j.data[0] && j.data[0].path && j.data[1] === null && /turns the body/.test(j.data[2]) && j.data[3] === 'blurry, low quality' && j.data[4] === 3 && j.data[5] === 6 && j.data[6] === 'UniPC' && j.data[7] === 3 && j.data[8] === 42 && j.data[9] === true && j.data[10] === true,
  'основной Space не отвечает → копия с другим именем функции и порядком полей: функция найдена, значения подставлены по смыслу, шаги — не меньше допустимого (6), лишние настройки не тронуты');
ok(v && v.blob && v.w === 180, 'ролик от копии (файл без готовой ссылки) скачан и открыт');

console.log('\n▸ Лимит и отмена');
setHf({ [WAN1]: 'quota' });
await p.click(`${box} .row-gap button:last-child`);
await waitState('error');
const quota = await text();
ok(/AI-видео не получилось/.test(quota) && /Дневной лимит бесплатной нейросети исчерпан\. Он общий с AI-фото/.test(quota) && /Больше бесплатных генераций/.test(quota) && !hf.joins.some((x) => x.sub === WAN2),
  'дневной лимит исчерпан → причина названа, вторая копия не дёргается (лимит общий), предложен свой токен Hugging Face');
ok(/ZeroGPU runs limit/.test(await text(`${box} details`)), 'в подробностях — ответ Hugging Face как есть');
await p.screenshot({ path: `${OUT}/03-quota.png` });
setHf({ [WAN1]: 'slow' });
await p.click(`${box} [data-video-make]`);
await waitState('busy', 5000);
await p.waitForFunction(() => /Нейросеть снимает ролик|Очередь|Подключаемся/.test(document.querySelector('.cam-result .ai-video').textContent), null, { timeout: 5000 });
await wait(900);
await p.click(`${box} .ai-cancel`);
await waitState('idle', 5000);
await wait(400);
ok((await state()) === 'idle' && /Генерация видео отменена/.test((await p.locator('.toast').allTextContents()).join(' ')) && hf.cancels >= 1, 'отмена: генерация остановлена и в самом Space, кнопка снова доступна');

console.log('\n▸ С ключом Gemini: Gemini Omni Flash');
setHf(); setGem('ok');
await setKey(KEY);
await p.waitForFunction(() => /Gemini Omni Flash/.test(document.querySelector('.cam-result .ai-video').textContent), null, { timeout: 5000 });
const paid = await text();
ok(/Gemini Omni Flash снимет ролик 4 секунды в 720p: около \$0\.28\. Фото уйдёт в Google\./.test(paid) && (await p.locator(`${box} .ai-video-res input`).count()) === 3 && (await p.locator(`${box} .ai-video-len input`).count()) === 2
  && /360p · \$0\.09/.test(paid) && /720p · \$0\.28/.test(paid) && /1080p · \$0\.42/.test(paid) && /4 секунды/.test(paid) && /8 секунд/.test(paid) && !/увеличивает готовый ролик/.test(paid),
  'ключ подключён → ролик снимет Gemini: чёткость (360p, 720p, 1080p), длина (4 или 8 секунд) и цена видны до нажатия');
await p.screenshot({ path: `${OUT}/04-options.png` });
await p.click(`${box} .ai-video-res label:has(input[value="360p"])`);
await p.waitForFunction(() => /в 360p: около \$0\.09/.test(document.querySelector('.cam-result .ai-video').textContent), null, { timeout: 3000 }).catch(() => {});
ok(/в 360p: около \$0\.09/.test(await text()) && (await p.evaluate(() => localStorage.getItem('noir_video_res'))) === '360p', 'выбрано 360p → цена пересчитана, выбор запомнен в этом браузере');
await p.click(`${box} [data-video-make]`);
await waitState('done');
let g = videos()[0] || { body: { input: [], response_format: {} } };
const img = g.body.input.find((x) => x.type === 'image') || {};
const txt = (g.body.input.find((x) => x.type === 'text') || {}).text || '';
ok(videos().length === 1 && g.path === '/v1beta/interactions' && g.key === KEY && !/key=/i.test(g.query) && g.body.model === 'gemini-omni-1.2-flash', 'один запрос в Interactions API Google: модель gemini-omni-1.2-flash, ключ в заголовке, а не в адресе');
ok(img.mime_type === 'image/jpeg' && jpegSize(Buffer.from(img.data || '', 'base64')) === '720x1280' && /first frame/.test(txt) && /same face/.test(txt) && g.body.response_format.type === 'video' && g.body.response_format.duration === '4s' && g.body.response_format.resolution === '360p' && g.body.response_format.aspect_ratio === '9:16',
  'в Google ушли первый кадр 9:16 и задание (сохранить лицо, вещь и фон); ролик 4 секунды, 360p, вертикальный');
ok(g.body.store === false && g.body.background === false && g.body.stream === false && !('delivery' in g.body.response_format) && !gem.log.some((x) => x.get || x.file),
  'обычный ролик: ответ сразу в запросе, у Google запрос не хранится (store=false) — как советует Google');
v = await video();
ok(v && v.blob && v.w === 180 && /AI-видео · Gemini Omni Flash · 4 с/.test(await text()) && !hf.joins.length, 'ролик от Gemini открыт в плеере, на Hugging Face ничего не отправлялось');
await p.screenshot({ path: `${OUT}/05-gemini.png` });

console.log('\n▸ Максимум: 1080p и 8 секунд');
setHf(); setGem('ok');
await p.click(`${box} .ai-video-res label:has(input[value="1080p"])`);
await p.click(`${box} .ai-video-len label:has(input[value="8"])`);
await p.waitForFunction(() => /8 секунд в 1080p: около \$0\.83/.test(document.querySelector('.cam-result .ai-video').textContent), null, { timeout: 3000 }).catch(() => {});
const max = await text();
ok(/Gemini Omni Flash снимет ролик 8 секунд в 1080p: около \$0\.83\./.test(max) && /360p · \$0\.18/.test(max) && /720p · \$0\.56/.test(max) && /1080p · \$0\.83/.test(max) && /Google увеличивает готовый ролик до 1080p/.test(max)
  && (await p.evaluate(() => `${localStorage.getItem('noir_video_res')} ${localStorage.getItem('noir_video_len')}`)) === '1080p 8',
  'под готовым роликом настройки можно поменять: 1080p и 8 секунд → цена пересчитана ($0.83), честно сказано про увеличение до 1080p');
await wait(400);
await p.screenshot({ path: `${OUT}/06-max.png` });
await p.click(`${box} .row-gap button:last-child`);
await waitState('done');
g = videos()[0] || { body: { input: [], response_format: {} } };
let frame = jpegSize(Buffer.from((g.body.input.find((x) => x.type === 'image') || {}).data || '', 'base64'));
let file = gem.log.find((x) => x.file) || {};
v = await video();
ok(videos().length === 1 && g.body.response_format.resolution === '1080p' && g.body.response_format.duration === '8s' && frame === '1080x1920', `ролик 1080p: 8 секунд, первый кадр ${frame} (а не 720×1280) — чтобы картинка не была мягкой`);
ok(g.body.response_format.delivery === 'uri' && g.body.store === true && g.body.background === false && file.key === KEY && !/key=/i.test(file.query) && !gem.log.some((x) => x.get) && v && v.blob && /AI-видео · Gemini Omni Flash · 8 с/.test(await text()),
  'большой ролик Google отдаёт ссылкой на файл (delivery=uri, store=true): файл скачан с ключом в заголовке и открыт');
setGem('nofile');
await p.click(`${box} .row-gap button:last-child`);
await waitState('done');
v = await video();
ok(videos().length === 1 && gem.log.filter((x) => x.file).length === 1 && gem.log.filter((x) => x.get === 'v1_big').length === 1 && v && v.blob && v.w === 180 && !hf.joins.length,
  'файл по ссылке не отдали (403) → тот же ролик взят из записи о генерации; второй раз генерация не запускалась и не оплачивалась');

console.log('\n▸ Google отвечает не так, как в примерах');
await p.click(`${box} .ai-video-res label:has(input[value="720p"])`);
await p.click(`${box} .ai-video-len label:has(input[value="4"])`);
setGem('pending');
await p.click(`${box} .row-gap button:last-child`);
await waitState('busy', 5000);
await wait(1500);
await p.screenshot({ path: `${OUT}/07-busy.png` });
await waitState('done', 30000);
v = await video();
ok(videos().length === 1 && gem.log.filter((x) => x.get === 'v1_wait').length === 2 && v && v.blob && !hf.joins.length, 'Google ответил раньше, чем ролик готов (in_progress) → сайт дождался ту же запись, а не запускал новую генерацию');
setGem('strict');
await p.click(`${box} .row-gap button:last-child`);
await waitState('done');
const two = videos();
v = await video();
ok(two.length === 2 && two[0].body.store === false && !('store' in two[1].body) && !('background' in two[1].body) && !('stream' in two[1].body) && two[1].body.response_format.resolution === '720p' && v && v.blob && !hf.joins.length,
  'Google отклонил дополнительные настройки (400, до генерации) → тот же запрос ушёл без них, ролик получен');

console.log('\n▸ Gemini не сработал → бесплатная нейросеть');
setHf(); setGem('billing');
await p.click(`${box} .row-gap button:last-child`);
await waitState('done');
ok(videos().length === 1 && hf.joins.length === 1 && /AI-видео · Wan 2\.2/.test(await text()) && /Gemini не сработал \(нет денег на счёте или не включена оплата\) — ролик сняла бесплатная нейросеть/.test(await text()),
  'на счёте Google нет денег (402) → один запрос в Google (повтор деньги не вернёт), ролик сняла бесплатная Wan 2.2, причина названа под роликом');
setHf({ [WAN1]: 'quota' }); setGem('novideo');
await p.click(`${box} .row-gap button:last-child`);
await waitState('error');
const both = await text();
ok(/Дневной лимит бесплатной нейросети исчерпан/.test(both) && /Gemini тоже не сработал: Google не вернул видео/.test(both) && /recognizable people/.test(await text(`${box} details`)),
  'Google не вернул ролик, а бесплатный лимит исчерпан → названы обе причины, ответ Google — в подробностях');
setHf(); setGem('uri');
await p.click(`${box} [data-video-make]`);
await waitState('done');
v = await video();
file = gem.log.find((x) => x.file) || {};
ok(v && v.blob && v.w === 180 && file.key === KEY && !/key=/i.test(file.query), 'Google сам отдал не ролик, а ссылку на файл (хотя её не просили) → файл скачан с ключом в заголовке и открыт');

console.log('\n▸ Ключ и ошибки');
await setKey('');
await p.waitForFunction(() => /Бесплатно: нейросеть Wan/.test(document.querySelector('.cam-result .ai-video').textContent) || document.querySelector('.cam-result .ai-video video'), null, { timeout: 5000 });
ok(!leaks.length, leaks.length ? `ключ ушёл не туда: ${leaks.join(', ')}` : 'ключ Gemini уходил только в Google и только в заголовке');
ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ').slice(0, 300)}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
