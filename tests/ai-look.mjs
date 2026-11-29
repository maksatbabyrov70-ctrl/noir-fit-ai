// Проверка бесплатного «AI-образа» без сети: нейросети (поза, одежда, генерация) подменены заглушками.
// «AI-снимок» — синтетический: синяя кофта с жёлтой меткой на левой стороне груди.
// Проверяем: вещь появляется в камере, следует за сдвигом тела, рукав уходит вместе с поднятой рукой,
// зеркальная камера не переворачивает вещь, «Снять» убирает образ.
// Запуск: node scripts/build-demo.mjs && node tests/ai-look.mjs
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
const OUT = process.env.SHOTS || '/tmp/look';
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  // поза на «AI-снимке» (снимок перевёрнут обратно в ориентацию камеры: левое плечо справа)
  const AI_POSE = vis([[0, 0.5, 0.195], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [19, 0.76, 0.69], [20, 0.24, 0.69], [23, 0.60, 0.64], [24, 0.40, 0.64]]);
  window.__livePose = { dx: 0, raise: false };
  const live = () => {
    const { dx, raise } = window.__livePose;
    const pts = [[0, 0.5, 0.2], [11, 0.58, 0.40], [12, 0.42, 0.40], [14, 0.39, 0.62], [16, 0.385, 0.80], [20, 0.38, 0.84], [23, 0.555, 0.78], [24, 0.445, 0.78]];
    if (raise) pts.push([13, 0.66, 0.28], [15, 0.70, 0.13], [19, 0.705, 0.10]); else pts.push([13, 0.61, 0.62], [15, 0.615, 0.80], [19, 0.62, 0.84]);
    return vis(pts.map(([i, x, y]) => [i, x + dx, y]));
  };
  window.__NOIR_TEST_LANDMARKER = {
    detectForVideo(frame) { return { landmarks: [frame.height > frame.width ? AI_POSE : live()], segmentationMasks: [] }; },
  };
  const classify = (canvas) => {
    const w = canvas.width || canvas.videoWidth, h = canvas.height || canvas.videoHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, arr = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      if ((b > 150 && r < 110) || (r > 200 && g > 170 && b < 90) || (Math.abs(r - 70) < 20 && Math.abs(g - 70) < 20 && Math.abs(b - 76) < 20)) arr[i] = 4;
      else if (r > 180 && g > 110 && g < 200 && b > 70 && b < 160) arr[i] = 2;
    }
    return { categoryMask: { width: w, height: h, getAsUint8Array: () => arr, close() {} } };
  };
  window.__NOIR_TEST_SEGMENTER = {
    segment(canvas, cb) { const r = classify(canvas); if (cb) cb(r); return r; },
    segmentForVideo(canvas, ts, cb) { const r = classify(canvas); if (cb) cb(r); return r; },
  };
  // «AI-снимок» как его вернула бы нейросеть (зеркальный, как кадр фронтальной камеры)
  window.__makeAiImage = () => {
    const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 768, 1024);
    x.fillStyle = '#464650'; x.fillRect(270, 640, 228, 384); // брюки
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 70, 0, 7); x.fill(); x.fillRect(354, 250, 60, 90);
    x.fillStyle = '#2850c8';
    x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    x.strokeStyle = '#2850c8'; x.lineCap = 'round'; x.lineWidth = 70;
    x.beginPath(); x.moveTo(250, 350); x.lineTo(200, 520); x.lineTo(190, 680); x.stroke();
    x.beginPath(); x.moveTo(518, 350); x.lineTo(568, 520); x.lineTo(578, 680); x.stroke();
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(188, 715, 26, 0, 7); x.fill(); x.beginPath(); x.arc(580, 715, 26, 0, 7); x.fill();
    x.fillStyle = '#ffdd00'; x.fillRect(285, 410, 70, 50); // метка: левая сторона груди (на зеркальном снимке — слева)
    return c.toDataURL('image/png');
  };
  window.__NOIR_TEST_VTON = async ({ personSrc, onStatus }) => {
    onStatus({ stage: 'generating', model: 'TEST' });
    await new Promise((r) => setTimeout(r, 400));
    return { image: window.__makeAiImage(), before: personSrc, model: 'TEST', remote: false };
  };
};

// анализ холста камеры: жёлтая метка и синие пиксели
const probe = () => {
  const c = document.querySelector('.tow-canvas') || document.querySelector('.cam-canvas');
  const v = document.querySelector('.cam-video');
  const x = c.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = c;
  const d = x.getImageData(0, 0, w, h).data;
  let yx = 0, yy = 0, yn = 0, bn = 0;
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (r > 200 && g > 170 && b < 90) { yx += i % w; yy += Math.floor(i / w); yn++; }
    if (b > 150 && r < 110 && g < 140) bn++;
  }
  const vw = v.videoWidth, vh = v.videoHeight, s = Math.max(w / vw, h / vh), dx = (w - vw * s) / 2, dy = (h - vh * s) / 2;
  const scr = (px, py) => ({ x: w - (dx + px * vw * s), y: dy + py * vh * s });
  const blueAt = (p, r) => { let n = 0, t = 0; for (let yy2 = Math.round(p.y - r); yy2 <= p.y + r; yy2 += 2) for (let xx = Math.round(p.x - r); xx <= p.x + r; xx += 2) { if (xx < 0 || yy2 < 0 || xx >= w || yy2 >= h) continue; const i = (yy2 * w + xx) * 4; t++; if (d[i + 2] > 150 && d[i] < 110 && d[i + 1] < 140) n++; } return t ? n / t : 0; };
  return { yn, yc: yn ? { x: yx / yn, y: yy / yn } : null, bn, w, h, scr: { lSh: scr(0.58, 0.40), rSh: scr(0.42, 0.40), mid: scr(0.5, 0.5) }, unit: vw * s, raisedArm: blueAt(scr(0.68, 0.21), 10), hangArm: blueAt(scr(0.613, 0.71), 10) };
};

const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];

console.log('\n▸ Компьютер: «AI Live» без ключа → бесплатный AI-образ');
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
await p.goto(PAGE + '#/product/nike-sportswear-club-fleece-full-zip-hoodie');
await p.waitForSelector('.pinfo h1');
await p.click('.pinfo .btn-ai');
await p.waitForSelector('.tow-live', { timeout: 10000 });
await p.waitForTimeout(800);
await p.click('.tow-live');
await p.waitForSelector('.live-settings .live-mode', { timeout: 5000 });
await p.waitForTimeout(600);
await p.screenshot({ path: `${OUT}/00-modes.png` });
ok((await p.textContent('.live-settings')).includes('Бесплатно') && (await p.textContent('.live-settings')).includes('Decart'), 'без ключа «AI Live» предлагает выбор: бесплатный AI-образ или Decart');
await p.click('.live-mode .btn');
await p.waitForSelector('.ai-progress', { timeout: 5000 });
ok((await p.textContent('.ai-progress')).includes('двигаться вместе с вами'), 'идёт генерация, экран объясняет, что будет дальше');
await p.waitForSelector('.look-bar', { timeout: 15000 });
ok((await p.textContent('.look-bar')).includes('AI-образ'), 'AI-образ включён (строка статуса)');
await p.waitForTimeout(900);
let a = await p.evaluate(probe);
await p.locator('.tow-body').screenshot({ path: `${OUT}/01-look.png` });
ok(a.yn > 150 && a.bn > 3000, `нарисованная вещь в камере (синих пикселей ${a.bn}, метка ${a.yn})`);
const chestMid = (a.scr.lSh.x + a.scr.rSh.x) / 2;
ok(a.yc && a.yc.x < chestMid && a.yc.y > a.scr.lSh.y, `метка на левой стороне груди, как в зеркале (x ${Math.round(a.yc?.x)} < ${Math.round(chestMid)})`);

await p.evaluate(() => { window.__livePose.dx = 0.06; });
await p.waitForTimeout(700);
const b = await p.evaluate(probe);
const shift = a.yc && b.yc ? b.yc.x - a.yc.x : 0;
ok(Math.abs(shift + 0.06 * a.unit) < 0.03 * a.unit, `вещь следует за телом: сдвиг ${Math.round(shift)}px (ожидалось ${Math.round(-0.06 * a.unit)}px)`);

await p.evaluate(() => { window.__livePose.dx = 0; window.__livePose.raise = true; });
await p.waitForTimeout(700);
const c = await p.evaluate(probe);
await p.locator('.tow-body').screenshot({ path: `${OUT}/02-arm-up.png` });
ok(c.raisedArm > 0.4 && c.raisedArm > a.raisedArm + 0.3, `рукав поднялся вместе с рукой (покрытие ${c.raisedArm.toFixed(2)}, было ${a.raisedArm.toFixed(2)})`);
ok(c.hangArm < a.hangArm - 0.2, `на месте опущенной руки рукава больше нет (${a.hangArm.toFixed(2)} → ${c.hangArm.toFixed(2)})`);

await p.click('.look-bar .look-x');
await p.waitForTimeout(500);
const e = await p.evaluate(probe);
ok(!(await p.locator('.look-bar').count()) && e.yn < 20 && (await p.locator('.tow-live').count()) === 1, '«Снять» убирает образ, кнопка AI Live вернулась');

// AI-фото → «Оживить в камере»
await p.evaluate(() => { window.__livePose.raise = false; });
await p.click('.tow-ai');
await p.waitForSelector('.tow-shot .look-animate', { timeout: 15000 });
await p.click('.tow-shot .look-animate');
await p.waitForSelector('.look-bar', { timeout: 10000 });
await p.waitForTimeout(800);
const f = await p.evaluate(probe);
ok(f.yn > 150, 'AI-фото можно «оживить в камере» одной кнопкой');

// смена вещи снимает образ
const dt = await p.evaluateHandle(() => { const x = new DataTransfer(); x.setData('application/x-noir-product', JSON.stringify({ slug: 'champion-reverse-weave-hoodie' })); return x; });
await p.dispatchEvent('.tow-body', 'drop', { dataTransfer: dt });
await p.waitForTimeout(800);
ok(!(await p.locator('.look-bar').count()), 'при смене вещи AI-образ снимается (он нарисован для прежней вещи)');

// из строки образа можно перейти к Decart
await p.click('.tow-live');
await p.click('.live-mode .btn');
await p.waitForSelector('.look-bar', { timeout: 15000 });
await p.click('.look-tip');
await p.waitForSelector('.live-settings input');
ok(true, '«Видео как в Anywear →» открывает подключение Decart');
await p.keyboard.press('Escape');

/* ---------- Телефон ---------- */
console.log('\n▸ Телефон: AI-образ в полноэкранной камере');
const ph = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await ph.addInitScript(FAKES);
const m = await ph.newPage(); m.on('pageerror', (er) => errors.push('phone ' + er.message));
await m.goto(PAGE + '#/product/nike-sportswear-club-fleece-full-zip-hoodie');
await m.waitForSelector('.pinfo h1');
await m.click('.pinfo .btn-ai');
await m.waitForSelector('.cam-pills .live-btn', { timeout: 10000 });
await m.waitForTimeout(800);
await m.click('.cam-pills .live-btn');
await m.click('.live-mode .btn');
await m.waitForSelector('.look-bar', { timeout: 15000 });
await m.waitForTimeout(900);
const g = await m.evaluate(probe);
ok(g.yn > 100 && !(await m.locator('.cam-status').count()) && !(await m.locator('.cam-toggles').count()), `на телефоне AI-образ в камере (метка ${g.yn}), статус и переключатели не мешают`);
await m.screenshot({ path: `${OUT}/03-phone.png` });

ok(!errors.length, errors.length ? `ошибки JS: ${errors.join(' | ')}` : 'ошибок JS нет');
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
