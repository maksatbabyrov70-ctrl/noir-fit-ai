// Что получает нейросеть вместо «вещи»: вырезка с фото на витрине (где вещь на модели).
// Сеть не нужна: фото витрины — синтетическое, нейросети позы и сегментации подменены заглушками,
// Hugging Face — заглушкой протокола Gradio.
// Проверяем: остаётся только верх (брюки и кожа убраны), низ находится по смене цвета, рука поперёк
// корпуса закрашивается тканью, вырез у шеи остаётся, при неудаче берётся рисунок — и всё это подписано.
// Запуск: node scripts/build-demo.mjs && node tests/garment-cut.mjs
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
const OUT = process.env.SHOTS || '/tmp/cut';
fs.mkdirSync(OUT, { recursive: true });
const RESULT = fs.readFileSync(path.resolve('tests/fixtures/vton-result.jpg'));
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  // модель на фото витрины (900×1200): плечи на 30% высоты, бёдра на 62%
  const SHOP = vis([[0, 0.5, 0.17], [11, 0.66, 0.30], [12, 0.34, 0.30], [13, 0.70, 0.47], [14, 0.30, 0.47], [15, 0.76, 0.63], [16, 0.24, 0.63], [23, 0.60, 0.62], [24, 0.40, 0.62]]);
  // покупатель на своём фото (768×1024)
  const ME = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [23, 0.60, 0.64], [24, 0.40, 0.64]]);
  window.__poseCalls = { shop: 0, me: 0 };
  window.__NOIR_TEST_LANDMARKER = {
    detectForVideo(frame) {
      const shop = (frame.width || frame.videoWidth) === 900;
      window.__poseCalls[shop ? 'shop' : 'me']++;
      return { landmarks: [shop ? SHOP : ME], segmentationMasks: [] };
    },
  };
  // сегментация по цвету: синий, жёлтый и тёмно-серый — одежда (4), телесный — кожа (2)
  window.__segOff = false;
  const classify = (canvas) => {
    const w = canvas.width || canvas.videoWidth, h = canvas.height || canvas.videoHeight;
    const arr = new Uint8Array(w * h);
    if (!window.__segOff) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data;
      for (let i = 0; i < w * h; i++) {
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        if ((b > 150 && r < 110) || (r > 200 && g > 170 && b < 90) || (Math.abs(r - 70) < 20 && Math.abs(g - 70) < 20 && Math.abs(b - 78) < 20)) arr[i] = 4;
        else if (r > 180 && g > 110 && g < 200 && b > 70 && b < 160) arr[i] = 2;
      }
    }
    return { categoryMask: { width: w, height: h, getAsUint8Array: () => arr, close() {} } };
  };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = classify(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = classify(c); if (cb) cb(r); return r; } };
  // своё фото покупателя
  window.__makePhoto = () => {
    const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = 'rgb(28,28,31)'; x.fillRect(0, 0, 768, 1024);
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 66, 0, 7); x.fill(); x.fillRect(356, 250, 56, 90);
    x.fillStyle = 'rgb(125,125,128)'; x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    return c.toDataURL('image/png');
  };
  // фото витрины: модель в синем худи. pants — цвет брюк, arm — рука поперёк корпуса
  window.__makeShop = ({ pants = '#46464e', arm = false } = {}) => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const x = c.getContext('2d');
    x.fillStyle = '#dcdcdc'; x.fillRect(0, 0, 900, 1200);
    x.fillStyle = pants; x.fillRect(290, 790, 320, 410); // брюки
    x.fillStyle = '#2850c8'; // худи: корпус до y=800 и рукава
    x.beginPath(); x.moveTo(250, 335); x.lineTo(650, 335); x.lineTo(625, 800); x.lineTo(275, 800); x.closePath(); x.fill();
    x.strokeStyle = '#2850c8'; x.lineCap = 'round'; x.lineWidth = 92;
    x.beginPath(); x.moveTo(290, 385); x.lineTo(215, 750); x.stroke();
    x.beginPath(); x.moveTo(610, 385); x.lineTo(685, 750); x.stroke();
    x.fillStyle = '#e2b48c'; // голова, шея и вырез
    x.beginPath(); x.arc(450, 205, 72, 0, 7); x.fill(); x.fillRect(418, 255, 64, 90);
    x.beginPath(); x.ellipse(450, 338, 52, 44, 0, 0, 7); x.fill();
    x.beginPath(); x.arc(205, 800, 30, 0, 7); x.fill(); x.beginPath(); x.arc(695, 800, 30, 0, 7); x.fill(); // кисти
    x.fillStyle = '#ffdd00'; x.fillRect(505, 450, 84, 60); // «логотип»
    if (arm) { x.strokeStyle = '#e2b48c'; x.lineWidth = 62; x.lineCap = 'butt'; x.beginPath(); x.moveTo(120, 600); x.lineTo(780, 560); x.stroke(); }
    return c.toDataURL('image/png');
  };
};

// что на листе, который уйдёт в нейросеть
const analyse = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth, h = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, w, h).data;
    let blue = 0, yellow = 0, grey = 0, skin = 0, white = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      if (b > 140 && r < 120 && g < 150) { blue++; const px = i % w, py = (i - px) / w; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
      else if (r > 195 && g > 165 && b < 100) yellow++;
      else if (Math.abs(r - 70) < 22 && Math.abs(g - 70) < 22 && Math.abs(b - 78) < 22) grey++;
      else if (r > 185 && g > 135 && g < 205 && b > 95 && b < 170 && r - b > 40) skin++;
      else if (r > 244 && g > 244 && b > 244) white++;
    }
    const at = (px, py) => { const i = (Math.round(py) * w + Math.round(px)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const n = w * h, cx = (x0 + x1) / 2, bh = y1 - y0;
    const isWhite = (p) => p[0] > 240 && p[1] > 240 && p[2] > 240, isBlue = (p) => p[2] > 140 && p[0] < 120;
    resolve({
      w, h, blue: blue / n, yellow: yellow / n, grey: grey / n, skin: skin / n, white: white / n,
      corners: [at(3, 3), at(w - 4, 3), at(3, h - 4), at(w - 4, h - 4)].every(isWhite),
      neck: isWhite(at(cx, y0 + bh * 0.03)), // вырез у шеи остался вырезом
      belly: isBlue(at(cx, y0 + bh * 0.5)), // середина корпуса — ткань
      fill: (x1 - x0) / w, tall: bh / h,
    });
  };
  img.src = src;
});

// Hugging Face: IDM-VTON по протоколу Gradio (запоминаем, сколько файлов пришло)
const lite = { log: [] };
async function hfSpace(route) {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { 'access-control-allow-origin': '*' };
  const json = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: cors, body: JSON.stringify(o) }).catch(() => {});
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' }, body: 'OK' });
  const p = u.pathname;
  if (p === '/config') return json({ version: '4.24.0', protocol: 'sse_v3', root: `https://${u.host}`, dependencies: [{ api_name: 'a' }, { api_name: 'b' }, { api_name: 'tryon', targets: [[25, 'click']] }] });
  if (p === '/upload') {
    const n = (req.postDataBuffer() || Buffer.alloc(0)).toString('latin1').split('name="files"').length - 1;
    return json(Array.from({ length: n }, (_, i) => `/tmp/gradio/f${i}.jpg`));
  }
  if (p === '/queue/join') { lite.log.push(JSON.parse(req.postData() || '{}')); return json({ event_id: 'ev' }); }
  if (p === '/queue/data') {
    await wait(300);
    const msgs = [{ msg: 'process_starts', event_id: 'ev' }, { msg: 'process_completed', event_id: 'ev', success: true, output: { data: [{ path: '/tmp/gradio/r.jpg', url: `https://${u.host}/file=/tmp/gradio/r.jpg` }] } }];
    return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: cors, body: msgs.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') }).catch(() => {});
  }
  if (p.startsWith('/file=')) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: RESULT });
  return route.fulfill({ status: 404, headers: cors, body: 'nf' });
}

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
await ctx.route(/https:\/\/huggingface\.co\/api\/spaces\/.*\/runtime/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stage: 'RUNNING' }) }));
await ctx.route(/^https:\/\/[a-z0-9-]+\.hf\.space\//, hfSpace);
// фото с витрины: синтетическая картинка нужного варианта
const shop = { body: null, hits: [], fail: false };
await ctx.route(/^https:\/\/images\.pexels\.com\//, (r) => {
  shop.hits.push(r.request().url());
  return shop.fail || !shop.body ? r.abort('failed') : r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: shop.body });
});
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
if (process.env.DEBUG) p.on('console', (m) => console.log('CONSOLE', m.text().slice(0, 300)));

const makeShop = async (opts) => { shop.body = Buffer.from((await p.evaluate((o) => window.__makeShop(o), opts)).split(',')[1], 'base64'); };
const openPhoto = async (slug) => {
  await p.goto('about:blank');
  await p.goto(PAGE + '#/product/' + slug);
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
  await p.waitForSelector('.ai-feed img.ai-feed-img', { timeout: 20000 });
};
const feed = async () => ({ kind: await p.getAttribute('.ai-feed img', 'data-kind'), text: (await p.textContent('.ai-feed')).replace(/\s+/g, ' ').trim(), a: await p.evaluate(analyse, await p.getAttribute('.ai-feed img', 'src')) });
const pct = (v) => `${(v * 100).toFixed(1)}%`;

console.log('\n▸ Худи на модели, брюки другого цвета → на лист попадает только худи');
await p.goto(PAGE);
await makeShop({});
await openPhoto('tommy-hilfiger-logo-fleece-drawstring-hoody');
let f = await feed();
await p.locator('.ai-feed').screenshot({ path: `${OUT}/01-feed.png` });
fs.writeFileSync(`${OUT}/01-garment.jpg`, Buffer.from((await p.getAttribute('.ai-feed img', 'src')).split(',')[1], 'base64'));
ok(shop.hits.some((u) => /[?&]w=1280/.test(u)), 'для вырезки фото витрины запрошено крупнее, чем в карточке (w=1280)');
ok(f.kind === 'catalog' && /вырезана с фото товара/.test(f.text), `подпись: «${f.text}»`);
ok(f.a.w === 768 && f.a.h === 1024 && f.a.corners && f.a.white > 0.3, `лист 768×1024 на белом фоне (белого ${pct(f.a.white)})`);
ok(f.a.blue > 0.2 && f.a.yellow > 0.004 && f.a.belly, `вещь на месте: ткань ${pct(f.a.blue)}, логотип ${pct(f.a.yellow)}`);
ok(f.a.grey < 0.004, `брюк нет: низ найден по смене цвета (тёмно-серого ${pct(f.a.grey)})`);
ok(f.a.skin < 0.004 && f.a.neck, `кожи нет (${pct(f.a.skin)}), вырез у шеи остался вырезом`);
ok(f.a.fill > 0.6 && f.a.tall > 0.5, `вещь занимает лист: ${pct(f.a.fill)} ширины, ${pct(f.a.tall)} высоты`);

console.log('\n▸ Генерация: в нейросеть уходит эта вырезка');
lite.log = [];
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 20000 });
const join = lite.log[0];
ok(join && join.data && join.data.length === 7 && typeof join.data[2] === 'string' && /black hoodie/.test(join.data[2]) && !/Tommy/i.test(join.data[2]), `описание вещи для IDM-VTON — цвет и тип, без бренда: «${join && join.data && join.data[2]}»`);
ok(/Вещь взята с фото товара на витрине/.test(await p.textContent('.cam-result .res-meta')), 'у результата подписано: вещь взята с фото товара');
ok(await p.evaluate(() => window.__poseCalls.shop) === 1, 'вырезка посчитана один раз и взята из памяти при генерации');
await p.click('.cam-result .cam-btn');

console.log('\n▸ Брюки того же цвета и рука поперёк корпуса');
await makeShop({ pants: '#2850c8', arm: true });
await openPhoto('tommy-hilfiger-logo-embroidery-fleece-drawstring-hoody');
f = await feed();
fs.writeFileSync(`${OUT}/02-garment.jpg`, Buffer.from((await p.getAttribute('.ai-feed img', 'src')).split(',')[1], 'base64'));
ok(f.kind === 'catalog' && f.a.blue > 0.2, `вещь вырезана (ткань ${pct(f.a.blue)})`);
ok(f.a.skin < 0.006 && f.a.belly, `рука поперёк корпуса закрашена тканью (кожи ${pct(f.a.skin)})`);
ok(f.a.neck, 'вырез у шеи не закрашен');
ok(f.a.tall < 0.82, `цвет не меняется → низ по линии бёдер, брюки целиком не попали (высота вещи ${pct(f.a.tall)} листа)`);

console.log('\n▸ Вещь не распознана или фото не загрузилось → рисунок, и это подписано');
await p.evaluate(() => { window.__segOff = true; });
await ctx.addInitScript(() => { window.__segOff = true; });
await makeShop({});
await openPhoto('tommy-hilfiger-logo-fleece-quarter-zip-sweatshirt');
f = await feed();
ok(f.kind === 'drawing' && /рисунок вещи/.test(f.text) && f.a.corners, `одежда на фото не найдена → «${f.text}»`);
await p.click('.pp-step .btn-ai');
await p.waitForSelector('.cam-result .compare', { timeout: 20000 });
ok(/ушёл её рисунок/.test(await p.textContent('.cam-result .res-meta')), 'у результата подписано: ушёл рисунок вещи');
await p.click('.cam-result .cam-btn');
shop.fail = true;
await openPhoto('tommy-hilfiger-logo-zip-thru-terry-sweatshirt');
f = await feed();
ok(f.kind === 'drawing', 'фото витрины не загрузилось → рисунок');

ok(!errors.length, `без ошибок JavaScript${errors.length ? ': ' + errors[0] : ''}`);
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
