// Регрессия «чёрных контуров»: синтетическое фото — тёмная стена, тёмные волосы на плечах, серый свитер.
// Предпросмотр по фото (fitOnPhoto) перекрашивает свитер в светлую вещь; край вещи и плечи не должны темнеть,
// а фон вокруг фигуры — меняться. Нейросети позы и одежды подменены заглушками (без сети).
// Запуск: node scripts/build-demo.mjs && node tests/halo.mjs
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs';
const require = createRequire(import.meta.url);
import { execSync } from 'child_process';
let pw;
for (const p of [undefined, '/opt/npm-tools/node_modules', (() => { try { return execSync('npm root -g').toString().trim(); } catch { return ''; } })()]) {
  try { pw = p ? require(require.resolve('playwright', { paths: [p] })) : require('playwright'); break; } catch { /* next */ }
}
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗', msg); } };
const PAGE = 'file://' + path.resolve('docs/index.html');
const OUT = process.env.SHOTS || '/tmp/halo'; fs.mkdirSync(OUT, { recursive: true });

const FAKES = () => {
  const vis = (pts) => { const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.02 })); for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }; return lm; };
  const POSE = vis([[0, 0.5, 0.195], [7, 0.56, 0.19], [8, 0.44, 0.19], [11, 0.70, 0.322], [12, 0.30, 0.322], [13, 0.74, 0.508], [14, 0.26, 0.508], [15, 0.753, 0.664], [16, 0.247, 0.664], [19, 0.76, 0.69], [20, 0.24, 0.69], [23, 0.60, 0.64], [24, 0.40, 0.64], [25, 0.6, 0.8], [26, 0.4, 0.8], [27, 0.6, 0.95], [28, 0.4, 0.95]]);
  // поза + маска человека (уверенность) — как у MediaPipe
  const personMask = (frame) => {
    const w = frame.width || frame.videoWidth, h = frame.height || frame.videoHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(frame, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; const f = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; f[i] = (r === 28 && g === 28 && b === 31) ? 0.02 : 0.97; }
    return { width: w, height: h, getAsFloat32Array: () => f, close() {} };
  };
  window.__NOIR_TEST_LANDMARKER = { detectForVideo(frame) { return { landmarks: [POSE], segmentationMasks: [personMask(frame)] }; } };
  const classify = (canvas) => {
    const w = canvas.width || canvas.videoWidth, h = canvas.height || canvas.videoHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, arr = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      if (Math.abs(r - 125) < 30 && Math.abs(g - 125) < 30 && Math.abs(b - 128) < 30) arr[i] = 4; // свитер
      else if (Math.abs(r - 60) < 16 && Math.abs(g - 64) < 16 && Math.abs(b - 90) < 16) arr[i] = 4; // брюки
      else if (r > 180 && g > 110 && g < 200 && b > 70 && b < 160) arr[i] = 2; // кожа
      else if (r < 30 && g < 30 && b < 30 && !(r === 28 && g === 28)) arr[i] = 1; // волосы
    }
    return { categoryMask: { width: w, height: h, getAsUint8Array: () => arr, close() {} } };
  };
  window.__NOIR_TEST_SEGMENTER = { segment(c, cb) { const r = classify(c); if (cb) cb(r); return r; }, segmentForVideo(c, ts, cb) { const r = classify(c); if (cb) cb(r); return r; } };
  // синтетическое фото: тёмная стена, тёмные волосы на плечах, серый свитер
  window.__makePhoto = () => {
    const W = 768, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.fillStyle = 'rgb(28,28,31)'; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgb(60,64,90)'; x.fillRect(290, 650, 190, 374); // брюки
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(384, 200, 66, 0, 7); x.fill(); x.fillRect(356, 250, 56, 90); // голова и шея
    x.fillStyle = 'rgb(125,125,128)'; // свитер
    x.beginPath(); x.moveTo(225, 330); x.lineTo(543, 330); x.lineTo(523, 700); x.lineTo(245, 700); x.closePath(); x.fill();
    x.strokeStyle = 'rgb(125,125,128)'; x.lineCap = 'round'; x.lineWidth = 70;
    x.beginPath(); x.moveTo(250, 350); x.lineTo(200, 520); x.lineTo(190, 680); x.stroke();
    x.beginPath(); x.moveTo(518, 350); x.lineTo(568, 520); x.lineTo(578, 680); x.stroke();
    x.fillStyle = '#e2b48c'; x.beginPath(); x.arc(188, 715, 26, 0, 7); x.fill(); x.beginPath(); x.arc(580, 715, 26, 0, 7); x.fill();
    // волосы: шапка и пряди до плеч поверх свитера
    x.fillStyle = 'rgb(16,15,18)'; x.beginPath(); x.ellipse(384, 175, 78, 70, 0, Math.PI, 0); x.fill();
    x.fillRect(300, 170, 34, 230); x.fillRect(434, 170, 34, 230);
    // складки на свитере (тень)
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(360, 420, 14, 240); x.fillRect(450, 470, 10, 200);
    return c.toDataURL('image/png');
  };
};
const browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
console.log('\n▸ Предпросмотр по фото: без тёмной каймы');
for (const SLUG of ['zara-soft-knit-sweater', 'uniqlo-u-crew-neck-t-shirt']) {
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'ru-RU', permissions: ['camera'] });
await ctx.addInitScript(FAKES);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await p.goto(PAGE + '#/product/' + SLUG);
await p.waitForSelector('.pinfo h1');
await p.click('.pinfo .btn-ai');
await p.waitForSelector('.cam-top .mode-switch', { timeout: 15000 });
await p.click('.cam-top .mode-switch button:last-child');
await p.waitForSelector('.photo-upload', { timeout: 10000 });
// загрузка фото через input
await p.evaluate(async () => {
  const url = window.__makePhoto(); const b = await (await fetch(url)).blob();
  const f = new File([b], 'me.png', { type: 'image/png' }); const dt = new DataTransfer(); dt.items.add(f);
  const inp = document.querySelectorAll('.photo-upload input[type=file]')[1]; inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
});
await p.waitForSelector('.photo-fitted', { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(500);
const res = await p.evaluate(async () => {
  const el = document.querySelector('.photo-fitted'); if (!el) return { err: 'no fitted', text: document.body.innerText.slice(0, 400) };
  const img = new Image(); img.src = el.src; await img.decode();
  const ref = new Image(); ref.src = window.__makePhoto(); await ref.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const rd = (im) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
  const o = rd(img), s = rd(ref);
  // маска свитера на исходнике
  // корпус вещи (многоугольник со снимка) без волос: рукава у футболки по замыслу остаются своими
  const pc = document.createElement('canvas'); pc.width = W; pc.height = H; const px = pc.getContext('2d', { willReadFrequently: true });
  px.fillStyle = '#fff'; px.beginPath(); px.moveTo(225, 330); px.lineTo(543, 330); px.lineTo(523, 700); px.lineTo(245, 700); px.closePath(); px.fill();
  // рукава человека (у футболки они остаются своими) из замера исключаем
  px.globalCompositeOperation = 'destination-out'; px.strokeStyle = '#000'; px.lineCap = 'round'; px.lineWidth = 74;
  px.beginPath(); px.moveTo(250, 350); px.lineTo(200, 520); px.lineTo(190, 680); px.stroke();
  px.beginPath(); px.moveTo(518, 350); px.lineTo(568, 520); px.lineTo(578, 680); px.stroke();
  px.globalCompositeOperation = 'source-over';
  const pd = px.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const r = s[i * 4], g = s[i * 4 + 1], b = s[i * 4 + 2]; const hair = r < 30 && g < 30 && b < 30 && !(r === 28 && g === 28); if (pd[i * 4 + 3] > 200 && !hair && i < W * 640) m[i] = 1; } // низ вещи не меряем: под короткой вещью видна своя
  // расстояние до края (эрозия)
  const dist = new Uint8Array(W * H); let cur = m.slice();
  for (let k = 1; k <= 30; k++) { const nx = new Uint8Array(W * H); for (let y = 1; y < H - 1; y++) for (let x2 = 1; x2 < W - 1; x2++) { const i = y * W + x2; if (cur[i] && cur[i - 1] && cur[i + 1] && cur[i - W] && cur[i + W]) nx[i] = 1; else if (cur[i] && !dist[i]) dist[i] = k; } cur = nx; }
  for (let i = 0; i < W * H; i++) if (cur[i] && !dist[i]) dist[i] = 31;
  const L = (i) => (0.299 * o[i * 4] + 0.587 * o[i * 4 + 1] + 0.114 * o[i * 4 + 2]) / 255;
  let eS = 0, eN = 0, iS = 0, iN = 0, black = 0, tot = 0, shS = 0, shN = 0;
  for (let i = 0; i < W * H; i++) {
    if (!m[i]) continue; tot++;
    const l = L(i); if (l < 0.25) black++;
    if (dist[i] <= 6) { eS += l; eN++; } else if (dist[i] > 20) { iS += l; iN++; }
    const y = Math.floor(i / W), x2 = i % W; if (y > 330 && y < 420 && ((x2 > 225 && x2 < 300) || (x2 > 468 && x2 < 543))) { shS += l; shN++; }
  }
  // за пределами фигуры (фон) — ничего не должно появиться
  let bgChanged = 0, bgN = 0;
  for (let i = 0; i < W * H; i++) { const r = s[i * 4], g = s[i * 4 + 1]; if (r === 28 && g === 28) { bgN++; const dd = Math.abs(o[i * 4] - 28) + Math.abs(o[i * 4 + 1] - 28) + Math.abs(o[i * 4 + 2] - 31); if (dd > 40) bgChanged++; } }
  return { W, H, edge: eS / eN, inner: iS / iN, ratio: (eS / eN) / (iS / iN), black: black / tot, shoulders: shS / shN, bgChanged: bgChanged / bgN };
});
if (res.err) { ok(false, `${SLUG}: ${res.err}`); } else {
  ok(res.ratio > 0.82, `${SLUG}: край вещи не темнее середины больше чем на 18% (было 25–31%): ${res.ratio.toFixed(2)}`);
  ok(res.shoulders > 0.8, `${SLUG}: плечи рядом с тёмными волосами светлые (${res.shoulders.toFixed(2)})`);
  ok(res.black === 0 && res.bgChanged < 0.01, `${SLUG}: нет чёрных пикселей на вещи, фон вокруг фигуры не тронут (${(res.bgChanged * 100).toFixed(2)}%)`);
}
const el = await p.$('.photo-fitted'); if (el) { const src = await el.getAttribute('src'); fs.writeFileSync(`${OUT}/${SLUG}.jpg`, Buffer.from(src.split(',')[1], 'base64')); }
const jsErr = errs.filter((e) => !/ERR_|Failed to load resource/.test(e));
ok(!jsErr.length, jsErr.length ? `${SLUG}: ошибки JS: ${jsErr.slice(0, 3).join(' | ')}` : `${SLUG}: ошибок JS нет`);
await ctx.close();
}
await browser.close();
console.log(`\nИтог: ${passed} ✓, ${failed} ✗`);
process.exit(failed ? 1 : 0);
