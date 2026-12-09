/**
 * NOIR FIT AI — движок AR-превью примерки.
 * Камера (getUserMedia) + MediaPipe Pose Landmarker (33 точки тела + маска фигуры) в браузере телефона.
 * Одежда (силуэт товара в точном цвете варианта) деформируется по плечам/бёдрам/коленям/стопам в реальном времени.
 *
 * Важно: это AR-наложение по позе, а НЕ генеративная ИИ-примерка. Фотореалистичный результат
 * даёт отдельный шаг «AI-примерка» (FASHN API на сервере).
 */

import { media } from './format.js';

const MP_VERSIONS = ['1.2.3', '0.10.14'];
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
// «full» точнее находит плечи и силуэт; на фото (один кадр) и на компьютере его скорость не важна
const MODEL_FULL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const phoneLike = () => { try { return matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); } catch { return true; } };
// Сегментация по классам: 0 фон, 1 волосы, 2 кожа тела, 3 лицо, 4 одежда, 5 аксессуары
const SEG_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const SEG = { skin: 2, clothes: 4 };

// На каком вычислителе (видеокарта или процессор) нейросеть позы на этом устройстве реально видит человека.
// Запоминаем только доказанное: основной вариант промолчал на том же кадре, где запасной нашёл позу (см. poseWatch).
const POSE_KEY = 'noir_pose_delegate';
const poseStored = () => { try { const v = localStorage.getItem(POSE_KEY); return v === 'CPU' || v === 'GPU' ? v : null; } catch { return null; } };
const poseStore = (v) => { try { localStorage.setItem(POSE_KEY, v); } catch { /* приватный режим */ } };
/** Первая найденная поза из ответа нейросети (в разных версиях MediaPipe поле называлось по-разному) */
const firstPose = (res) => { const a = res && (res.landmarks || res.poseLandmarks); return (a && a[0]) || null; };
const closeMasks = (res) => { try { ((res && res.segmentationMasks) || []).forEach((m) => m && m.close && m.close()); } catch { /* старый API */ } };
/** Метка времени кадра: у каждой нейросети она обязана расти от вызова к вызову */
const stamp = (lmk) => { const t = Math.max((lmk.noirTs || 0) + 1, performance.now()); try { lmk.noirTs = t; } catch { /* объект закрыт для записи */ } return t; };
// сколько ждать позу от одного варианта, прежде чем пробовать следующий
const POSE_PATIENCE = 5000;

/**
 * Ступени скорости живой примерки. Тяжёлых расчётов три: нейросеть позы (с чтением силуэта из видеокарты),
 * нейросеть одежды и карта света. Если делать всё в одном кадре, телефон не успевает за камерой, поэтому
 * на ступенях 1–3 они разнесены по разным кадрам, а между расчётами позы точки тела продолжают движение.
 *   pose  — поза считается в каждом N-м кадре;
 *   mask  — силуэт читается при каждом N-м расчёте позы;
 *   slots — чем заняты кадры между позами (по кругу): seg — нейросеть одежды, lum — карта света, rest — только рисование;
 *   scale — во сколько раз уменьшен расчёт вещи;
 *   reuse — в кадре с тяжёлым расчётом (поза, нейросеть одежды) вещь заново не рисуется: берётся её прошлый рисунок,
 *           сдвинутый вслед за плечами. Тогда каждый кадр укладывается в 33 мс, даже если экран обновляется 30 раз
 *           в секунду (режим энергосбережения) и «догнать» опоздание следующим тактом нельзя.
 * Картинка с камеры на всех ступенях остаётся в полной чёткости, а кадр для нейросети позы — одного размера:
 * её силуэт сглаживается по соседним кадрам, и менять размер на ходу нельзя.
 */
const PLAN = [
  { pose: 1, mask: 1, slots: [], scale: 1, segMin: 2 },
  { pose: 2, mask: 1, slots: ['seg', 'lum'], scale: 1, segMin: 2 },
  { pose: 2, mask: 2, slots: ['seg', 'lum', 'rest'], scale: 0.85, segMin: 3 },
  { pose: 3, mask: 2, slots: ['seg', 'rest', 'lum', 'rest'], scale: 0.7, segMin: 4 },
  { pose: 3, mask: 2, slots: ['seg', 'rest', 'lum', 'rest'], scale: 0.7, segMin: 4, reuse: true },
];
const TOP_LEVEL = PLAN.length - 1;
// ступень, на которой это устройство успевало за камерой в прошлый раз: с неё и начинаем
const LEVEL_KEY = 'noir_fit_level';
// null — об этом устройстве ещё ничего не известно (ступень 0 тоже запоминается: быстрому телефону незачем каждый раз разгоняться)
const levelStored = () => { try { const s = localStorage.getItem(LEVEL_KEY); const v = Number(s); return s !== null && s !== '' && Number.isInteger(v) && v >= 0 && v <= TOP_LEVEL ? v : null; } catch { return null; } };
const levelStore = (v) => { try { localStorage.setItem(LEVEL_KEY, String(v)); } catch { /* приватный режим */ } };
/**
 * С какой ступени начинает устройство, которое открыло примерку впервые. Телефону посадка «по фигуре» в одном кадре
 * обычно не по силам (выходит около 16 кадров в секунду из 30), а судят о сайте как раз по первым секундам.
 * Поэтому телефон и планшет сразу начинают со второй ступени; есть запас — регулятор сам поднимет качество.
 */
const levelDefault = () => { try { return window.matchMedia('(pointer: coarse)').matches ? 2 : 0; } catch { return 0; } };

// Индексы точек MediaPipe Pose
const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32 };

export const GROUP = {
  tshirt: 'top', longsleeve: 'top', shirt: 'top', hoodie: 'top', jacket: 'top', puffer: 'top',
  pants: 'pants', jeans: 'pants', shorts: 'shorts', skirt: 'skirt', dress: 'dress',
  sneakers: 'shoes', boots: 'shoes', cap: 'cap', bag: 'bag', backpack: 'bag',
};

// Опорные точки на изображении изделия (viewBox 400×500)
const ANCHOR = {
  top: { a: [128, 86], b: [272, 86], end: 448, loose: 1.12, len: 1.2 },
  dress: { a: [150, 68], b: [250, 68], end: 462, loose: 1.25, len: 1 },
  pants: { a: [128, 56], b: [272, 56], end: 462, loose: 1.85 },
  shorts: { a: [124, 112], b: [276, 112], end: 336, loose: 1.85 },
  skirt: { a: [140, 116], b: [260, 116], end: 432, loose: 1.75 },
};

/**
 * Предметное фото товара (белый фон, как на сайтах брендов) → вещь без фона для AR.
 * 1) Заливка от краёв: светлый фон, связанный с краями кадра, становится прозрачным (белые детали внутри вещи остаются).
 * 2) Вещь обрезается по границам и ставится в рамку 400×500 так, чтобы воротник/пояс совпали с опорными точками примерки.
 */
export function prepareProductPhoto(img, group = 'top') {
  const maxSide = 1000;
  const k0 = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.round(img.naturalWidth * k0), H = Math.round(img.naturalHeight * k0);
  const src = document.createElement('canvas'); src.width = W; src.height = H;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(img, 0, 0, W, H);
  const id = sctx.getImageData(0, 0, W, H), d = id.data;
  const corner = [0, W - 1, (H - 1) * W, H * W - 1].map((i) => d[i * 4 + 3]);
  if (corner.every((a) => a > 200)) {
    // фон ещё не прозрачный — убираем светлый фон заливкой от краёв
    const isBg = (i) => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; return r > 228 && g > 228 && b > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 24; };
    const seen = new Uint8Array(W * H), q = new Int32Array(W * H);
    let qh = 0, qt = 0;
    const push = (i) => { if (!seen[i] && isBg(i)) { seen[i] = 1; q[qt++] = i; } };
    var removedBg = 0;
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
    for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (qh < qt) {
      const i = q[qh++], x = i % W;
      d[i * 4 + 3] = 0; removedBg++;
      if (x > 0) push(i - 1); if (x < W - 1) push(i + 1);
      if (i >= W) push(i - W); if (i < W * (H - 1)) push(i + W);
    }
    // замкнутые белые области (просвет между рукавом и корпусом) — тоже фон
    const minArea = W * H * 0.0015;
    for (let i0 = 0; i0 < W * H; i0++) {
      if (seen[i0] || d[i0 * 4 + 3] === 0 || !isBg(i0)) continue;
      qh = 0; qt = 0; seen[i0] = 1; q[qt++] = i0;
      while (qh < qt) {
        const i = q[qh++], x = i % W;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1];
        for (const j of nb) if (j >= 0 && !seen[j] && isBg(j)) { seen[j] = 1; q[qt++] = j; }
      }
      if (qt >= minArea) for (let k = 0; k < qt; k++) d[q[k] * 4 + 3] = 0;
      else for (let k = 0; k < qt; k++) seen[q[k]] = 0, seen[q[k]] = 2;
    }
    for (let i = 0; i < W * H; i++) if (seen[i] === 2) seen[i] = 0;
    // мягкий край: светлые пиксели рядом с фоном — полупрозрачные
    for (let i = 0; i < W * H; i++) {
      if (seen[i] || d[i * 4 + 3] === 0) continue;
      const x = i % W;
      const near = (x > 0 && seen[i - 1]) || (x < W - 1 && seen[i + 1]) || (i >= W && seen[i - W]) || (i < W * (H - 1) && seen[i + W]);
      if (near) { const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; d[i * 4 + 3] = Math.max(60, Math.min(255, (255 - l) * 4)); }
    }
    sctx.putImageData(id, 0, 0);
  }
  // границы вещи
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // целевая рамка в координатах 400×500 (как у нарисованных вещей)
  const box = { top: [60, 60, 280, 392], dress: [60, 58, 280, 404], pants: [110, 54, 180, 408], shorts: [104, 110, 192, 230], skirt: [70, 112, 260, 320] }[group] || [40, 40, 320, 420];
  const [bx, by, bwT, bhT] = box;
  const s = Math.min(bwT / bw, bhT / bh);
  const out = document.createElement('canvas'); out.width = 800; out.height = 1000;
  const octx = out.getContext('2d');
  const dw = bw * s, dh = bh * s;
  octx.drawImage(src, x0, y0, bw, bh, (bx + (bwT - dw) / 2) * 2, by * 2, dw * 2, dh * 2);
  out.box = { x: bx + (bwT - dw) / 2, y: by, w: dw, h: dh }; // где вещь лежит в рамке 400×500
  // «чистое» предметное фото (светлый фон убран) или обычная фотография (фон остался)
  out.clean = typeof removedBg === 'undefined' ? true : removedBg / (W * H) > 0.08;
  return out;
}

/** Средний цвет центральной части фото (там обычно сама вещь) */
function centerTone(img) {
  try {
    const c = document.createElement('canvas'); c.width = 24; c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true });
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    x.drawImage(img, w * 0.3, h * 0.35, w * 0.4, h * 0.35, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4, hx = (v) => Math.round(v / n).toString(16).padStart(2, '0');
    return `#${hx(r)}${hx(gg)}${hx(b)}`;
  } catch { return null; }
}

/** Средний цвет непрозрачной части вещи (тон, в который перекрашиваем свою одежду под фото-вещью) */
function averageTone(canvas) {
  try {
    const c = document.createElement('canvas'); c.width = 40; c.height = 50;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(canvas, 0, 0, 40, 50);
    const d = x.getImageData(0, 0, 40, 50).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    if (!n) return null;
    const h = (v) => Math.round(v / n).toString(16).padStart(2, '0');
    return `#${h(r)}${h(gg)}${h(b)}`;
  } catch { return null; }
}

/** Сумма по квадратному окну (2r+1)² скользящей суммой — время не зависит от радиуса */
function boxSum(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let x = 0; x <= Math.min(w - 1, r); x++) s += src[row + x];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s;
      if (x + r + 1 < w) s += src[row + x + r + 1];
      if (x - r >= 0) s -= src[row + x - r];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = 0; y <= Math.min(h - 1, r); y++) s += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s;
      if (y + r + 1 < h) s += tmp[(y + r + 1) * w + x];
      if (y - r >= 0) s -= tmp[(y - r) * w + x];
    }
  }
  return out;
}

/** Быстрое размытие маленькой карты (box blur по строкам и столбцам) */
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w) { s += src[y * w + xx]; n++; } }
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++; } }
      out[y * w + x] = s / n;
    }
  }
  return out;
}

export class CameraError extends Error { constructor(code) { super(code); this.code = code; } }

/* ---------- AI-образ: вещь с AI-снимка, натянутая на живую позу ---------- */

const LOOK_GRID = { cols: 2, rows: 3 };
const lookFail = (code) => Object.assign(new Error(code), { code });

/**
 * Опорные точки AI-образа: сетка корпуса (от плеч до низа вещи) и рукава вдоль рук.
 * Строятся одинаково на AI-снимке и в живом кадре — совпадение точек и задаёт деформацию вещи.
 * Направления берутся от анатомических левого/правого плеча, поэтому зеркальная камера не «выворачивает» вещь.
 */
function lookPoints(P, bottomK = 0.45) {
  const ok = (i) => P[i] && P[i].v > 0.45;
  if (!ok(11) || !ok(12)) return null;
  const A = P[11], B = P[12];
  const sw = Math.hypot(B.x - A.x, B.y - A.y);
  if (sw < 6) return null;
  const at = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
  const unit = (p, q) => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / l, y: (q.y - p.y) / l }; };
  const ex = unit(A, B);
  let down = { x: -ex.y, y: ex.x };
  if (down.y < 0) down = { x: -down.x, y: -down.y };
  const hips = ok(23) && ok(24);
  const HA = hips ? P[23] : at(at(A, ex, sw * 0.15), down, sw * 1.5);
  const HB = hips ? P[24] : at(at(B, ex, -sw * 0.15), down, sw * 1.5);
  const sh = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, hip = { x: (HA.x + HB.x) / 2, y: (HA.y + HB.y) / 2 };
  const torso = Math.hypot(hip.x - sh.x, hip.y - sh.y) || sw * 1.5;
  const ey = unit(sh, hip), eh = unit(HA, HB);
  const TA = at(at(A, ex, -sw * 0.42), ey, -sw * 0.38), TB = at(at(B, ex, sw * 0.42), ey, -sw * 0.38);
  const BA = at(at(HA, eh, -sw * 0.55), ey, torso * bottomK), BB = at(at(HB, eh, sw * 0.55), ey, torso * bottomK);
  const { cols, rows } = LOOK_GRID;
  const grid = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const a = c / cols, b = r / rows;
      const top = { x: TA.x + (TB.x - TA.x) * a, y: TA.y + (TB.y - TA.y) * a };
      const bot = { x: BA.x + (BB.x - BA.x) * a, y: BA.y + (BB.y - BA.y) * a };
      grid.push({ x: top.x + (bot.x - top.x) * b, y: top.y + (bot.y - top.y) * b });
    }
  }
  // «рукость» кадра: у зеркального изображения знак другой — рукава не переворачиваются
  const hand = ex.x * ey.y - ex.y * ey.x >= 0 ? 1 : -1;
  const quad = (p0, p1, r, e0, e1) => {
    const d = unit(p0, p1), pp = { x: -d.y * hand, y: d.x * hand };
    const s = at(p0, d, -e0), e = at(p1, d, e1);
    return [at(s, pp, r), at(e, pp, r), at(e, pp, -r), at(s, pp, -r)];
  };
  const arms = [[11, 13, 15], [12, 14, 16]].map(([si, ei, wi], side) => {
    const S = P[si];
    const seen = ok(ei);
    const E = seen ? P[ei] : at(at(S, ey, sw * 0.85), ex, side === 0 ? -sw * 0.08 : sw * 0.08);
    const W = seen && ok(wi) ? P[wi] : at(E, unit(S, E), sw * 0.75);
    const r1 = sw * 0.26, r2 = sw * 0.22; // половина ширины рукава: шире — рукав «унесёт» край груди
    return { S, E, W, r1, r2, seen, upper: quad(S, E, r1, r1, r1 * 0.6), fore: quad(E, W, r2, r2 * 0.6, sw * 0.3) };
  });
  return { sw, torso, grid, arms };
}

/**
 * Вырезает вещь со снимка по маске одежды (a — доля «одежды» 0..1 в разрешении mw×mh) в холст out.
 * Край сдвигается внутрь на полпикселя маски, а цвет полупрозрачных краевых пикселей заменяется
 * цветом соседних пикселей внутри вещи («очистка края»): без тёмной каймы от фона и волос.
 */
function cutGarment(imgData, a, mw, mh, out) {
  const { width: w, height: h, data: d } = imgData;
  const n = w * h, alpha = new Float32Array(n), inner = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const my = Math.min(mh - 1, Math.floor((y + 0.5) * mh / h));
    for (let x = 0; x < w; x++) {
      const mx = Math.min(mw - 1, Math.floor((x + 0.5) * mw / w));
      const v = Math.min(1, Math.max(0, (a[my * mw + mx] - 0.42) / 0.38));
      const i = y * w + x;
      alpha[i] = v; inner[i] = v >= 0.98 ? 1 : 0;
    }
  }
  const r = Math.max(2, Math.round(w / 160));
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = inner[i]; R[i] = d[i * 4] * k; G[i] = d[i * 4 + 1] * k; B[i] = d[i * 4 + 2] * k; }
  const bR = boxBlur(R, w, h, r), bG = boxBlur(G, w, h, r), bB = boxBlur(B, w, h, r), bW = boxBlur(inner, w, h, r);
  for (let i = 0; i < n; i++) {
    if (alpha[i] < 0.98 && bW[i] > 0.04) { d[i * 4] = bR[i] / bW[i]; d[i * 4 + 1] = bG[i] / bW[i]; d[i * 4 + 2] = bB[i] / bW[i]; }
    d[i * 4 + 3] = Math.round(alpha[i] * 255);
  }
  out.width = w; out.height = h;
  out.getContext('2d').putImageData(imgData, 0, 0);
  return out;
}

/** Аффинно переносит треугольник картинки s0-s1-s2 в треугольник экрана d0-d1-d2 */
function warpTri(ctx, img, s0, s1, s2, d0, d1, d2) {
  const det = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
  if (Math.abs(det) < 1e-6) return;
  const a = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) / det;
  const b = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) / det;
  const c = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) / det;
  const d = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) / det;
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const grow = (p) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / l) * 1.25, y: p.y + (dy / l) * 1.25 }; };
  const [g0, g1, g2] = [grow(d0), grow(d1), grow(d2)]; // чуть шире — без щелей между треугольниками
  ctx.save();
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.closePath(); ctx.clip();
  ctx.setTransform(a, b, c, d, d0.x - a * s0.x - c * s0.y, d0.y - b * s0.x - d * s0.y);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** Классы «одежда/кожа/…» для одной картинки: { arr, w, h } */
function segmentStill(seg, canvas) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      const m = r && r.categoryMask;
      if (!m) { resolve(null); return; }
      try { resolve({ arr: Uint8Array.from(m.getAsUint8Array()), w: m.width, h: m.height }); } catch { resolve(null); }
    };
    try { const out = seg.segment(canvas, finish); if (out && out.categoryMask) finish(out); } catch { finish(null); }
    setTimeout(() => finish(null), 10000);
  });
}

// камера даёт около 30 кадров в секунду: чаще обрабатывать незачем (29 мс — с запасом на неровный такт экрана)
const FRAME_MS = 29;
// Расписание кадров. Камера даёт кадр раз в 33,3 мс. Если расчёт кадра затянулся и мы взяли его позже срока,
// следующий кадр можно взять раньше (но не ближе 12 мс к прошлому) — так опоздание не копится и кадры не теряются.
// Раньше после каждого опоздания следующий кадр ждал полные 29 мс, и за секунду набегало по 5–6 потерянных кадров.
const FRAME_STEP = 1000 / 30, FRAME_TOL = FRAME_STEP - FRAME_MS, FRAME_GAP = 12;

const mpPromises = {};
const mpReady = {}; // уже созданные нейросети позы: 'VIDEO:GPU' → объект
/**
 * mode: 'VIDEO' — живая камера (следит за человеком между кадрами), 'IMAGE' — отдельное фото.
 * want: 'GPU' | 'CPU' — нужен именно этот вычислитель; без него берётся первый, который создаётся
 * (сначала тот, что на этом устройстве уже доказал, что видит человека, иначе видеокарта).
 */
async function loadMediaPipe(mode = 'VIDEO', want = null) {
  if (!want) {
    // устройство уже показало, какой вычислитель у него рабочий, — начинаем с него
    const pref = poseStored();
    if (pref) { try { return await loadMediaPipe(mode, pref); } catch { /* не создаётся — обычный порядок ниже */ } }
  }
  const key = `${mode}:${want || 'auto'}`;
  if (mpPromises[key]) return mpPromises[key];
  const order = want ? [want] : poseStored() === 'CPU' ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
  // уже созданную нейросеть второй раз не создаём
  if (!want) { const have = order.find((d) => mpReady[`${mode}:${d}`]); if (have) return mpReady[`${mode}:${have}`]; }
  const done = (lmk, delegate, version) => {
    try { lmk.noir = { delegate, version, mode }; } catch { /* объект закрыт для записи */ }
    mpReady[`${mode}:${delegate}`] = lmk;
    if (!mpPromises[`${mode}:${delegate}`]) mpPromises[`${mode}:${delegate}`] = Promise.resolve(lmk);
    return lmk;
  };
  mpPromises[key] = (async () => {
    let lastErr;
    // проверки подставляют свои «нейросети»: (mode, delegate) → объект или null
    const fake = typeof window !== 'undefined' && window.__NOIR_TEST_MP;
    if (fake) {
      for (const delegate of order) { const l = await fake(mode, delegate); if (l) return done(l, delegate, 'test'); }
      mpPromises[key] = null;
      throw new CameraError('MODEL_FAILED');
    }
    for (const v of MP_VERSIONS) {
      const base = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}`;
      try {
        const url = `${base}/vision_bundle.mjs`;
        const mod = await import(/* webpackIgnore: true */ url);
        const fileset = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
        const models = mode === 'IMAGE' || !phoneLike() ? [MODEL_FULL_URL, MODEL_URL] : [MODEL_URL];
        for (const modelAssetPath of models) {
          for (const delegate of order) {
            try {
              return done(await mod.PoseLandmarker.createFromOptions(fileset, {
                baseOptions: { modelAssetPath, delegate },
                runningMode: mode, numPoses: 1, outputSegmentationMasks: true,
                minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
              }), delegate, v);
            } catch (e) { lastErr = e; }
          }
        }
      } catch (e) { lastErr = e; }
    }
    mpPromises[key] = null;
    throw new CameraError(lastErr && /fetch|network|import/i.test(String(lastErr)) ? 'MODEL_NETWORK' : 'MODEL_FAILED');
  })();
  return mpPromises[key];
}

/** Закрыть нейросеть позы, которая больше не нужна: память телефона не резиновая */
function dropPose(mode, delegate) {
  const k = `${mode}:${delegate}`, lmk = mpReady[k];
  delete mpReady[k]; mpPromises[k] = null; mpPromises[`${mode}:auto`] = null;
  try { if (lmk && lmk.close) lmk.close(); } catch { /* уже закрыта */ }
}

/**
 * Поза на отдельном фото. Если нейросеть промолчала, тот же кадр получает она же на другом вычислителе:
 * на части телефонов видеокарта даёт пустой ответ без ошибки. Кто увидел человека — того и запоминаем.
 */
async function stillPose(base) {
  const test = typeof window !== 'undefined' && window.__NOIR_TEST_LANDMARKER;
  const run = (lmk) => { try { return !test && typeof lmk.detect === 'function' ? lmk.detect(base) : lmk.detectForVideo(base, stamp(lmk)); } catch { return null; } };
  const lmk = test || await loadMediaPipe('IMAGE');
  const res = run(lmk);
  if (test || firstPose(res)) return res;
  const used = (lmk.noir && lmk.noir.delegate) || 'GPU', other = used === 'GPU' ? 'CPU' : 'GPU';
  let res2 = null;
  try { res2 = run(await loadMediaPipe('IMAGE', other)); } catch { res2 = null; }
  if (!firstPose(res2)) { closeMasks(res2); return res; }
  closeMasks(res);
  poseStore(other);
  return res2;
}

const segPromises = {};
/**
 * Нейросеть «где одежда, где кожа» (selfie multiclass).
 * Для живого видео — GPU (быстро); на iOS Safari с GPU у этой модели сдвигаются номера классов,
 * поэтому номера сверяются по лицу (см. calibrateSeg). Для фото — CPU (один кадр, важна точность).
 */
export async function loadSegmenter(mode = 'VIDEO', delegate = 'CPU') {
  if (typeof window !== 'undefined' && window.__NOIR_TEST_SEGMENTER) return window.__NOIR_TEST_SEGMENTER;
  const key = mode + delegate;
  if (segPromises[key]) return segPromises[key];
  segPromises[key] = (async () => {
    let lastErr;
    for (const v of MP_VERSIONS) {
      const base = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}`;
      try {
        const mod = await import(/* webpackIgnore: true */ `${base}/vision_bundle.mjs`);
        const fileset = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
        return await mod.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SEG_MODEL_URL, delegate },
          runningMode: mode, outputCategoryMask: true, outputConfidenceMasks: false,
        });
      } catch (e) { lastErr = e; }
    }
    segPromises[key] = null;
    throw lastErr || new Error('SEG_FAILED');
  })();
  return segPromises[key];
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('IMG'));
    img.src = src;
  });
}

export class TryOnEngine {
  constructor(video, canvas, onStatus) {
    this.video = video; this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.onStatus = onStatus || (() => {});
    this.facing = 'user'; this.stream = null; this.landmarker = null;
    this.garment = null; this.group = 'top'; this.raf = 0; this.running = false;
    this.smooth = null; this.showSkeleton = false; this.showSilhouette = false; this.fit = true; this.maskAt = 0;
    this.lastTs = -1; this.frames = 0; this.fpsAt = performance.now(); this.fps = 0;
    this.maskCanvas = document.createElement('canvas');
    // автопроверкам нужен доступ к движку (скорость точек, ступень); на сайте этой функции нет
    if (typeof window !== 'undefined' && typeof window.__NOIR_TEST_ENGINE === 'function') window.__NOIR_TEST_ENGINE(this);
  }

  static check() {
    if (!window.isSecureContext) throw new CameraError('INSECURE');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new CameraError('NO_CAMERA_API');
  }

  async start(facing = this.facing) {
    TryOnEngine.check();
    this.facing = facing;
    // Запуск идёт в несколько шагов с ожиданием. Если за это время движок остановили или запустили заново
    // (сменили режим, камеру), незавершённый запуск обязан тихо выйти: иначе он включит вторую камеру и второй расчёт.
    const run = (this.run = (this.run || 0) + 1);
    this.stopStream();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    } catch (e) {
      const map = { NotAllowedError: 'DENIED', SecurityError: 'DENIED', NotFoundError: 'NOT_FOUND', OverconstrainedError: 'NOT_FOUND', NotReadableError: 'BUSY' };
      throw new CameraError(map[e.name] || 'CAMERA_FAILED');
    }
    if (run !== this.run) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    this.video.srcObject = this.stream;
    this.video.muted = true; this.video.playsInline = true;
    await this.video.play().catch(() => {});
    if (run !== this.run) return;
    if (!this.running) { this.running = true; this.loop(); }
    this.watchVisible();
    this.onStatus({ camera: true, facing });
    try {
      // при смене камеры остаётся та нейросеть позы, которая уже выбрана (в том числе запасная)
      const lmk = window.__NOIR_TEST_LANDMARKER || this.landmarker || await loadMediaPipe();
      if (!this.landmarker || window.__NOIR_TEST_LANDMARKER) this.landmarker = lmk;
      if (run !== this.run) return;
      if (this.pw) { this.pw.since = performance.now(); this.pw.errRow = 0; }
      // вторая нейросеть (одежда/кожа) грузится в фоне; пока её нет — обычная посадка
      if (!this.segmenter && !this.segOff) this.useSegmenter('GPU');
      this.onStatus({ model: true, pose: this.poseLabel() });
    } catch (e) {
      this.onStatus({ model: false, modelError: e.code || 'MODEL_FAILED' });
    }
  }

  async switchCamera() { await this.start(this.facing === 'user' ? 'environment' : 'user'); }

  stopStream() { if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; } }
  stop() {
    this.run = (this.run || 0) + 1;
    this.running = false; cancelAnimationFrame(this.raf); this.stopStream();
    if (this.onVisible) { document.removeEventListener('visibilitychange', this.onVisible); this.onVisible = null; }
  }

  /** Страницу сворачивали: телефон мог забрать камеру. При возврате запускаем её заново, чтобы не осталась застывшая картинка */
  watchVisible() {
    if (this.onVisible || typeof document === 'undefined') return;
    this.onVisible = () => {
      if (document.hidden || !this.running) return;
      const tr = this.stream && this.stream.getVideoTracks()[0];
      const again = () => this.start(this.facing).catch(() => {});
      if (!tr || tr.readyState === 'ended') { again(); return; }
      if (this.video.paused) this.video.play().catch(() => {});
      // камера «приглушена» системой и сама не вернулась за полторы секунды — тоже запускаем заново
      if (tr.muted) setTimeout(() => { if (this.running && !document.hidden && this.stream && this.stream.getVideoTracks()[0] === tr && tr.muted) again(); }, 1500);
    };
    document.addEventListener('visibilitychange', this.onVisible);
  }

  /**
   * Загружает изделие и заранее растеризует его (быстрее, чем рисовать SVG каждый кадр).
   * src — силуэт товара или реальное фото без фона (PNG), hex — цвет варианта для «ткани».
   */
  async setGarment(src, type, hex, { productPhoto = false, product = null } = {}) {
    this.group = GROUP[type] || 'top';
    this.product = product;
    this.garmentType = type;
    const img = await loadImage(src);
    this.fabric = hex || '#777777';
    if (productPhoto) {
      this.garment = prepareProductPhoto(img, this.group);
      const tone = averageTone(this.garment) || hex || '#333333';
      if (this.garment.clean === false) {
        // фото с фоном (например, картинка с другого сайта): живая камера красит одежду в цвет вещи,
        // а точный вид даёт AI Live / AI-фото
        this.photoBox = null; this.fabric = centerTone(img) || tone;
      } else { this.photoBox = this.garment.box; this.photoTone = tone; }
      this.rev = (this.rev || 0) + 1;
      return;
    }
    this.photoBox = null;
    const c = document.createElement('canvas');
    c.width = 800; c.height = 1000;
    const k = Math.min(800 / (img.naturalWidth || 400), 1000 / (img.naturalHeight || 500));
    const w = (img.naturalWidth || 400) * k, h = (img.naturalHeight || 500) * k;
    c.getContext('2d').drawImage(img, (800 - w) / 2, (1000 - h) / 2, w, h);
    this.garment = c;
    this.rev = (this.rev || 0) + 1;
  }

  /** Геометрия «cover» видео внутри холста */
  layout() {
    const c = this.canvas, v = this.video;
    const dpr = Math.min(this.maxDpr || 1.25, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const s = Math.max(w / vw, h / vh);
    return { w, h, vw, vh, s, dx: (w - vw * s) / 2, dy: (h - vh * s) / 2, mirror: this.facing === 'user' };
  }
  toScreen(p, g) {
    let x = g.dx + p.x * g.vw * g.s;
    const y = g.dy + p.y * g.vh * g.s;
    if (g.mirror) x = g.w - x;
    return { x, y, v: p.visibility ?? 1 };
  }
  /** Рисует картинку в координатах видео (с учётом зеркала и «cover») */
  drawVideoSpace(ctx, src, g) {
    ctx.save();
    if (g.mirror) { ctx.translate(g.w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, g.dx, g.dy, g.vw * g.s, g.vh * g.s);
    ctx.restore();
  }
  layers(g) {
    if (!this.layer) { this.layer = document.createElement('canvas'); this.shadeC = document.createElement('canvas'); }
    [this.layer, this.shadeC].forEach((c) => { if (c.width !== g.w || c.height !== g.h) { c.width = g.w; c.height = g.h; } });
    return [this.layer.getContext('2d'), this.shadeC.getContext('2d')];
  }

  loop() {
    if (!this.running) return;
    this.raf = requestAnimationFrame(() => this.loop());
    try { this.frame(); } catch (e) { this.frameFail(e); }
  }

  /**
   * Кадр не дорисовался из-за ошибки в коде примерки. Молчать нельзя: без этого на экране остаётся живая картинка
   * с камеры без вещи и «застывшая» строка состояния. Ошибка считается и показывается в диагностике, строка состояния
   * продолжает обновляться, а если сбои идут подряд — отключаются необязательные части: сначала нейросеть одежды,
   * затем посадка по фигуре (остаётся простое наложение вещи).
   */
  frameFail(e) {
    const d = this.pd || (this.pd = { calls: 0, hits: 0, errs: 0, err: '' });
    d.crashes = (d.crashes || 0) + 1; d.crashRow = (d.crashRow || 0) + 1;
    d.crash = String((e && e.message) || e).slice(0, 140);
    if (d.crashRow === 6 && this.segmenter) { this.segmenter = null; this.segOff = true; this.segAt = 0; }
    else if (d.crashRow === 18) { this.fit = false; this.maskAt = 0; }
    try { this.second(performance.now(), null); } catch { /* статус подождёт */ }
    // в автопроверках с подставной нейросетью сбой кадра обязан «уронить» проверку, а не спрятаться
    if (typeof window !== 'undefined' && window.__NOIR_TEST_LANDMARKER) setTimeout(() => { throw e; }, 0);
  }

  frame() {
    const v = this.video;
    if (v.readyState < 2) return;
    const g = this.layout();
    if (!g.w || !g.h) return; // холст скрыт (смена режима) — рисовать некуда
    const t0 = performance.now();
    this.ticks = (this.ticks || 0) + 1; // такты экрана: по ним видно, успевает ли телефон
    // Экран обновляется 60–120 раз в секунду, а камера даёт около 30 кадров. Пока нового кадра нет, картинка вышла бы
    // той же самой, поэтому заново её не считаем — раньше каждый кадр камеры обрабатывался 2–4 раза подряд.
    // Вне очереди рисуем, если что-то изменилось (вещь, режим, размер холста) или кадров нет дольше четверти секунды.
    const sig = `${g.w}x${g.h}|${g.mirror}|${this.rev || 0}|${this.fit}|${this.showSkeleton}|${this.showSilhouette}`;
    const since = t0 - (this.drawAt || 0);
    // Новый кадр узнаём по «времени видео». Если оно стоит, хотя видео идёт (камера замерла или браузер его не двигает),
    // через 0,4 с перестаём на него смотреть и просто держим 30 расчётов в секунду — как только время пошло, возвращаемся.
    const moved = v.currentTime !== this.drawTs;
    if (moved) { this.stuckAt = 0; this.noClock = false; } else if (!v.paused && !v.ended) {
      this.stuckAt = this.stuckAt || t0;
      if (t0 - this.stuckAt > 400) this.noClock = true;
    }
    const onTime = t0 >= (this.dueAt || 0) - FRAME_TOL;
    const due = onTime && (moved || this.noClock);
    if (!due && sig === this.drawSig && since < 250) {
      // к расчёту готовы, а нового кадра ещё нет: это камера даёт кадры реже, а не мы не успеваем
      if (onTime && since >= FRAME_MS) this.waiting = true;
      this.second(t0, null); return;
    }
    if (this.waiting) { this.waits = (this.waits || 0) + 1; this.waiting = false; }
    // срок следующего кадра: по расписанию (33,3 мс от срока этого), запас опоздания — не больше одного кадра
    this.dueAt = Math.max(Math.max(this.dueAt || 0, t0 - FRAME_STEP) + FRAME_STEP, t0 + FRAME_GAP + FRAME_TOL);
    this.drawTs = v.currentTime; this.drawSig = sig; this.drawAt = t0;
    this.tick = (this.tick || 0) + 1;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);
    this.drawVideoSpace(ctx, v, g);

    let status = { tracking: false };
    const tm = this.tm || (this.tm = { pose: 0, poseN: 0, mask: 0, maskN: 0, seg: 0, segN: 0, draw: 0 });
    const plan = PLAN[this.q ? this.q.level : 0];
    const pe = this.poseEvery || 1;
    const need = this.needs();
    const newFrame = v.currentTime !== this.lastTs || this.noClock;
    // камера даёт кадры редко (в темноте) и времени между ними хватает на всё — тогда поза считается в каждом кадре
    const sparse = pe > 1 && !!this.sparse;
    // пока человека нет в кадре, ищем его в каждом кадре — так вещь появляется без задержки
    const poseTick = pe < 2 || sparse || !this.smooth || this.tick % pe === 0;
    let posed = false, heavy = false;
    if (this.landmarker && newFrame && poseTick) {
      heavy = true;
      this.lastTs = v.currentTime;
      const tp = performance.now();
      const res = this.poseDetect(v);
      const lm = firstPose(res);
      const tq = performance.now();
      tm.pose += tq - tp; tm.poseN += 1;
      let maskNew = false;
      if (res && res.segmentationMasks && res.segmentationMasks[0]) {
        const mask = res.segmentationMasks[0];
        // силуэт читается из видеокарты отдельной дорогой операцией: только когда он нужен вещи, на ступенях 2–3 — через раз
        this.poseN = (this.poseN || 0) + 1;
        if (lm && need.mask && (!this.maskAt || tq - this.maskAt > 400 || this.poseN % plan.mask === 0)) { this.updateMask(mask); maskNew = true; tm.mask += performance.now() - tq; tm.maskN += 1; }
        else if (!need.mask && this.maskAt && tq - this.maskAt > 1000) this.maskAt = 0; // старым силуэтом никто не воспользуется
        try { mask.close(); } catch { /* old API */ }
      }
      this.poseWatch(t0, !!lm, v);
      if (lm) {
        // Сглаживание по времени: вещь идёт за телом без «резинки». Чем больше прошло с прошлой позы, тем меньше
        // от неё остаётся (за 17 мс — 40%, за 33 мс — 16%), так что на 30 и на 60 расчётах в секунду движение одинаковое.
        const gap = this.lastPose ? performance.now() - this.lastPose : 33;
        const prev = this.smooth && this.smooth.length === lm.length ? this.smooth : null;
        const keep = prev ? Math.min(0.4, Math.max(0.12, 0.4 ** (gap / 16.7))) : 0;
        this.smooth = keep ? lm.map((p, i) => ({ x: prev[i].x * keep + p.x * (1 - keep), y: prev[i].y * keep + p.y * (1 - keep), visibility: p.visibility })) : lm;
        this.vel = this.speed(prev, this.smooth, gap);
        this.lastPose = performance.now();
        this.cur = this.smooth;
        if (maskNew) this.maskPose = this.poseRef(this.smooth);
        posed = true;
        if (pe < 2 && need.seg) {
          this.segFrame = (this.segFrame || 0) + 1;
          if (this.segmenter && (this.segFrame % (this.segEvery || 2) === 0 || this.segDue(tq))) this.runSeg(v, false);
        }
      } else if (this.lastPose && performance.now() - this.lastPose > 400) { this.smooth = null; this.cur = null; this.vel = null; this.maskAt = 0; }
    }
    // кадр без расчёта позы: точки тела продолжают движение, а время кадра достаётся одному из других расчётов
    if (this.smooth && (!posed || sparse)) {
      if (!posed) this.cur = this.predict();
      if (this.landmarker && newFrame && plan.slots.length) {
        const what = plan.slots[(this.slot = (this.slot || 0) + 1) % plan.slots.length];
        if (need.seg && this.segmenter && (what === 'seg' || this.segDue(t0))) { this.runSeg(v, false); heavy = true; }
        else if (what !== 'rest') this.lumTick = this.tick;
      }
    }
    if (this.smooth) {
      const td = performance.now();
      const P = (this.cur || this.smooth).map((p) => this.toScreen(p, g));
      // при редких кадрах камеры (sparse) поза считается в каждом кадре — там времени хватает и на полный рисунок вещи
      const hint = plan.reuse && !sparse ? this.drawReused(P, g, sig, heavy) : this.drawGarment(P, g);
      if (this.showSilhouette) this.drawContour(g);
      if (this.showSkeleton) this.drawSkeleton(P);
      tm.draw += performance.now() - td;
      status = { tracking: true, hint, fitted: this.lastFitted };
    } else if (this.landmarker) status = { tracking: false, hint: 'NO_BODY' };

    if (this.pd) this.pd.crashRow = 0; // кадр дорисован целиком
    this.frames++;
    const now = performance.now();
    this.work = (this.work || 0) + (now - t0);
    this.second(now, status);
  }

  /**
   * Ступень 4. Вещь рисуется на отдельный прозрачный холст и уже с него — на картинку с камеры. В кадре, где был тяжёлый
   * расчёт (поза или нейросеть одежды), вещь заново не рисуется: её прошлый рисунок сдвигается и масштабируется
   * вслед за плечами. Рисунку при этом не больше четверти секунды; сменилась вещь, режим или размер холста — рисуем заново.
   */
  drawReused(P, g, sig, heavy) {
    const now = performance.now();
    const o = this.over || (this.over = { c: document.createElement('canvas'), at: 0 });
    const c = o.c;
    if (c.width !== g.w || c.height !== g.h) { c.width = g.w; c.height = g.h; o.at = 0; }
    const ref = this.poseRef(this.cur || this.smooth);
    if (heavy && o.at && o.sig === sig && now - o.at < 250 && o.ref && ref && o.ref.sw > 1e-3) {
      const k = Math.min(1.25, Math.max(0.8, ref.sw / o.ref.sw));
      const a = this.toScreen(o.ref, g), b = this.toScreen(ref, g);
      const ctx = this.ctx;
      ctx.save(); ctx.translate(b.x, b.y); ctx.scale(k, k); ctx.translate(-a.x, -a.y); ctx.drawImage(c, 0, 0); ctx.restore();
      this.lastFitted = o.fitted;
      return o.hint;
    }
    const x = c.getContext('2d'), real = this.ctx;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
    x.clearRect(0, 0, g.w, g.h);
    this.ctx = x;
    try { o.hint = this.drawGarment(P, g); } finally { this.ctx = real; }
    o.fitted = this.lastFitted; o.ref = ref; o.sig = sig; o.at = now;
    real.drawImage(c, 0, 0);
    return o.hint;
  }

  /**
   * Что нужно текущей вещи от тяжёлых расчётов. Кепка, сумка и простое наложение (без посадки «по фигуре»)
   * обходятся одной позой — силуэт из видеокарты для них не читается и нейросеть одежды не запускается.
   * Раньше оба расчёта шли всегда, даже когда их результат никуда не попадал.
   */
  needs() {
    const grp = this.group, fit = this.fit !== false && !!this.garment;
    const lower = grp === 'pants' || grp === 'shorts' || grp === 'skirt';
    const seg = fit && (grp === 'top' || grp === 'dress' || (lower && !this.photoBox));
    const mask = (fit && (grp === 'top' || grp === 'dress' || lower || grp === 'shoes')) || !!this.showSilhouette;
    return { mask, seg, key: `${mask ? 1 : 0}${seg ? 1 : 0}` };
  }
  /** Маска одежды устарела (например, только что сменили вещь), а недавно её не считали — пора считать вне очереди */
  segDue(now) { return !this.segFresh() && now - (this.segRunAt || 0) > 250; }

  /** Раз в секунду: сколько кадров обработано, насколько занят телефон — и регулятор нагрузки */
  second(now, status) {
    if (status) this.lastStatus = status;
    const dt = now - this.fpsAt;
    if (dt <= 1000) return;
    this.fps = Math.round((this.frames * 1000) / dt);       // обработано кадров камеры в секунду — это число видит человек
    this.tps = Math.round(((this.ticks || 0) * 1000) / dt); // тактов экрана в секунду: мало — телефон не успевает
    this.busy = Math.min(1, (this.work || 0) / dt);         // доля времени, занятая примеркой
    this.measure(dt);
    this.frames = 0; this.ticks = 0; this.work = 0; this.fpsAt = now;
    const st = this.lastStatus || { tracking: false };
    this.govern(now, st.tracking);
    // человека нет давно и все варианты нейросети позы уже перебраны — подсказка другая
    if (!st.tracking && st.hint === 'NO_BODY' && this.poseStuck) st.hint = 'NO_BODY_LONG';
    this.onStatus({ ...st, fps: this.fps, lite: this.q ? this.q.level : 0 });
  }

  /**
   * Замеры за секунду: сколько миллисекунд уходит на кадр и на каждый тяжёлый расчёт — видно в диагностике,
   * по ним же работает регулятор скорости.
   */
  measure(dt) {
    const tm = this.tm, n = Math.max(1, this.frames);
    if (tm) {
      this.perf = {
        frame: (this.work || 0) / n, draw: tm.draw / n,
        pose: tm.poseN ? tm.pose / tm.poseN : 0, poseHz: (tm.poseN * 1000) / dt,
        mask: tm.maskN ? tm.mask / tm.maskN : 0, maskHz: (tm.maskN * 1000) / dt,
        seg: tm.segN ? tm.seg / tm.segN : 0, segHz: (tm.segN * 1000) / dt,
      };
      const c = this.cost || (this.cost = { pose: 0, mask: 0, seg: 0, draw: 0 });
      if (tm.poseN) c.pose = this.perf.pose;
      if (tm.maskN) c.mask = this.perf.mask;
      if (tm.segN) c.seg = this.perf.seg;
      if (this.frames) c.draw = this.perf.draw;
      this.tm = { pose: 0, poseN: 0, mask: 0, maskN: 0, seg: 0, segN: 0, draw: 0 };
    }
    // доля кадров, которых мы ждали от камеры (а не они нас)
    this.waitShare = this.frames ? Math.min(1, (this.waits || 0) / this.frames) : 0;
    this.waits = 0;
    // частота камеры — как её сообщает браузер (обычно 30 кадров в секунду)
    let cam = 0;
    try { cam = Number(this.stream.getVideoTracks()[0].getSettings().frameRate) || 0; } catch { cam = 0; }
    this.cam = Math.max(10, Math.min(60, cam || 30));
  }

  /**
   * Регулятор скорости. Раз в секунду смотрит, успевает ли примерка за камерой: кадр камеры приходит раз в 33 мс,
   * и если расчёт одного кадра в среднем дольше (или кадров обработано заметно меньше, чем даёт камера, хотя
   * свободных тактов экрана почти нет) — мы отстаём. Отстаём несколько секунд подряд — ступень вниз (см. PLAN):
   * тяжёлые расчёты расходятся по разным кадрам, потом реже читается силуэт и чуть уменьшается расчёт вещи.
   * Запас по скорости держится долго — ступень вверх.
   * Раньше регулятор смотрел только на такты экрана и занятость и не замечал, что обработано 16 кадров из 30.
   * Если кадров мало из-за самой камеры (в темноте она снимает реже), ступень не снижается: это не наша задержка.
   * Узнаём это так: почти перед каждым кадром был такт экрана, когда мы уже были готовы считать, а кадра ещё не было.
   * Первые секунды после появления человека не в счёт: нейросети в это время «разогреваются».
   * Найденная ступень запоминается для устройства: в следующий раз примерка сразу идёт на ней.
   * Ступень своя для каждого набора расчётов (см. needs): лёгкой вещи замедление тяжёлой не достаётся.
   */
  govern(now, tracking) {
    if (this.fullRes || this.autoQuality === false) return;
    if (typeof window !== 'undefined' && window.__NOIR_TEST_LANDMARKER && !window.__NOIR_TEST_GOVERNOR) return; // в проверках картинка должна быть одной и той же
    let q = this.q;
    if (!q) q = this.q = { level: 0, low: 0, high: 0, at: now, ups: 0, by: {}, key: '' };
    // У каждого набора расчётов своя ступень: худи «по фигуре» (силуэт + нейросеть одежды) телефону тяжело,
    // а кепке хватает одной позы — ей ступень ни к чему. Для самого тяжёлого набора ступень помнится между запусками.
    const key = this.needs().key;
    if (key !== q.key) {
      if (q.key) q.by[q.key] = q.level;
      q.key = key;
      const known = key === '11' ? levelStored() : 0;
      const lv = q.by[key] != null ? q.by[key] : known != null ? known : levelDefault();
      q.low = 0; q.high = 0; q.seen = 0; q.ups = 0; q.at = now;
      if (lv !== q.level) { q.level = lv; this.applyQuality(); }
    }
    if ((typeof document !== 'undefined' && document.hidden) || !tracking) { q.low = 0; q.high = 0; q.seen = 0; this.sparse = false; this.camSlow = false; return; }
    q.seen = q.seen || now;
    if (now - q.seen < 2000) return;
    const tps = this.tps == null ? this.fps : this.tps, busy = this.busy || 0;
    const target = Math.min(30, this.cam || 30);            // больше 30 кадров в секунду примерка не обрабатывает
    // Кадров меньше обещанного, но почти каждого мы ждали сами: значит, реже снимает камера (так бывает в темноте).
    // Тогда времени на кадр больше — считаем от настоящего промежутка между кадрами и ступень не снижаем.
    const camSlow = (this.waitShare || 0) > 0.5 && this.fps < target * 0.9;
    this.camSlow = camSlow;
    const gap = camSlow ? 1000 / Math.max(10, this.fps) : 1000 / target;
    const budget = gap * 0.85;                               // столько миллисекунд можно тратить на кадр, чтобы успевать
    const frameMs = this.perf ? this.perf.frame : 0;
    const c = this.cost || { pose: 0, mask: 0, seg: 0, draw: 0 };
    // камера снимает редко и все расчёты помещаются в один кадр — считаем их вместе, как на ступени 0
    this.sparse = camSlow && this.fps <= 22 && c.pose + c.mask + c.seg + c.draw < budget;
    // расчёт кадра не помещается между кадрами камеры — или кадров мало, а свободных тактов экрана почти нет
    const behind = !camSlow && (frameMs > budget || (this.fps < target * 0.82 - 0.5 && tps < this.fps * 1.6 + 2));
    const slow = behind || tps < 18 || (q.level === 0 && busy > 0.9);
    const spare = !behind && tps >= 28 && busy < 0.45 && frameMs < budget * 0.55;
    if (slow) { q.low += 1; q.high = 0; } else if (spare) { q.high += 1; q.low = 0; } else { q.low = 0; q.high = 0; }
    // ступень запоминается для устройства, только если её выбрали при обычной работе камеры
    const keep = key === '11';
    // кадр считается в полтора с лишним раза дольше, чем можно, — первой ступени заведомо не хватит, сразу вторая
    const step = q.level === 0 && frameMs > budget * 1.6 ? 2 : 1;
    const top = typeof window !== 'undefined' && window.__NOIR_TEST_MAXLEVEL != null ? Math.min(TOP_LEVEL, window.__NOIR_TEST_MAXLEVEL) : TOP_LEVEL;
    if (q.low >= (q.level >= 1 ? 3 : 2) && q.level < top) { q.level = Math.min(top, q.level + step); q.low = 0; q.at = now; this.applyQuality(); if (keep) levelStore(q.level); }
    else if (q.high >= 8 && q.level > 0 && q.ups < 2 && now - q.at > 12000) { q.level -= 1; q.high = 0; q.ups += 1; q.at = now; this.applyQuality(); if (keep && !camSlow) levelStore(q.level); }
  }

  applyQuality() {
    const plan = PLAN[this.q ? this.q.level : 0];
    this.qScale = plan.scale;
    this.poseEvery = plan.pose;
    this.segMin = plan.segMin;
    this.lite = plan.scale < 1; // размытие краёв — только пока расчёт вещи идёт в полном размере
    this.tinyCache = null; this.shadeCache = null; this.slot = 0;
    this.rev = (this.rev || 0) + 1;
  }

  /** Скорость точек тела (доля кадра в миллисекунду) между двумя расчётами позы; дрожание точек движением не считается */
  speed(prev, next, gap) {
    if (!prev || !next || prev.length !== next.length || !(gap > 4 && gap < 180)) return null;
    const old = this.vel;
    return next.map((p, i) => {
      let vx = (p.x - prev[i].x) / gap, vy = (p.y - prev[i].y) / gap;
      const m = Math.hypot(vx, vy);
      if (m * 33 < 0.0015) { vx = 0; vy = 0; } // меньше 0,15% кадра за кадр — шум нейросети
      else if (m > 0.0018) { vx *= 0.0018 / m; vy *= 0.0018 / m; } // не быстрее 6% кадра за кадр
      return old && old[i] ? { x: old[i].x * 0.4 + vx * 0.6, y: old[i].y * 0.4 + vy * 0.6 } : { x: vx, y: vy };
    });
  }

  /** Между расчётами позы точки тела продолжают движение с прежней скоростью (с запасом в меньшую сторону) */
  predict() {
    const s = this.smooth, vel = this.vel;
    if (!s || !vel || vel.length !== s.length || !this.lastPose) return s;
    const age = Math.min(70, performance.now() - this.lastPose) * 0.8;
    if (!(age > 0)) return s;
    return s.map((p, i) => ({ x: p.x + vel[i].x * age, y: p.y + vel[i].y * age, visibility: p.visibility }));
  }

  /** Маска фигуры: белый с прозрачностью = уверенность модели (мягкие края) */
  updateMask(mask) {
    let data;
    try { data = mask.getAsFloat32Array(); } catch { return; }
    const mw = mask.width, mh = mask.height, mc = this.maskCanvas;
    if (mc.width !== mw || mc.height !== mh) { mc.width = mw; mc.height = mh; this.maskImg = null; }
    const mctx = mc.getContext('2d');
    if (!this.maskImg) { this.maskImg = mctx.createImageData(mw, mh); const d = this.maskImg.data; for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; } }
    const d = this.maskImg.data;
    for (let i = 0; i < data.length; i++) { const a = (data[i] - 0.3) / 0.35; d[i * 4 + 3] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255; }
    mctx.putImageData(this.maskImg, 0, 0);
    this.maskAt = performance.now();
  }

  drawSkeleton(P) {
    const pairs = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const u = Math.max(2, Math.min(this.ctx.canvas.width, this.ctx.canvas.height) / 260);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(90,120,255,.9)'; ctx.lineWidth = u * 1.4;
    pairs.forEach(([a, b]) => { if (P[a].v > 0.5 && P[b].v > 0.5) { ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[b].x, P[b].y); ctx.stroke(); } });
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3d5afe'; ctx.lineWidth = u;
    P.forEach((p, i) => { if ((i === 0 || i > 10) && p.v > 0.5) { ctx.beginPath(); ctx.arc(p.x, p.y, u * (i === 11 || i === 12 || i === 23 || i === 24 ? 2.6 : 2), 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } });
    ctx.restore();
  }

  /** Аффинное наложение изображения изделия: отрезок a→b картинки на отрезок A→B экрана */
  place(ctx, imgA, imgB, A, B, endY, lenPx, loose, alpha = 0.97) {
    let a = A, b = B;
    if (b.x < a.x) { const t = a; a = b; b = t; }
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    const sx = (dist * loose) / (imgB[0] - imgA[0]);
    const sy = lenPx / (endY - imgA[1]);
    const cx = (imgA[0] + imgB[0]) / 2, cy = imgA[1];
    ctx.save();
    ctx.setTransform(ux * sx, uy * sx, -uy * sy, ux * sy, (a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.garment, -cx, -cy, 400, 500);
    ctx.restore();
  }

  /** «Ткань»: заливка частей тела цветом изделия — потом обрезается по маске фигуры */
  fabricFill(ctx, poly, strokes) {
    ctx.save();
    ctx.fillStyle = this.fabric; ctx.strokeStyle = this.fabric;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (poly) { ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); }
    strokes.forEach(({ pts, w }) => { ctx.lineWidth = w; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); });
    ctx.restore();
  }

  /**
   * AI-образ: нейросеть один раз нарисовала вещь прямо на человеке (AI-фото).
   * Из снимка вырезается одежда, по позе на снимке строится сетка; дальше в каждом кадре сетка
   * натягивается на текущую позу — вещь со складками и светом с AI-фото повторяет движения.
   * flipped — снимок сделан фронтальной камерой (он зеркальный относительно видео).
   */
  async setAiLook(src, { flipped = false } = {}) {
    this.aiLook = null;
    if (this.group !== 'top' && this.group !== 'dress') throw lookFail('LOOK_GROUP');
    let img;
    try { img = await loadImage(src); } catch { throw lookFail('LOOK_BLOCKED'); }
    const k = Math.min(1, 768 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const base = mk();
    const bx = base.getContext('2d', { willReadFrequently: true });
    if (flipped) { bx.translate(w, 0); bx.scale(-1, 1); }
    bx.drawImage(img, 0, 0, w, h);
    bx.setTransform(1, 0, 0, 1, 0, 0);
    try { bx.getImageData(0, 0, 1, 1); } catch { throw lookFail('LOOK_BLOCKED'); }
    // поза на AI-снимке
    let res = null;
    try { res = await stillPose(base); } catch (e) { throw lookFail(e.code || 'MODEL_FAILED'); }
    closeMasks(res);
    const lm = firstPose(res);
    const grp = this.group;
    const bottomK = grp === 'dress' ? 1.6 : 0.45;
    const src0 = lm && lookPoints(lm.map((p) => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 1 })), bottomK);
    if (!src0) throw lookFail('LOOK_NO_BODY');
    // где на снимке одежда
    let seg;
    try { seg = await loadSegmenter('IMAGE'); } catch { throw lookFail('MODEL_FAILED'); }
    const cls = await segmentStill(seg, base);
    if (!cls) throw lookFail('LOOK_FAILED');
    const { arr, w: mw, h: mh } = cls;
    let max = 0;
    for (let i = 0; i < arr.length; i += 97) if (arr[i] > max) max = arr[i];
    const scale = max > 6 ? 5 / 255 : 1;
    let a = new Float32Array(mw * mh), count = 0;
    for (let i = 0; i < mw * mh; i++) { const c = scale === 1 ? arr[i] : Math.round(arr[i] * scale); if (c === SEG.clothes) { a[i] = 1; count++; } }
    if (count < mw * mh * 0.02) throw lookFail('LOOK_NO_CLOTHES');
    a = boxBlur(a, mw, mh, 1); // мягкий край и без «дырок»
    // вещь без фона: край чуть внутрь, а цвет краевых пикселей берётся изнутри вещи —
    // тёмные волосы, тень и фон за плечами не дают чёрной каймы
    const tex = mk();
    cutGarment(bx.getImageData(0, 0, w, h), a, mw, mh, tex);
    const tx = tex.getContext('2d');
    // рукава отдельно от корпуса: при поднятой руке рукав уходит вместе с ней
    const caps = mk(), cx = caps.getContext('2d');
    cx.strokeStyle = '#fff'; cx.lineCap = 'round'; cx.lineJoin = 'round';
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    const sampleArm = [];
    src0.arms.forEach((arm) => {
      if (!arm.seen) return;
      const s0 = lerp(arm.S, arm.E, 0.1), w1 = lerp(arm.E, arm.W, 1.25);
      cx.lineWidth = arm.r1 * 2; cx.beginPath(); cx.moveTo(s0.x, s0.y); cx.lineTo(arm.E.x, arm.E.y); cx.stroke();
      cx.lineWidth = arm.r2 * 2; cx.beginPath(); cx.moveTo(arm.E.x, arm.E.y); cx.lineTo(w1.x, w1.y); cx.stroke();
      // длинный рукав? смотрим, одежда ли на предплечье
      let on = 0, n = 0;
      for (let t = 0.3; t <= 0.8; t += 0.1) {
        const p = lerp(arm.E, arm.W, t);
        const ix = Math.min(mw - 1, Math.max(0, Math.round((p.x / w) * mw))), iy = Math.min(mh - 1, Math.max(0, Math.round((p.y / h) * mh)));
        on += a[iy * mw + ix] > 0.5 ? 1 : 0; n++;
      }
      sampleArm.push(on / n);
    });
    const texArms = mk(), ax = texArms.getContext('2d');
    ax.drawImage(tex, 0, 0); ax.globalCompositeOperation = 'destination-in'; ax.drawImage(caps, 0, 0);
    const texTorso = mk(), ox = texTorso.getContext('2d');
    ox.drawImage(tex, 0, 0); ox.globalCompositeOperation = 'destination-out'; ox.drawImage(caps, 0, 0);
    const defLong = ['longsleeve', 'shirt', 'hoodie', 'jacket', 'puffer'].includes(this.garmentType);
    const long = sampleArm.length ? Math.max(...sampleArm) > 0.5 : defLong;
    const tone = averageTone(texTorso) || averageTone(tex) || this.fabric || '#777777';
    this.aiLook = { texTorso, texArms, src: src0, bottomK, tone, long, w, h, at: performance.now() };
    this.rev = (this.rev || 0) + 1;
    return { long, tone };
  }

  clearAiLook() { this.aiLook = null; this.rev = (this.rev || 0) + 1; }

  drawAiLook(P, g) {
    const look = this.aiLook;
    const D = lookPoints(P, look.bottomK);
    if (!D) return false;
    const [lctx] = this.layers(g);
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.filter = 'none';
    lctx.clearRect(0, 0, g.w, g.h);
    lctx.imageSmoothingEnabled = true;
    const S = look.src, { cols, rows } = LOOK_GRID;
    const id = (r, c) => r * (cols + 1) + c;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p0 = id(r, c), p1 = id(r, c + 1), p2 = id(r + 1, c + 1), p3 = id(r + 1, c);
        warpTri(lctx, look.texTorso, S.grid[p0], S.grid[p1], S.grid[p2], D.grid[p0], D.grid[p1], D.grid[p2]);
        warpTri(lctx, look.texTorso, S.grid[p0], S.grid[p2], S.grid[p3], D.grid[p0], D.grid[p2], D.grid[p3]);
      }
    }
    S.arms.forEach((sa, i) => {
      if (!sa.seen) return;
      for (const part of ['upper', 'fore']) {
        const s = sa[part], d = D.arms[i][part];
        warpTri(lctx, look.texArms, s[0], s[1], s[2], d[0], d[1], d[2]);
        warpTri(lctx, look.texArms, s[0], s[2], s[3], d[0], d[2], d[3]);
      }
    });
    // кисти рук остаются поверх вещи (жест перед грудью, рука на поясе)
    if (this.segFresh() && this.skinC) {
      const hc = this.handC || (this.handC = document.createElement('canvas'));
      if (hc.width !== g.w || hc.height !== g.h) { hc.width = g.w; hc.height = g.h; }
      const hx = hc.getContext('2d');
      hx.setTransform(1, 0, 0, 1, 0, 0); hx.globalCompositeOperation = 'source-over'; hx.clearRect(0, 0, g.w, g.h);
      hx.fillStyle = '#fff';
      let any = false;
      [[15, 19], [16, 20]].forEach(([wi, fi]) => {
        if (!(P[wi] && P[wi].v > 0.45)) return;
        const W = P[wi], F = P[fi] && P[fi].v > 0.3 ? P[fi] : W;
        hx.beginPath(); hx.arc((W.x + F.x) / 2, (W.y + F.y) / 2, D.sw * 0.26, 0, Math.PI * 2); hx.fill();
        any = true;
      });
      if (any) {
        hx.globalCompositeOperation = 'destination-in'; this.drawVideoSpace(hx, this.skinC, g); hx.globalCompositeOperation = 'source-over';
        lctx.globalCompositeOperation = 'destination-out'; lctx.drawImage(hc, 0, 0); lctx.globalCompositeOperation = 'source-over';
      }
    }
    const fade = Math.min(1, (performance.now() - look.at) / 600); // мягкое появление
    const o = this.outSize;
    this.ctx.save(); this.ctx.globalAlpha = fade;
    if (o && (o.w !== g.w || o.h !== g.h)) this.ctx.drawImage(this.layer, 0, 0, o.w, o.h); else this.ctx.drawImage(this.layer, 0, 0);
    this.ctx.restore();
    return true;
  }

  drawGarment(P, g) {
    if (!this.garment) return null;
    const vis = (...ids) => ids.every((i) => P[i].v > 0.45);
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
    const lerp = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    const grp = this.group;
    const fitMode = this.fit !== false && this.maskAt && performance.now() - this.maskAt < (this.poseEvery > 1 ? 800 : 400) && ['top', 'pants', 'shorts'].includes(grp);
    this.lastFitted = !!fitMode;
    const [lctx, sctx] = fitMode ? this.layers(g) : [this.ctx, null];
    if (fitMode) { lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, g.w, g.h); }
    let hint = null;

    if (grp === 'top' || grp === 'dress') {
      if (!vis(L.lSh, L.rSh)) return 'SHOULDERS';
      let A = P[L.lSh], B = P[L.rSh];
      if (B.x < A.x) { const t = A; A = B; B = t; }
      const sw = d(A, B);
      const u = { x: (B.x - A.x) / sw, y: (B.y - A.y) / sw }, n = { x: -u.y, y: u.x };
      const sh = mid(A, B);
      const hasHips = vis(L.lHip, L.rHip);
      const hip = hasHips ? mid(P[L.lHip], P[L.rHip]) : add(sh, n, sw * 1.55);
      const torso = d(sh, hip);
      if (!hasHips) hint = 'STEP_BACK';
      const long = ['longsleeve', 'shirt', 'hoodie', 'jacket', 'puffer'].includes(this.garmentType);
      const hem = { tshirt: 0.12, longsleeve: 0.12, shirt: 0.16, hoodie: 0.14, jacket: 0.24, puffer: 0.2 }[this.garmentType] ?? 0.14;
      if (this.aiLook) {
        // AI-образ: ваша одежда перекрашивается в тон вещи, поверх — вещь, нарисованная нейросетью, по текущей позе
        const bottom = grp === 'dress' ? (vis(L.lKnee, L.rKnee) ? d(sh, mid(P[L.lKnee], P[L.rKnee])) * 1.1 : torso * 2.1) : torso * (1 + hem);
        const sc = this.scaled(P, g), k = sc.k;
        if (this.segFresh()) this.drawTopRecolor(sc.P, sc.g, { u, n, sw: sw * k, sh: { x: sh.x * k, y: sh.y * k }, torso: torso * k, long: this.aiLook.long, bottom: bottom * k }, { tone: this.aiLook.tone, details: false });
        this.drawAiLook(sc.P, sc.g);
        this.lastFitted = true;
        return hint;
      }
      // «по фигуре» с нейросетью одежды: перекрашиваем вашу настоящую одежду (и кожу рук/торса) в вещь
      if (this.segFresh()) {
        const bottom = grp === 'dress' ? (vis(L.lKnee, L.rKnee) ? d(sh, mid(P[L.lKnee], P[L.rKnee])) * 1.1 : torso * 2.1) : torso * (1 + hem);
        const sc = this.scaled(P, g);
        const k = sc.k;
        const geo = { u, n, sw: sw * k, sh: { x: sh.x * k, y: sh.y * k }, torso: torso * k, long, bottom: bottom * k };
        if (this.photoBox && grp === 'top') {
          // настоящее фото вещи: сначала ваша одежда перекрашивается в тон вещи (узор исчезает),
          // затем поверх — сама вещь с фото (воротник, молния, ремень, карманы), обрезанная по фигуре
          this.drawTopRecolor(sc.P, sc.g, geo, { tone: this.photoTone, details: false });
          this.drawPhotoOverBody(sc.P, sc.g, { ...geo, A: { x: A.x * k, y: A.y * k }, B: { x: B.x * k, y: B.y * k }, hem });
        } else this.drawTopRecolor(sc.P, sc.g, geo);
        this.lastFitted = true;
        return null;
      }
      if (fitMode && grp === 'top') {
        // корпус: от плеч до низа изделия, шире тела — лишнее срежет маска
        const top = -sw * 0.1, bottom = torso * (1 + hem);
        const poly = [add(add(sh, u, -sw * 0.85), n, top), add(add(sh, u, sw * 0.85), n, top), add(add(sh, u, sw * 0.9), n, bottom), add(add(sh, u, -sw * 0.9), n, bottom)];
        // рукава идут вдоль рук
        const strokes = [];
        [[L.lSh, 13, 15], [L.rSh, 14, 16]].forEach(([s, e, w]) => {
          if (!vis(s, e)) return;
          const S = P[s], E = P[e];
          const W = P[w].v > 0.4 ? P[w] : add(E, { x: E.x - S.x, y: E.y - S.y }, 0.9);
          if (long) strokes.push({ pts: [S, E], w: sw * 0.5 }, { pts: [E, lerp(E, W, 0.92)], w: sw * 0.42 });
          else strokes.push({ pts: [S, lerp(S, E, 0.55)], w: sw * 0.55 });
        });
        this.fabricFill(lctx, poly, this.photoBox ? [] : strokes); // у фото-вещи рукава свои, сплошные полосы не нужны
      }
      if (this.photoBox && grp === 'top') {
        this.drawPhotoTop(lctx, P, { A, B, u, n, sw, torso, hem, long, fitMode });
        return this.finishFit(fitMode, g, lctx, sctx, hint, 0.2);
      }
      const an = ANCHOR[grp];
      let len = torso * (grp === 'top' ? 1 + hem : an.len);
      if (grp === 'dress') len = vis(L.lKnee, L.rKnee) ? d(sh, mid(P[L.lKnee], P[L.rKnee])) * 1.12 : torso * 2.1;
      const lift = sw * 0.08;
      this.place(lctx, an.a, an.b, add(A, n, -lift), add(B, n, -lift), an.end, len + lift, fitMode ? 1.3 : an.loose, fitMode ? 1 : 0.97);
    } else if (grp === 'pants' || grp === 'shorts' || grp === 'skirt') {
      if (!vis(L.lHip, L.rHip)) return 'STEP_BACK';
      let A = P[L.lHip], B = P[L.rHip];
      if (B.x < A.x) { const t = A; A = B; B = t; }
      const hw = d(A, B);
      const u = { x: (B.x - A.x) / hw, y: (B.y - A.y) / hw }, n = { x: -u.y, y: u.x };
      const hip = mid(A, B);
      const knees = vis(L.lKnee, L.rKnee);
      const thigh = knees ? d(hip, mid(P[L.lKnee], P[L.rKnee])) : hw * 2.4;
      const raise = thigh * 0.22;
      const ankles = vis(L.lAnk, L.rAnk);
      if (grp === 'pants' && !ankles) hint = 'FULL_BODY';
      if (this.segFresh() && !this.photoBox) {
        const sc = this.scaled(P, g);
        const k = sc.k;
        this.drawPantsRecolor(sc.P, sc.g, { u, n, hw: hw * k, hip: { x: hip.x * k, y: hip.y * k }, thigh: thigh * k, raise: raise * k, grp });
        this.lastFitted = true;
        return hint;
      }
      if (fitMode) {
        const poly = [add(add(hip, u, -hw * 1.1), n, -raise), add(add(hip, u, hw * 1.1), n, -raise), add(add(hip, u, hw * 1.1), n, thigh * 0.35), add(add(hip, u, -hw * 1.1), n, thigh * 0.35)];
        const strokes = [];
        [[L.lHip, L.lKnee, L.lAnk], [L.rHip, L.rKnee, L.rAnk]].forEach(([h, k, a]) => {
          if (P[k].v < 0.4) return;
          if (grp === 'shorts') strokes.push({ pts: [P[h], lerp(P[h], P[k], 0.8)], w: hw * 1.15 });
          else strokes.push({ pts: [P[h], P[k], P[a].v > 0.4 ? P[a] : add(P[k], { x: P[k].x - P[h].x, y: P[k].y - P[h].y }, 1)], w: hw * 1.05 });
        });
        this.fabricFill(lctx, poly, strokes);
      }
      let len;
      if (grp === 'pants') len = (ankles ? d(hip, mid(P[L.lAnk], P[L.rAnk])) * 1.04 : thigh * 2.1) + raise;
      else if (grp === 'shorts') len = thigh * 0.8 + raise;
      else len = thigh * 1.15 + raise;
      const an = ANCHOR[grp];
      this.place(lctx, an.a, an.b, add(A, n, -raise), add(B, n, -raise), an.end, len, fitMode ? 2 : an.loose, fitMode ? 1 : 0.97);
    } else if (grp === 'shoes') {
      // «по фигуре»: настоящие ступни из силуэта перекрашиваются в цвет модели — точная форма, перспектива и свет
      const maskFresh = this.fit !== false && this.maskAt && performance.now() - this.maskAt < (this.poseEvery > 1 ? 800 : 400);
      if (maskFresh) {
        const drawn = this.drawShoesFit(P, g);
        this.lastFitted = drawn > 0;
        return drawn ? null : 'FEET';
      }
      // без силуэта: картинка кроссовка, подошвой на пол, дальняя нога рисуется первой
      const feet = [[L.lHeel, L.lToe], [L.rHeel, L.rToe]].filter(([h, t]) => vis(h, t)).sort((a, b) => P[a[0]].y - P[b[0]].y);
      feet.forEach(([h, t]) => {
        const H = P[h], T = P[t];
        const len = d(H, T);
        const ang = Math.atan2(T.y - H.y, T.x - H.x);
        const flip = T.x < H.x;
        const ctx = this.ctx;
        ctx.save();
        ctx.translate((H.x + T.x) / 2, (H.y + T.y) / 2 + len * 0.12);
        ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.filter = this.lite ? 'none' : `blur(${Math.max(3, len * 0.08)}px)`; if (this.lite) ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.ellipse(0, len * 0.32, len * 0.72, len * 0.13, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.rotate(flip ? ang + Math.PI : ang);
        if (flip) ctx.scale(-1, 1);
        const sc = (len * 1.42) / 326;
        ctx.scale(sc, sc);
        ctx.drawImage(this.garment, -207, -300, 400, 500);
        ctx.restore();
      });
      return feet.length ? null : 'FEET';
    } else if (grp === 'cap') {
      if (!vis(L.lEar, L.rEar)) return 'FACE';
      const A = P[L.lEar], B = P[L.rEar];
      const w = d(A, B) * 1.55;
      const ang = Math.atan2(B.y - A.y, B.x - A.x) + (B.x < A.x ? Math.PI : 0);
      const ctx = this.ctx;
      ctx.save();
      ctx.translate((A.x + B.x) / 2, (A.y + B.y) / 2 - w * 0.18);
      ctx.rotate(ang);
      const s = w / 200;
      ctx.scale(s, s);
      ctx.drawImage(this.garment, -200, -300, 400, 500);
      ctx.restore();
      return null;
    } else if (grp === 'bag') {
      if (!vis(L.lSh, L.rSh)) return 'SHOULDERS';
      const right = P[L.lSh].x > P[L.rSh].x ? P[L.lSh] : P[L.rSh];
      const torso = vis(L.lHip, L.rHip) ? d(mid(P[L.lSh], P[L.rSh]), mid(P[L.lHip], P[L.rHip])) : d(P[L.lSh], P[L.rSh]) * 1.45;
      const s = (torso * 1.05) / 350;
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(right.x + torso * 0.08, right.y);
      ctx.scale(s, s);
      ctx.drawImage(this.garment, -200, -80, 400, 500);
      ctx.restore();
      return null;
    }

    return this.finishFit(fitMode, g, lctx, sctx, hint, 0.3);
  }

  segFresh() { return this.fit !== false && !!this.segAt && performance.now() - this.segAt < (this.poseEvery > 1 ? 1100 : 700); }

  /** Запуск нейросети одежды на уменьшенном кадре (быстрее); частота подстраивается под скорость телефона */
  runSeg(src, still = false) {
    const t0 = performance.now();
    const c = this.segIn || (this.segIn = document.createElement('canvas'));
    const vw = src.videoWidth || src.width, vh = src.videoHeight || src.height;
    if (!vw || !vh) return;
    // фото — в высоком разрешении (чёткий край вещи), камера — в маленьком (быстро)
    const k = Math.min(1, (still ? 768 : 320) / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * k)), h = Math.max(1, Math.round(vh * k));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    const pose = still ? null : this.poseRef(this.cur || this.smooth);
    const handle = (r) => { const m = r && r.categoryMask; if (m && this.updateSeg(m, still ? null : this.smooth)) this.segPose = pose; };
    try {
      if (still) this.segmenter.segment(c, handle);
      else this.segmenter.segmentForVideo(c, (this.segTs = Math.max((this.segTs || 0) + 1, performance.now())), handle);
    } catch { /* кадр пропущен */ }
    const ms = performance.now() - t0;
    if (!still) this.segRunAt = t0 + ms;
    if (this.tm && !still) { this.tm.seg += ms; this.tm.segN += 1; }
    const lo = this.segMin || 2;
    this.segEvery = Math.max(lo, Math.min(Math.max(5, lo), Math.round(ms / 12)));
  }

  /** Включить нейросеть одежды: сначала GPU, при неудаче — CPU */
  useSegmenter(delegate) {
    loadSegmenter('VIDEO', delegate).then((sg) => {
      if (this.segOff) return; // нейросеть одежды отключена после сбоев
      this.segmenter = sg; this.segDelegate = sg === (typeof window !== 'undefined' && window.__NOIR_TEST_SEGMENTER) ? 'TEST' : delegate;
      this.segMap = null; this.segTries = 0;
    }).catch(() => { if (delegate === 'GPU') this.useSegmenter('CPU'); else this.segmenter = null; });
  }

  /**
   * Сверка номеров классов по лицу: в точке носа должна быть «кожа лица» (3).
   * На iOS Safari с GPU приходит сдвиг 1→кожа, 2→лицо, 3→одежда, 4→волосы — его и исправляем.
   */
  calibrateSeg(arr, w, h, lm) {
    if (!lm || !lm[0] || lm[0].visibility < 0.5) return;
    const at = (p) => arr[Math.min(h - 1, Math.max(0, Math.round(p.y * h))) * w + Math.min(w - 1, Math.max(0, Math.round(p.x * w)))];
    const nose = at(lm[0]);
    const chest = lm[11] && lm[12] ? at({ x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2 + Math.abs(lm[11].x - lm[12].x) * 0.35 }) : -1;
    const ID = [0, 1, 2, 3, 4, 5], SHIFT = [0, 2, 3, 4, 1, 5];
    if (nose === 3 && chest !== 3) this.segMap = ID;
    else if (nose === 2 && chest !== 2) this.segMap = SHIFT;
    else if (++this.segTries > 20) { this.segmenter = null; this.useSegmenter('CPU'); }
  }

  /** Кадр для нейросети фигуры: уменьшенная копия (точки те же, маска фигуры в разы меньше) */
  poseFrame(v) {
    const vw = v.videoWidth || v.width, vh = v.videoHeight || v.height;
    if (this.poseDirect || !vw || Math.max(vw, vh) <= 480) return v;
    const c = this.poseIn || (this.poseIn = document.createElement('canvas'));
    const k = 480 / Math.max(vw, vh);
    const w = Math.round(vw * k), h = Math.round(vh * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    // телефону может не хватить памяти на ещё один холст — тогда нейросеть получает само видео
    const x = c.getContext('2d');
    if (!x) { this.poseIn = null; this.poseDirect = true; return v; }
    x.drawImage(v, 0, 0, w, h);
    return c;
  }

  /** Один расчёт позы. Ошибки не теряются: их считает и показывает «сторож» (poseWatch, diag) */
  poseDetect(v) {
    const d = this.pd || (this.pd = { calls: 0, hits: 0, errs: 0, err: '' });
    d.calls += 1;
    try {
      const res = this.landmarker.detectForVideo(this.poseFrame(v), stamp(this.landmarker));
      if (this.pw) this.pw.errRow = 0;
      if (firstPose(res)) d.hits += 1;
      return res;
    } catch (e) {
      d.errs += 1; d.err = String((e && e.message) || e).slice(0, 140);
      if (this.pw) this.pw.errRow = (this.pw.errRow || 0) + 1;
      return null;
    }
  }

  /** Каким вариантом сейчас считается поза: 'GPU' | 'CPU', с пометкой '·видео', если нейросеть получает само видео */
  poseLabel() {
    const n = this.landmarker && this.landmarker.noir;
    return n ? `${n.delegate}${this.poseDirect ? '·видео' : ''}` : '';
  }

  /**
   * «Сторож» нейросети позы. Она бывает загружена, но молчит: на части телефонов видеокарта возвращает пустой ответ
   * без единой ошибки, и человек в кадре «не находится». Поэтому, если позы нет дольше POSE_PATIENCE (или ошибки идут
   * подряд), пробуем следующий вариант по кругу: тот же расчёт на процессоре, затем нейросеть получает само видео
   * вместо уменьшенной копии. Вариант, который увидел человека, остаётся.
   * Чтобы не уйти с исправной видеокарты зря (человека могло просто не быть в кадре), запасной вариант после первой
   * найденной позы сверяется с основным на том же кадре: основной тоже видит — возвращаемся на него; трижды промолчал —
   * он на этом устройстве не работает, запоминаем это, и в следующий раз сайт начнёт сразу с рабочего.
   * Лишняя нейросеть после сверки закрывается.
   */
  poseWatch(now, got, v) {
    if (typeof window !== 'undefined' && window.__NOIR_TEST_LANDMARKER) return; // подставная нейросеть из проверок
    const first = this.landmarker && this.landmarker.noir;
    if (!first) return;
    const w = this.pw || (this.pw = { since: now, at: 0, round: 0, errRow: 0, busy: false, sure: false, ab: 0, plan: (() => {
      const a = first.delegate, b = a === 'GPU' ? 'CPU' : 'GPU';
      return [[a, false], [b, false], [b, true], [a, true]];
    })() });
    // страница была свёрнута или камера переключалась: это время не считается «человека нет»
    if (now - (w.tick || now) > 1000) w.since = now;
    w.tick = now;
    if (got) {
      w.since = now; w.round = 0;
      if (this.poseStuck) { this.poseStuck = false; this.onStatus({ stuck: false }); }
      if (w.sure) return;
      const a = w.plan[0][0], cur = (this.landmarker.noir && this.landmarker.noir.delegate) || a;
      if (cur === a) { w.sure = true; dropPose('VIDEO', w.plan[1][0]); return; }
      // запасной вариант увидел человека — сверяем с основным на том же кадре
      const main = mpReady[`VIDEO:${a}`];
      let same = false;
      if (main && main !== this.landmarker) {
        let r = null;
        try { r = main.detectForVideo(this.poseFrame(v), stamp(main)); } catch { r = null; }
        same = !!firstPose(r); closeMasks(r);
      }
      if (same) {
        this.landmarker = main; w.at = this.poseDirect ? 3 : 0; w.sure = true;
        dropPose('VIDEO', cur);
        this.onStatus({ pose: this.poseLabel() });
      } else if (++w.ab >= 3 || !main) {
        w.sure = true; poseStore(cur);
        if (main && main !== this.landmarker) dropPose('VIDEO', a);
      }
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) { w.since = now; return; }
    // вариант уже доказал, что видит человека: значит, сейчас в кадре просто никого нет — не дёргаем нейросеть зря
    const base = (typeof window !== 'undefined' && window.__NOIR_TEST_PATIENCE) || POSE_PATIENCE; // в проверках ждём меньше
    const patience = w.sure ? base * 4 : base;
    if (w.busy || (now - w.since < patience && w.errRow < 8)) return;
    w.busy = true; w.sure = false;
    const at = (w.at + 1) % w.plan.length;
    const [delegate, direct] = w.plan[at];
    loadMediaPipe('VIDEO', delegate).then((lmk) => {
      if (this.pw !== w) return;
      // пока создавался запасной вариант, прежний увидел человека — запасной не нужен
      if (w.sure) { if (lmk !== this.landmarker) dropPose('VIDEO', delegate); return; }
      this.landmarker = lmk; this.poseDirect = direct; w.ab = 0;
    }).catch(() => { /* этот вариант на устройстве не создаётся — остаёмся на прежнем, круг идёт дальше */ }).then(() => {
      if (this.pw !== w) return;
      w.busy = false;
      if (w.sure) return;
      w.at = at;
      if (at === 0) w.round += 1;
      w.since = performance.now(); w.errRow = 0;
      // все варианты перебраны, а человека так и не было ни разу: говорим об этом прямо и показываем диагностику
      this.poseStuck = w.round >= 1 && !(this.pd && this.pd.hits);
      this.onStatus({ pose: this.poseLabel(), stuck: this.poseStuck, ...(this.poseStuck ? { hint: 'NO_BODY_LONG' } : {}) });
    });
  }

  /** Короткая сводка для строки диагностики на экране камеры: что загружено и что нейросеть отвечает */
  diag() {
    const n = (this.landmarker && this.landmarker.noir) || {}, d = this.pd || { calls: 0, hits: 0, errs: 0, err: '' }, v = this.video || {};
    const inp = this.poseDirect || !this.poseIn ? `${v.videoWidth || 0}×${v.videoHeight || 0}` : `${this.poseIn.width}×${this.poseIn.height}`;
    return { mp: n.version || '', delegate: n.delegate || '', direct: !!this.poseDirect, input: inp, video: `${v.videoWidth || 0}×${v.videoHeight || 0}`,
      calls: d.calls, hits: d.hits, errs: d.errs, err: d.err, crashes: d.crashes || 0, crash: d.crash || '', round: this.pw ? this.pw.round : 0, clock: this.noClock ? 'stuck' : 'ok',
      level: this.q ? this.q.level : 0, seg: this.segmenter ? (this.segDelegate || '?') : '',
      perf: this.perf || null, cam: Math.round(this.cam || 0), fps: this.fps || 0, busy: Math.round((this.busy || 0) * 100), dim: !!this.camSlow };
  }

  updateSeg(m, lm = null) {
    let arr;
    try { arr = m.getAsUint8Array(); } catch { return false; }
    const w = m.width, h = m.height;
    if (!arr || arr.length < w * h) return false;
    if (this.segDelegate === 'GPU' && !this.segMap) { this.calibrateSeg(arr, w, h, lm); return false; }
    const map = this.segMap || null;
    if (!this.clothesC) { this.clothesC = document.createElement('canvas'); this.skinC = document.createElement('canvas'); }
    if (this.clothesC.width !== w || this.clothesC.height !== h) {
      for (const c of [this.clothesC, this.skinC]) { c.width = w; c.height = h; }
      this.clothesImg = null;
    }
    if (!this.clothesImg) {
      this.clothesImg = new ImageData(w, h); this.skinImg = new ImageData(w, h);
      for (const im of [this.clothesImg, this.skinImg]) for (let i = 0; i < im.data.length; i += 4) { im.data[i] = 255; im.data[i + 1] = 255; im.data[i + 2] = 255; }
    }
    // на случай, если классы пришли в масштабе 0..255
    let max = 0;
    for (let i = 0; i < arr.length; i += 97) if (arr[i] > max) max = arr[i];
    const scale = max > 6 ? 5 / 255 : 1;
    const cd = this.clothesImg.data, sd = this.skinImg.data;
    for (let i = 0; i < w * h; i++) {
      const raw = scale === 1 ? arr[i] : Math.round(arr[i] * scale);
      const cls = map ? map[raw] : raw;
      cd[i * 4 + 3] = cls === SEG.clothes ? 255 : 0;
      sd[i * 4 + 3] = cls === SEG.skin ? 255 : 0;
    }
    this.clothesC.getContext('2d').putImageData(this.clothesImg, 0, 0);
    this.skinC.getContext('2d').putImageData(this.skinImg, 0, 0);
    this.segAt = performance.now();
    return true;
  }

  /** Плечи в долях кадра: центр и ширина — по ним маска одежды «догоняет» движение */
  poseRef(lm) {
    if (!lm || !lm[11] || !lm[12] || (lm[11].visibility ?? 1) < 0.45 || (lm[12].visibility ?? 1) < 0.45) return null;
    const a = lm[11], b = lm[12];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, sw: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  /**
   * Маски (одежда, силуэт) считаются не в каждом кадре — пока человек двигается, они отстают.
   * Сдвигаем и масштабируем маску по плечам: из позы на момент её расчёта (from) в текущую позу.
   */
  shiftOf(from) {
    const to = this.poseRef(this.cur || this.smooth);
    if (!from || !to || from.sw < 1e-3) return null;
    const k = Math.min(1.25, Math.max(0.8, to.sw / from.sw));
    if (Math.abs(to.x - from.x) < 1e-3 && Math.abs(to.y - from.y) < 1e-3 && Math.abs(k - 1) < 0.01) return null;
    return { fx: from.x, fy: from.y, tx: to.x, ty: to.y, k };
  }
  segShift() { return this.shiftOf(this.segPose); }

  /** Маска в координатах экрана с поправкой на движение */
  drawShifted(ctx, src, g, sh) {
    if (!sh) { this.drawVideoSpace(ctx, src, g); return; }
    ctx.save();
    if (g.mirror) { ctx.translate(g.w, 0); ctx.scale(-1, 1); }
    const X = (nx) => g.dx + nx * g.vw * g.s, Y = (ny) => g.dy + ny * g.vh * g.s;
    ctx.translate(X(sh.tx), Y(sh.ty)); ctx.scale(sh.k, sh.k); ctx.translate(-X(sh.fx), -Y(sh.fy));
    ctx.drawImage(src, g.dx, g.dy, g.vw * g.s, g.vh * g.s);
    ctx.restore();
  }
  /** Маска одежды/кожи */
  drawSegMask(ctx, src, g) { this.drawShifted(ctx, src, g, this.fullRes ? null : this.shiftOf(this.segPose)); }
  /** Силуэт человека (из нейросети позы) */
  drawBodyMask(ctx, g) { this.drawShifted(ctx, this.maskCanvas, g, this.fullRes ? null : this.shiftOf(this.maskPose)); }

  /**
   * Зона вещи (белым) → две области: ваша одежда в зоне и ваша кожа в зоне (без шеи и кистей).
   * Их перекрашиваем по отдельности: у кожи и ткани разная яркость.
   */
  buildRegions(g, drawZone, cutSkin, cutBoth = null) {
    const mk = (k) => { const c = this[k] || (this[k] = document.createElement('canvas')); if (c.width !== g.w || c.height !== g.h) { c.width = g.w; c.height = g.h; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.globalAlpha = 1; x.clearRect(0, 0, g.w, g.h); return [c, x]; };
    const [zc, z] = mk('zoneC');
    z.fillStyle = '#fff'; z.strokeStyle = '#fff'; z.lineCap = 'round'; z.lineJoin = 'round';
    drawZone(z);
    if (cutBoth) { z.globalCompositeOperation = 'destination-out'; cutBoth(z); z.globalCompositeOperation = 'source-over'; }
    const bodyFresh = this.maskAt && (this.fullRes || performance.now() - this.maskAt < (this.poseEvery > 1 ? 800 : 400));
    const part = (key, maskC, cut) => {
      const [c, x] = mk(key);
      x.drawImage(zc, 0, 0);
      if (cut) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#fff'; cut(x); }
      x.globalCompositeOperation = 'destination-in';
      this.drawSegMask(x, maskC, g);
      // только внутри текущего силуэта: отстающая маска не закрашивает фон рядом с телом
      if (bodyFresh) this.drawBodyMask(x, g);
      x.globalCompositeOperation = 'source-over';
      return c;
    };
    const rcC = part('rcC', this.clothesC, null);
    const rcS = part('rcS', this.skinC, cutSkin);
    const [rcU, u] = mk('rcU');
    u.drawImage(rcC, 0, 0); u.drawImage(rcS, 0, 0);
    return { rcC, rcS, rcU };
  }

  /**
   * Свет кадра в крошечном разрешении (≈1/10 экрана): уменьшение + плавное увеличение = сильное размытие
   * почти бесплатно (без медленных фильтров canvas). Узор своей одежды пропадает, крупный свет остаётся.
   */
  lumTiny(g) {
    // камера: ~40 точек по ширине (узор своей одежды исчезает, объём остаётся);
    // фото: ~128 точек — видны крупные складки. Свет берётся только с самой вещи (см. paintRegions).
    const tw = this.fullRes ? 128 : 40, th = Math.max(8, Math.round(tw * g.h / g.w));
    const mid = this.midC || (this.midC = document.createElement('canvas'));
    const mw = Math.max(16, Math.round(g.w / (this.fullRes ? 2 : 3))), mh = Math.max(16, Math.round(g.h / (this.fullRes ? 2 : 3)));
    if (mid.width !== mw || mid.height !== mh) { mid.width = mw; mid.height = mh; }
    const m = mid.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, mw, mh);
    m.save(); m.scale(mw / g.w, mh / g.h); this.drawVideoSpace(m, this.video, g); m.restore();
    const tc = this.tinyC || (this.tinyC = document.createElement('canvas'));
    if (tc.width !== tw || tc.height !== th) { tc.width = tw; tc.height = th; }
    const t = tc.getContext('2d', { willReadFrequently: true });
    t.clearRect(0, 0, tw, th); t.drawImage(mid, 0, 0, tw, th);
    const d = t.getImageData(0, 0, tw, th).data;
    const n = tw * th, lum = new Float32Array(n);
    for (let i = 0; i < n; i++) lum[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
    return { tw, th, lum };
  }

  /** Маски областей в крошечном разрешении одним чтением: R — одежда, G — кожа */
  regionsTiny(rcC, rcS, tw, th) {
    const mc = this.maskTinyC || (this.maskTinyC = document.createElement('canvas'));
    const mc2 = this.maskTinyC2 || (this.maskTinyC2 = document.createElement('canvas'));
    for (const c of [mc, mc2]) if (c.width !== tw || c.height !== th) { c.width = tw; c.height = th; }
    const x = mc.getContext('2d', { willReadFrequently: true }), y = mc2.getContext('2d');
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, tw, th); x.drawImage(rcC, 0, 0, tw, th);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#ff0000'; x.fillRect(0, 0, tw, th);
    y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, tw, th); y.drawImage(rcS, 0, 0, tw, th);
    y.globalCompositeOperation = 'source-in'; y.fillStyle = '#00ff00'; y.fillRect(0, 0, tw, th);
    x.globalCompositeOperation = 'lighter'; x.drawImage(mc2, 0, 0);
    x.globalCompositeOperation = 'source-over';
    const d = x.getImageData(0, 0, tw, th).data;
    const n = tw * th, aC = new Float32Array(n), aS = new Float32Array(n), aU = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const al = d[i * 4 + 3] / 255;
      aC[i] = (d[i * 4] / 255) * al; aS[i] = (d[i * 4 + 1] / 255) * al;
      aU[i] = Math.min(1, aC[i] + aS[i]);
    }
    return { aC, aS, aU };
  }

  /**
   * Перекраска области (одежда или кожа) в цвет вещи + детали поверх всей вещи.
   * Свет и складки берутся ТОЛЬКО с пикселей самой области (нормированное размытие):
   * фон, волосы на плечах и стена за спиной больше не затемняют края вещи — нет чёрных контуров.
   */
  paintRegions(g, hex, { rcC, rcS, rcU }, key, details) {
    const lumOf = (h) => { const v = parseInt(h.slice(1), 16); return (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255; };
    const L0 = lumOf(hex);
    const photo = !!this.fullRes;
    this.tick = this.tick || 0;
    // в камере свет пересчитывается через кадр (он меняется медленно), форма — каждый кадр
    const sig = `${key}|${hex}|${g.w}x${g.h}`;
    const cache = this.tinyCache;
    // на ступенях 1–3 свет пересчитывается только в кадрах, отведённых под него (не в кадре позы и не в кадре нейросети одежды)
    const sliced = (this.poseEvery || 1) > 1;
    const reuse = !photo && cache && cache.sig === sig && (sliced ? this.lumTick !== this.tick && this.tick - cache.tick < 16 : this.tick - cache.tick < 2);
    let maps;
    if (reuse) maps = cache.maps;
    else {
      const { tw, th, lum } = this.lumTiny(g);
      const { aC, aS, aU } = this.regionsTiny(rcC, rcS, tw, th);
      const r = photo ? 2 : 1;
      // объём ткани: к краю вещи чуть темнее, но мягко (не больше 14%)
      const rr = photo ? 5 : 2;
      const rim = boxBlur(boxBlur(aU, tw, th, rr), tw, th, rr);
      const shadeK = new Float32Array(tw * th);
      for (let i = 0; i < shadeK.length; i++) shadeK[i] = 0.86 + 0.14 * Math.min(1, rim[i] * 1.3);
      const masked = (a) => {
        const num = new Float32Array(lum.length);
        let sum = 0, ws = 0;
        for (let i = 0; i < lum.length; i++) { num[i] = lum[i] * a[i]; sum += num[i]; ws += a[i]; }
        if (ws < 1.5) return null; // этой области нет в кадре
        const avg = sum / ws;
        const bn = boxBlur(num, tw, th, r), bd = boxBlur(a, tw, th, r);
        const out = new Float32Array(lum.length);
        for (let i = 0; i < out.length; i++) out[i] = bd[i] > 0.03 ? bn[i] / bd[i] : avg;
        return { lum: out, avg };
      };
      maps = { tw, th, shadeK, C: masked(aC), S: masked(aS), U: masked(aU) };
      this.tinyCache = { sig, tick: this.tick, maps };
    }
    const { tw, th, shadeK } = maps;
    this.tint = this.tint || {};
    this.tinyOut = this.tinyOut || {};
    const contrast = photo ? 0.68 : 0.55;
    for (const [rc, m, k] of [[rcC, maps.C, key + 'C'], [rcS, maps.S, key + 'S']]) {
      if (!m) continue;
      let oc = this.tinyOut[k];
      if (!oc) { oc = this.tinyOut[k] = document.createElement('canvas'); }
      if (oc.width !== tw || oc.height !== th) { oc.width = tw; oc.height = th; oc.img = null; }
      if (!reuse || !oc.ready) {
        const octx = oc.getContext('2d');
        if (!oc.img) oc.img = octx.createImageData(tw, th);
        const od = oc.img.data;
        const target = Math.max(0.06, L0 * 0.95);
        const avgC = 0.5 + (m.avg - 0.5) * contrast;
        const st = this.tint[k] || (this.tint[k] = {});
        const gain = Math.min(6, Math.max(0.1, target / Math.max(0.04, avgC)));
        st.gain = st.gain && st.hex === hex && !photo ? st.gain + (gain - st.gain) * 0.25 : gain; // плавно, без мерцания
        st.hex = hex;
        const reached = Math.min(1, avgC * st.gain);
        const lift = reached < target ? Math.min(0.9, (target - reached) / Math.max(0.05, 1 - reached)) : 0;
        for (let i = 0; i < m.lum.length; i++) {
          let v = (0.5 + (m.lum[i] - 0.5) * contrast) * st.gain;
          if (v > 1) v = 1;
          v = 1 - (1 - v) * (1 - lift);
          v *= shadeK[i];
          const b = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
          od[i * 4] = b; od[i * 4 + 1] = b; od[i * 4 + 2] = b; od[i * 4 + 3] = 255;
        }
        octx.putImageData(oc.img, 0, 0);
        oc.ready = true;
      }
      const [lctx] = this.layers(g);
      lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.filter = 'none';
      lctx.clearRect(0, 0, g.w, g.h);
      lctx.imageSmoothingEnabled = true; lctx.imageSmoothingQuality = 'high';
      lctx.drawImage(oc, 0, 0, g.w, g.h);
      lctx.save(); lctx.globalCompositeOperation = 'color'; lctx.fillStyle = hex; lctx.fillRect(0, 0, g.w, g.h); lctx.restore();
      this.finishRegion(lctx, rc);
    }
    if (details) {
      const [lctx] = this.layers(g);
      lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.filter = 'none';
      lctx.clearRect(0, 0, g.w, g.h);
      details(lctx, L0);
      this.finishRegion(lctx, rcU);
    }
    // свет самой фигуры (без фона) — для мягкой тени поверх фото-вещи
    if (maps.U) this.lastLum = { tw, th, lum: maps.U.lum };
  }

  /** Серый «свет кадра» в крошечном разрешении по формуле (для мягкой тени поверх фото-вещи и подошвы) */
  tinyShade(fn) {
    const L = this.lastLum;
    if (!L) return null;
    const c = this.shadeTiny || (this.shadeTiny = document.createElement('canvas'));
    if (c.width !== L.tw || c.height !== L.th) { c.width = L.tw; c.height = L.th; }
    const x = c.getContext('2d');
    const im = x.createImageData(L.tw, L.th);
    for (let i = 0; i < L.lum.length; i++) { const b = Math.max(0, Math.min(255, fn(L.lum[i]) * 255)); im.data[i * 4] = b; im.data[i * 4 + 1] = b; im.data[i * 4 + 2] = b; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0);
    return c;
  }

  finishRegion(lctx, rc) {
    lctx.save();
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(rc, 0, 0);
    lctx.restore();
    const o = this.outSize;
    if (o && (o.w !== this.layer.width || o.h !== this.layer.height)) this.ctx.drawImage(this.layer, 0, 0, o.w, o.h);
    else this.ctx.drawImage(this.layer, 0, 0);
  }

  /** Перекраска считается в уменьшенном размере (на телефоне в 4 раза меньше пикселей) и растягивается на экран */
  scaled(P, g) {
    const px = g.w * g.h;
    let k = this.fullRes ? 1 : px > 900000 ? 0.5 : px > 450000 ? 0.7 : 1;
    if (!this.fullRes && this.qScale && this.qScale < 1) k = Math.min(1, Math.max(k * this.qScale, 180 / Math.max(1, g.w)));
    this.outSize = { w: g.w, h: g.h };
    if (k === 1) return { k, P, g };
    const gs = { ...g, w: Math.round(g.w * k), h: Math.round(g.h * k), dx: g.dx * k, dy: g.dy * k, s: g.s * k };
    return { k, g: gs, P: P.map((p) => ({ x: p.x * k, y: p.y * k, v: p.v })) };
  }

  /** Верх (футболка, худи, куртка, платье): форма — ваша настоящая одежда, цвет и детали — модели */
  drawTopRecolor(P, g, { u, n, sw, sh, torso, long, bottom }, { tone = null, details = true } = {}) {
    const Q = (p, du, dn) => ({ x: p.x + u.x * du + n.x * dn, y: p.y + u.y * du + n.y * dn });
    const lerp = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
    const arms = [[L.lSh, 13, 15, 19], [L.rSh, 14, 16, 20]].sort((a, b) => P[a[0]].x - P[b[0]].x);
    // у футболки рукав заканчивается на середине плеча: предплечья (кожа или ваши длинные рукава) не трогаем
    const cutForearms = long ? null : (r) => {
      r.lineCap = 'round';
      arms.forEach(([si, ei, wi], side) => {
        if (P[si].v < 0.45) return;
        const S = P[si];
        const seen = P[ei].v >= 0.45;
        const E = seen ? P[ei] : add(add(S, n, sw * 0.8), u, (side === 0 ? -1 : 1) * sw * 0.06);
        const W = seen && P[wi].v > 0.4 ? P[wi] : add(E, { x: E.x - S.x, y: E.y - S.y }, 0.9);
        const a0 = lerp(S, E, 0.7), w1 = lerp(E, W, 1.15);
        r.lineWidth = sw * 0.36; r.beginPath(); r.moveTo(a0.x, a0.y); r.lineTo(E.x, E.y); r.lineTo(w1.x, w1.y); r.stroke();
      });
    };
    const regions = this.buildRegions(g, (r) => {
      const poly = [Q(sh, -sw * 0.95, -sw * 0.3), Q(sh, sw * 0.95, -sw * 0.3), Q(sh, sw * 0.95, bottom), Q(sh, -sw * 0.95, bottom)];
      r.beginPath(); poly.forEach((p, i) => (i ? r.lineTo(p.x, p.y) : r.moveTo(p.x, p.y))); r.closePath(); r.fill();
      arms.forEach(([si, ei, wi], side) => {
        if (P[si].v < 0.45) return;
        const S = P[si];
        const seen = P[ei].v >= 0.45;
        const E = seen ? P[ei] : add(add(S, n, sw * 0.8), u, (side === 0 ? -1 : 1) * sw * 0.06);
        const W = seen && P[wi].v > 0.4 ? P[wi] : add(E, { x: E.x - S.x, y: E.y - S.y }, 0.9);
        r.lineWidth = sw * 0.55; r.beginPath(); r.moveTo(S.x, S.y); const e1 = long ? E : lerp(S, E, 0.55); r.lineTo(e1.x, e1.y); r.stroke();
        if (long) { r.lineWidth = sw * 0.45; r.beginPath(); r.moveTo(E.x, E.y); const w1 = lerp(E, W, 0.9); r.lineTo(w1.x, w1.y); r.stroke(); }
      });
    }, (r) => {
      // вырез горловины и кисти рук (их не перекрашиваем)
      const neck = Q(sh, 0, -sw * 0.14);
      const ang = Math.atan2(u.y, u.x);
      r.beginPath(); r.ellipse(neck.x, neck.y, sw * 0.24, sw * 0.2, ang, 0, Math.PI * 2); r.fill();
      arms.forEach(([, , wi, fi]) => {
        if (P[wi].v < 0.45) return;
        const W = P[wi], F = P[fi] && P[fi].v > 0.3 ? P[fi] : W;
        const c = lerp(W, F, 0.55);
        r.beginPath(); r.arc(c.x, c.y, sw * 0.2, 0, Math.PI * 2); r.fill();
      });
    }, cutForearms);
    this.lastTopRegions = regions;
    this.paintRegions(g, tone || this.fabric || '#777777', regions, 'top', details ? (lctx, light) => this.drawTopDetails(lctx, Q, { sh, sw, torso, bottom, light }) : null);
  }

  /** Детали, по которым узнаётся модель: молния, шнурки и карман худи, стёжка пуховика, пуговицы рубашки */
  drawTopDetails(c, Q, { sh, sw, torso, bottom, light }) {
    const type = this.garmentType;
    const slug = String((this.product && this.product.slug) || '');
    const zip = type === 'jacket' || type === 'puffer' || /zip/.test(slug);
    const line = (pts, w, style, dash) => { c.save(); c.lineWidth = w; c.strokeStyle = style; c.lineCap = 'round'; if (dash) c.setLineDash(dash); c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); c.restore(); };
    // на тёмной ткани швы видны как светлые блики, на светлой — как тень
    const seam = light > 0.6 ? 'rgba(0,0,0,.28)' : light > 0.25 ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.2)';
    const top = (du, dn) => Q(sh, du, dn);
    if (zip) {
      line([top(0, -sw * 0.06), top(0, bottom)], Math.max(2, sw * 0.022), 'rgba(160,162,168,.95)');
      line([top(0, -sw * 0.06), top(0, bottom)], Math.max(1, sw * 0.01), 'rgba(40,40,44,.8)', [Math.max(2, sw * 0.012), Math.max(2, sw * 0.01)]);
    }
    if (type === 'hoodie') {
      const cord = light < 0.55 ? 'rgba(236,236,236,.95)' : 'rgba(70,70,74,.85)';
      [-1, 1].forEach((sgn) => {
        const a = top(sgn * sw * 0.09, sw * 0.02), b = top(sgn * sw * 0.12, torso * 0.42);
        line([a, b], Math.max(2, sw * 0.022), cord);
        line([b, top(sgn * sw * 0.12, torso * 0.47)], Math.max(3, sw * 0.03), 'rgba(185,185,190,.95)');
      });
      if (!zip) line([top(-sw * 0.4, torso * 0.98), top(-sw * 0.29, torso * 0.64), top(sw * 0.29, torso * 0.64), top(sw * 0.4, torso * 0.98)], Math.max(1.5, sw * 0.014), seam);
    }
    if (type === 'puffer') {
      for (let k = 0.16; k < bottom / torso - 0.05; k += 0.17) line([top(-sw * 1.1, torso * k), top(sw * 1.1, torso * k)], Math.max(1.5, sw * 0.02), light > 0.25 ? 'rgba(0,0,0,.38)' : 'rgba(255,255,255,.16)');
    }
    if (type === 'shirt') {
      line([top(0, 0), top(0, bottom)], Math.max(1, sw * 0.012), seam);
      for (let k = 0.08; k < bottom / torso; k += 0.17) { const p = top(sw * 0.025, torso * k); c.save(); c.fillStyle = light > 0.6 ? 'rgba(90,90,90,.6)' : 'rgba(230,230,230,.7)'; c.beginPath(); c.arc(p.x, p.y, Math.max(1.5, sw * 0.014), 0, Math.PI * 2); c.fill(); c.restore(); }
    }
    if (/pocket/.test(slug)) {
      const s = sw * 0.2, o = top(sw * 0.2, torso * 0.16);
      line([o, top(sw * 0.2 + s, torso * 0.16), top(sw * 0.2 + s, torso * 0.16 + s * 1.1), top(sw * 0.2, torso * 0.16 + s * 1.1), o], Math.max(1.5, sw * 0.014), seam);
    }
  }

  /** Низ (джинсы, брюки, шорты, юбка): форма — ваши настоящие брюки и ноги, цвет — модели */
  drawPantsRecolor(P, g, { u, n, hw, hip, thigh, raise, grp }) {
    const Q = (p, du, dn) => ({ x: p.x + u.x * du + n.x * dn, y: p.y + u.y * du + n.y * dn });
    const lerp = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    const regions = this.buildRegions(g, (r) => {
      const poly = [Q(hip, -hw * 1.3, -raise), Q(hip, hw * 1.3, -raise), Q(hip, hw * 1.3, thigh * 0.3), Q(hip, -hw * 1.3, thigh * 0.3)];
      r.beginPath(); poly.forEach((p, i) => (i ? r.lineTo(p.x, p.y) : r.moveTo(p.x, p.y))); r.closePath(); r.fill();
      [[L.lHip, L.lKnee, L.lAnk], [L.rHip, L.rKnee, L.rAnk]].forEach(([h, k, a]) => {
        if (P[k].v < 0.4) return;
        const H = P[h], K = P[k], A = P[a].v > 0.4 ? P[a] : { x: K.x + (K.x - H.x), y: K.y + (K.y - H.y) };
        r.lineWidth = hw * 1.15;
        r.beginPath(); r.moveTo(H.x, H.y);
        if (grp === 'shorts') { const e = lerp(H, K, 0.62); r.lineTo(e.x, e.y); }
        else if (grp === 'skirt') { const e = lerp(H, K, 0.95); r.lineTo(e.x, e.y); }
        else { r.lineTo(K.x, K.y); r.stroke(); r.lineWidth = hw * 0.95; r.beginPath(); r.moveTo(K.x, K.y); const e = lerp(K, A, 0.97); r.lineTo(e.x, e.y); }
        r.stroke();
      });
    }, (r) => {
      [15, 16].forEach((wi, i) => { if (P[wi].v < 0.45) return; const F = P[19 + i].v > 0.3 ? P[19 + i] : P[wi]; const c = lerp(P[wi], F, 0.55); r.beginPath(); r.arc(c.x, c.y, hw * 0.45, 0, Math.PI * 2); r.fill(); });
    });
    const jeans = ['jeans', 'pants'].includes(this.garmentType);
    this.paintRegions(g, this.fabric || '#4a6a8f', regions, 'pants', !jeans ? null : (lctx, light) => {
      // ширинка и пояс — по ним узнаются джинсы
      const seam = light > 0.5 ? 'rgba(0,0,0,.3)' : light > 0.2 ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.2)';
      lctx.save(); lctx.strokeStyle = seam; lctx.lineWidth = Math.max(1.5, hw * 0.03); lctx.lineCap = 'round';
      const a = Q(hip, 0, -raise * 0.75), b = Q(hip, 0, thigh * 0.22);
      lctx.beginPath(); lctx.moveTo(a.x, a.y); lctx.lineTo(b.x, b.y); lctx.stroke();
      const w1 = Q(hip, -hw * 1.2, -raise * 0.55), w2 = Q(hip, hw * 1.2, -raise * 0.55);
      lctx.beginPath(); lctx.moveTo(w1.x, w1.y); lctx.lineTo(w2.x, w2.y); lctx.stroke();
      lctx.restore();
    });
  }

  /** Фото вещи поверх перекрашенной одежды: корпус и рукава по телу, обрезка по силуэту, мягкий свет */
  drawPhotoOverBody(P, g, { A, B, u, n, sw, torso, hem, long }) {
    const [lctx, sctx] = this.layers(g);
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.filter = 'none';
    lctx.clearRect(0, 0, g.w, g.h);
    this.drawPhotoTop(lctx, P, { A, B, u, n, sw, torso, hem, long });
    // только на человеке: силуэт из нейросети фигуры
    lctx.save(); lctx.globalCompositeOperation = 'destination-in';
    if (this.maskAt) this.drawBodyMask(lctx, g); else this.drawSegMask(lctx, this.unionMask(g), g);
    lctx.restore();
    // мягкий свет с кадра (крошечная карта света, без узора старой одежды)
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.globalCompositeOperation = 'source-over'; sctx.globalAlpha = 1; sctx.filter = 'none';
    sctx.clearRect(0, 0, g.w, g.h);
    sctx.drawImage(this.layer, 0, 0);
    const shade = this.tinyShade((l) => (0.5 + (l - 0.5) * 0.55) * 1.35);
    if (shade) { sctx.save(); sctx.globalCompositeOperation = 'multiply'; sctx.globalAlpha = 0.22; sctx.imageSmoothingEnabled = true; sctx.drawImage(shade, 0, 0, g.w, g.h); sctx.restore(); }
    sctx.save(); sctx.globalCompositeOperation = 'destination-in'; sctx.drawImage(this.layer, 0, 0); sctx.restore();
    const o = this.outSize;
    if (o && (o.w !== g.w || o.h !== g.h)) this.ctx.drawImage(this.shadeC, 0, 0, o.w, o.h); else this.ctx.drawImage(this.shadeC, 0, 0);
  }

  unionMask(g) {
    const c = this.unionMaskC || (this.unionMaskC = document.createElement('canvas'));
    const w = this.clothesC ? this.clothesC.width : 1, h = this.clothesC ? this.clothesC.height : 1;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext('2d'); x.clearRect(0, 0, w, h);
    if (this.clothesC) { x.drawImage(this.clothesC, 0, 0); x.drawImage(this.skinC, 0, 0); }
    return c;
  }

  /**
   * Обувь «по фигуре»: зона стоп берётся из силуэта человека (ниже щиколоток),
   * перекрашивается в цвет модели с сохранением света и складок, подошва — своим цветом.
   */
  drawShoesFit(P, g) {
    const pr = this.product || {};
    const slug = String(pr.slug || '');
    const hiTop = /(^|-)hi($|-)|high/.test(slug);
    const hex = this.fabric || '#222222';
    const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
    const upperL = lum(hex);
    const darkSole = /air-force/.test(slug) && upperL < 0.4;
    const soleHex = darkSole ? hex : '#f1eee6';
    const feet = [[L.lAnk, L.lHeel, L.lToe, L.lKnee], [L.rAnk, L.rHeel, L.rToe, L.rKnee]].filter(([a, h, t]) => P[a].v > 0.35 && P[h].v > 0.3 && P[t].v > 0.3);
    if (!feet.length) return 0;
    const [lctx, sctx] = this.layers(g);
    if (!this.regionC) this.regionC = document.createElement('canvas');
    const rc = this.regionC;
    if (rc.width !== g.w || rc.height !== g.h) { rc.width = g.w; rc.height = g.h; }
    const rctx = rc.getContext('2d');
    rctx.setTransform(1, 0, 0, 1, 0, 0); rctx.clearRect(0, 0, g.w, g.h);
    rctx.globalCompositeOperation = 'source-over'; rctx.filter = 'none';
    rctx.strokeStyle = '#fff'; rctx.fillStyle = '#fff'; rctx.lineCap = 'round';
    const cap = (A, B, w) => { rctx.lineWidth = w; rctx.beginPath(); rctx.moveTo(A.x, A.y); rctx.lineTo(B.x, B.y); rctx.stroke(); };
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    const soles = [];
    feet.forEach(([a, h, t, k]) => {
      const A = P[a], H = P[h], T = P[t], K = P[k];
      const Lf = Math.max(Math.hypot(T.x - H.x, T.y - H.y), 10);
      cap(H, T, Lf * 0.9);
      // низкие кеды заканчиваются ниже щиколотки — брюки не трогаем
      if (hiTop) { cap(A, mid(H, T), Lf * 0.6); if (K.v > 0.3) cap(A, lerp(A, K, 0.16), Lf * 0.55); } else cap(lerp(A, mid(H, T), 0.45), mid(H, T), Lf * 0.5);
      // подошва: полоса у пола, со стороны, противоположной щиколотке
      const ux = (T.x - H.x) / Lf, uy = (T.y - H.y) / Lf;
      let nx = -uy, ny = ux;
      const m = mid(H, T);
      if ((A.x - m.x) * nx + (A.y - m.y) * ny > 0) { nx = -nx; ny = -ny; }
      soles.push({ H, T, Lf, nx, ny, ux, uy });
    });
    // только то, что на самом деле нога/обувь человека
    rctx.globalCompositeOperation = 'destination-in';
    this.drawVideoSpace(rctx, this.maskCanvas, g);
    rctx.globalCompositeOperation = 'source-over';

    // яркость своих ботинок (раз в 12 кадров) → во сколько раз осветлить/затемнить
    this.shoeTick = (this.shoeTick || 0) + 1;
    if (!this.shoeGain || this.shoeTick % 12 === 1) {
      const sc = this.sampleC || (this.sampleC = document.createElement('canvas'));
      sc.width = 48; sc.height = 48;
      const x = sc.getContext('2d', { willReadFrequently: true });
      x.clearRect(0, 0, 48, 48);
      x.globalCompositeOperation = 'source-over';
      x.save(); x.scale(48 / g.w, 48 / g.h); this.drawVideoSpace(x, this.video, g); x.restore();
      x.globalCompositeOperation = 'destination-in'; x.drawImage(rc, 0, 0, 48, 48);
      const px = x.getImageData(0, 0, 48, 48).data;
      let sum = 0, wsum = 0;
      for (let i = 0; i < px.length; i += 4) { const al = px[i + 3] / 255; if (al > 0.3) { sum += al * (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255; wsum += al; } }
      const avg = wsum > 3 ? sum / wsum : 0.3;
      const target = Math.max(0.08, upperL * 0.92);
      this.shoeGain = Math.min(6, Math.max(0.12, target / Math.max(0.04, avg)));
      // светлая модель на тёмной обуви: досветляем «экраном», чтобы складки и тени остались
      const reached = Math.min(1, avg * this.shoeGain);
      this.shoeLift = reached < target ? Math.min(0.9, (target - reached) / Math.max(0.05, 1 - reached)) : 0;
    }
    // верх: свет с кадра + цвет модели
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, g.w, g.h);
    lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1;
    // серый кадр и яркость — режимами наложения (быстро на телефоне, без фильтров canvas)
    this.drawVideoSpace(lctx, this.video, g);
    lctx.save(); lctx.globalCompositeOperation = 'saturation'; lctx.fillStyle = '#808080'; lctx.fillRect(0, 0, g.w, g.h); lctx.restore();
    const gain = this.shoeGain;
    lctx.save();
    if (gain < 1) { lctx.globalCompositeOperation = 'multiply'; const v = Math.round(gain * 255); lctx.fillStyle = `rgb(${v},${v},${v})`; }
    else { lctx.globalCompositeOperation = 'color-dodge'; const v = Math.round(Math.min(0.97, 1 - 1 / gain) * 255); lctx.fillStyle = `rgb(${v},${v},${v})`; }
    lctx.fillRect(0, 0, g.w, g.h); lctx.restore();
    if (this.shoeLift > 0) { lctx.save(); lctx.globalCompositeOperation = 'screen'; lctx.globalAlpha = this.shoeLift; lctx.fillStyle = '#ffffff'; lctx.fillRect(0, 0, g.w, g.h); lctx.restore(); }
    lctx.save(); lctx.globalCompositeOperation = 'color'; lctx.fillStyle = hex; lctx.fillRect(0, 0, g.w, g.h); lctx.restore();
    // подошва
    if (soleHex !== hex) {
      const path = new Path2D();
      soles.forEach(({ H, T, Lf, nx, ny, ux, uy }) => {
        const off = Lf * 0.17, th = Lf * 0.2;
        const p = (P0, along, across) => ({ x: P0.x + ux * along + nx * across, y: P0.y + uy * along + ny * across });
        const q = [p(H, -Lf * 0.3, off - th / 2), p(T, Lf * 0.25, off - th / 2), p(T, Lf * 0.25, off + th), p(H, -Lf * 0.3, off + th)];
        q.forEach((pt, i) => (i ? path.lineTo(pt.x, pt.y) : path.moveTo(pt.x, pt.y))); path.closePath();
      });
      lctx.save();
      lctx.clip(path);
      lctx.globalAlpha = 0.92; lctx.fillStyle = soleHex; lctx.fillRect(0, 0, g.w, g.h);
      // свет и тень пола только на подошве
      lctx.globalAlpha = 0.25; lctx.globalCompositeOperation = 'multiply';
      this.drawVideoSpace(lctx, this.video, g);
      lctx.globalCompositeOperation = 'saturation'; lctx.globalAlpha = 1; lctx.fillStyle = '#808080'; lctx.fillRect(0, 0, g.w, g.h);
      lctx.restore();
    }
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(rc, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.layer, 0, 0);
    return feet.length;
  }

  /**
   * Настоящее фото вещи на теле: корпус ставится по плечам и бёдрам,
   * а рукава вырезаются из фото и «сгибаются» по руке (плечо → локоть → запястье).
   */
  drawPhotoTop(ctx, P, { A, B, u, n, sw, torso, hem, long }) {
    const bx = this.photoBox;
    const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
    const lerp = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    // опорные точки на фото (доли от рамки вещи — подходят для курток, худи, футболок)
    const shY = bx.y + bx.h * 0.075;
    const sL = { x: bx.x + bx.w * 0.25, y: shY }, sR = { x: bx.x + bx.w * 0.75, y: shY };
    const lift = sw * 0.1;
    const len = torso * (1 + hem) + lift;
    // корпус (без рукавов)
    {
      const a = add(A, n, -lift), b = add(B, n, -lift);
      const k = (sw * 1.12) / (sR.x - sL.x);
      const ky = len / (bx.y + bx.h - shY);
      const ang = Math.atan2(u.y, u.x);
      ctx.save();
      ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.rotate(ang);
      ctx.scale(k, ky);
      ctx.translate(-(sL.x + sR.x) / 2, -shY);
      ctx.beginPath(); ctx.rect(bx.x + bx.w * 0.2, bx.y - 10, bx.w * 0.6, bx.h + 20); ctx.clip();
      ctx.drawImage(this.garment, 0, 0, 400, 500);
      ctx.restore();
    }
    // рукава: левый на фото ↔ левое на экране плечо
    const arms = [[L.lSh, 13, 15], [L.rSh, 14, 16]].sort((p, q) => P[p[0]].x - P[q[0]].x);
    const srcW = bx.w * 0.2;
    const srcSleeve = [
      { s: { x: bx.x + bx.w * 0.2, y: shY + bx.h * 0.03 }, w: { x: bx.x + bx.w * 0.1, y: bx.y + bx.h * (long ? 0.8 : 0.3) } },
      { s: { x: bx.x + bx.w * 0.8, y: shY + bx.h * 0.03 }, w: { x: bx.x + bx.w * 0.9, y: bx.y + bx.h * (long ? 0.8 : 0.3) } },
    ];
    arms.forEach(([si, ei, wi], side) => {
      if (P[si].v < 0.45) return;
      const S = P[si];
      // локоть за кадром (селфи) — рука считается опущенной вдоль тела, лишнее срежет силуэт
      const elbowSeen = P[ei].v >= 0.45;
      const E = elbowSeen ? P[ei] : add(add(S, n, sw * 0.8), u, (side === 0 ? -1 : 1) * sw * 0.06);
      const W = elbowSeen && P[wi].v > 0.4 ? P[wi] : add(E, { x: E.x - S.x, y: E.y - S.y }, 0.9);
      const src = srcSleeve[side];
      const srcM = lerp(src.s, src.w, 0.5);
      const S2 = lerp(S, E, -0.04);
      const segs = long ? [[src.s, srcM, S2, E, sw * 0.5, -0.15, 0.06], [srcM, src.w, E, lerp(E, W, 0.95), sw * 0.42, 0, 0.1]] : [[src.s, src.w, S2, lerp(S, E, 0.55), sw * 0.55, -0.15, 0.08]];
      segs.forEach(([sa, sb, da, db, dw, pre, post]) => this.mapStrip(ctx, sa, sb, srcW, da, db, dw, pre, post));
    });
  }

  /** Полоса фото вдоль оси sa→sb (ширина sw) переносится на ось da→db (ширина dw) */
  mapStrip(ctx, sa, sb, sw, da, db, dw, pre = 0, post = 0) {
    const sl = Math.hypot(sb.x - sa.x, sb.y - sa.y) || 1, dl = Math.hypot(db.x - da.x, db.y - da.y) || 1;
    const as = Math.atan2(sb.y - sa.y, sb.x - sa.x), ad = Math.atan2(db.y - da.y, db.x - da.x);
    ctx.save();
    ctx.translate(da.x, da.y);
    ctx.rotate(ad);
    ctx.scale(dl / sl, dw / sw);
    ctx.beginPath(); ctx.rect(sl * pre, -sw * 0.56, sl * (1 - pre + post), sw * 1.12); ctx.clip();
    ctx.rotate(-as);
    ctx.translate(-sa.x, -sa.y);
    ctx.drawImage(this.garment, 0, 0, 400, 500);
    ctx.restore();
  }

  finishFit(fitMode, g, lctx, sctx, hint, shade) {
    if (fitMode) {
      // 1) обрезаем одежду по силуэту тела — она «прилегает» к фигуре
      lctx.save();
      lctx.globalCompositeOperation = 'destination-in';
      lctx.filter = this.lite ? 'none' : 'blur(2px)';
      this.drawBodyMask(lctx, g);
      lctx.restore();
      // 2) переносим свет и складки с реального кадра на ткань
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, g.w, g.h);
      sctx.globalCompositeOperation = 'source-over'; sctx.globalAlpha = 1; sctx.filter = 'none';
      sctx.drawImage(this.layer, 0, 0);
      // крупные складки и свет — только с самой фигуры (фон за плечами не даёт тёмной каймы)
      const sh = this.bodyShade(g);
      if (sh) {
        sctx.save();
        sctx.globalCompositeOperation = 'multiply'; sctx.globalAlpha = shade; sctx.imageSmoothingEnabled = true;
        sctx.drawImage(sh, 0, 0, g.w, g.h);
        sctx.restore();
      }
      sctx.save();
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(this.layer, 0, 0);
      sctx.restore();
      this.ctx.drawImage(this.shadeC, 0, 0);
    }
    return hint;
  }

  /** Карта света фигуры (без фона) по силуэту человека — для мягкой тени на вещи */
  bodyShade(g) {
    if (!this.maskAt) return null;
    // свет меняется медленно: читать его с холста в каждом кадре незачем (это дорогая операция на телефоне)
    const sc = this.shadeCache, sliced = (this.poseEvery || 1) > 1;
    if (!this.fullRes && sc && sc.w === g.w && sc.h === g.h && (sliced ? this.lumTick !== this.tick && this.tick - sc.tick < 16 : this.tick - sc.tick < 2)) return sc.c;
    const { tw, th, lum } = this.lumTiny(g);
    const c = this.bodyTinyC || (this.bodyTinyC = document.createElement('canvas'));
    if (c.width !== tw || c.height !== th) { c.width = tw; c.height = th; }
    const x = c.getContext('2d', { willReadFrequently: true });
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, tw, th);
    x.save(); x.scale(tw / g.w, th / g.h); this.drawVideoSpace(x, this.maskCanvas, g); x.restore();
    const d = x.getImageData(0, 0, tw, th).data;
    const n = tw * th, a = new Float32Array(n), num = new Float32Array(n);
    let sum = 0, ws = 0;
    for (let i = 0; i < n; i++) { a[i] = d[i * 4 + 3] / 255; num[i] = lum[i] * a[i]; sum += num[i]; ws += a[i]; }
    if (ws < 1.5) return null;
    const avg = sum / ws, bn = boxBlur(num, tw, th, 1), bd = boxBlur(a, tw, th, 1), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = bd[i] > 0.03 ? bn[i] / bd[i] : avg;
    this.lastLum = { tw, th, lum: out };
    const c2 = this.tinyShade((l) => (0.5 + (l - 0.5) * 0.55) * 1.3);
    // копия: общий холст тени перерисовывают и другие части примерки
    if (c2 && !this.fullRes) {
      const keep = this.shadeKeepC || (this.shadeKeepC = document.createElement('canvas'));
      if (keep.width !== c2.width || keep.height !== c2.height) { keep.width = c2.width; keep.height = c2.height; }
      const kx = keep.getContext('2d'); kx.clearRect(0, 0, keep.width, keep.height); kx.drawImage(c2, 0, 0);
      this.shadeCache = { c: keep, w: g.w, h: g.h, tick: this.tick || 0 };
      return keep;
    }
    return c2;
  }

  /** Контур фигуры: светящаяся линия по краю силуэта и лёгкая подсветка фигуры */
  drawContour(g) {
    const m = this.maskCanvas, w = m.width, h = m.height;
    if (!w || !h || !this.maskAt) return;
    const c = this.ringC || (this.ringC = document.createElement('canvas'));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
    const r = Math.max(1, Math.round(w / 220));
    for (const [ox, oy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) x.drawImage(m, ox, oy);
    x.globalCompositeOperation = 'destination-out'; x.drawImage(m, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#5a78ff'; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
    const ctx = this.ctx;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.12; this.drawVideoSpace(ctx, m, g);
    ctx.globalAlpha = 1; this.drawVideoSpace(ctx, c, g);
    ctx.restore();
  }

  /**
   * Где человек на «чистом» кадре (rawFrame): центр корпуса и верх головы в долях кадра —
   * чтобы для нейросети вырезать кадр 3:4 вокруг человека, а не по центру.
   */
  poseHint() {
    const lm = this.smooth;
    const vw = this.video.videoWidth || 1, vh = this.video.videoHeight || 1;
    const h = poseHintFrom(lm, vw, vh);
    if (h && this.facing === 'user') h.cx = 1 - h.cx; // снимок для AI отражён как зеркало
    return h;
  }

  /**
   * Годится ли текущий кадр для AI-фото. Для верха: голова, оба плеча и талия в кадре, человек не вплотную и стоит ровно.
   * { ready, issue }: issue — 'NO_BODY' | 'SHOULDERS' | 'STEP_BACK' | 'FACE' | 'FULL_BODY' | 'FEET' | 'HOLD'.
   * Если нейросеть позы не загрузилась, проверять нечем: { ready: true, unknown: true }.
   */
  shotCheck() {
    if (!this.landmarker) return { ready: true, unknown: true };
    const lm = this.smooth;
    if (!lm) return { ready: false, issue: 'NO_BODY' };
    const v = (i) => (lm[i] ? lm[i].visibility ?? 1 : 0);
    const inside = (i, m = 0.02) => lm[i].x > m && lm[i].x < 1 - m && lm[i].y > m && lm[i].y < 1 - m;
    const grp = this.group;
    let issue = null;
    if (grp === 'pants' || grp === 'shorts' || grp === 'skirt') {
      if (v(23) < 0.5 || v(24) < 0.5) issue = 'STEP_BACK';
      else if (v(25) < 0.5 || v(26) < 0.5 || (grp === 'pants' && (v(27) < 0.45 || v(28) < 0.45))) issue = 'FULL_BODY';
    } else if (grp === 'shoes') {
      if (v(27) < 0.45 || v(28) < 0.45) issue = 'FEET';
    } else if (v(11) < 0.6 || v(12) < 0.6 || !inside(11) || !inside(12)) issue = 'SHOULDERS';
    else if (Math.abs(lm[11].x - lm[12].x) > 0.62) issue = 'STEP_BACK'; // плечи почти во всю ширину кадра — слишком близко
    else if (v(23) < 0.5 || v(24) < 0.5 || lm[23].y > 0.99 || lm[24].y > 0.99) issue = 'STEP_BACK';
    else if (v(0) < 0.5 || lm[0].y < 0.04) issue = 'FACE';
    // стоит ли ровно: насколько сдвинулся центр плеч с прошлой проверки
    if (lm[11] && lm[12]) {
      const now = performance.now();
      const c = { x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2, at: now };
      const p = this.shotRef;
      const moving = !!p && now - p.at < 1200 && Math.hypot(c.x - p.x, c.y - p.y) > 0.03;
      if (!p || moving || now - p.at > 300) this.shotRef = c;
      if (!issue && moving) issue = 'HOLD';
    }
    return { ready: !issue, issue };
  }

  /** Кадр с наложением (AR-результат) */
  snapshot(type = 'image/jpeg', q = 0.9) { return this.canvas.toDataURL(type, q); }

  /** Чистый кадр камеры без наложения — для AI-генерации */
  rawFrame(maxSide = 1024) {
    const v = this.video;
    const k = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    const ctx = c.getContext('2d');
    if (this.facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  }
}

/** Центр корпуса и верх головы (доли снимка) по 33 точкам позы */
export function poseHintFrom(lm, w, h) {
  const vis = (i) => lm && lm[i] && (lm[i].visibility ?? 1) > 0.45;
  if (!vis(11) || !vis(12)) return null;
  const swPx = Math.hypot((lm[11].x - lm[12].x) * w, (lm[11].y - lm[12].y) * h);
  const heads = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(vis).map((i) => lm[i].y);
  const shY = (lm[11].y + lm[12].y) / 2;
  const top = (heads.length ? Math.min(...heads) : shY - (swPx * 0.9) / h) - (swPx * 0.5) / h;
  return { cx: (lm[11].x + lm[12].x) / 2, top: Math.max(0, top) };
}

/** Изображение изделия для AI: реальное фото варианта (если загружено) или силуэт в цвете варианта на белом фоне */
export async function garmentForAi(product, color) {
  const real = color.images.find((i) => i.kind === 'cutout') || color.images.find((i) => i.kind === 'upload') || color.images.find((i) => i.kind === 'photo');
  const src = real ? real.url : media(`/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`);
  const img = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = 768; c.height = 960;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  const s = Math.min(c.width / (img.naturalWidth || 400), c.height / (img.naturalHeight || 500));
  const w = (img.naturalWidth || 400) * s, h = (img.naturalHeight || 500) * s;
  ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return c.toDataURL('image/jpeg', 0.92);
}

/** Что надевать: PNG без фона → официальное фото (фон уберётся) → нарисованная вещь */
export function garmentSource(product, color) {
  const imgs = (color && color.images) || [];
  const cut = imgs.find((i) => i.kind === 'cutout');
  const official = !cut && imgs.find((i) => i.kind === 'upload');
  if (cut || official) return { src: (cut || official).url, productPhoto: true };
  return { src: `/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`, productPhoto: false };
}

/** Вещь, подготовленная для ручной примерки по фото (без фона, рамка 4:5) */
export async function garmentPreview(src, type, productPhoto) {
  if (!productPhoto) return src;
  const img = await loadImage(src);
  return prepareProductPhoto(img, GROUP[type] || 'top').toDataURL('image/png');
}

/**
 * AI-посадка на фото: нейросеть находит 33 точки тела и силуэт человека на снимке,
 * затем вещь садится по плечам, рукавам и талии, обрезается по фигуре и получает свет с фото.
 * Возвращает { ok, image } или { ok: false, code } — тогда остаётся ручная посадка.
 */
export async function fitOnPhoto(photoSrc, { src, type, hex, productPhoto, product = null }) {
  const img = await loadImage(photoSrc);
  const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const frame = document.createElement('canvas'); frame.width = w; frame.height = h;
  frame.getContext('2d').drawImage(img, 0, 0, w, h);
  frame.videoWidth = w; frame.videoHeight = h; // «видео» из одного кадра
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const engine = new TryOnEngine(frame, out);
  engine.facing = 'environment';
  const g = { w, h, vw: w, vh: h, s: 1, dx: 0, dy: 0, mirror: false };
  engine.layout = () => g;
  await engine.setGarment(src, type, hex, { productPhoto, product });
  let res;
  try { res = await stillPose(frame); } catch (e) { return { ok: false, code: e.code || 'MODEL_FAILED' }; }
  const lm = firstPose(res);
  const mask = res && res.segmentationMasks && res.segmentationMasks[0];
  if (lm && mask) engine.updateMask(mask);
  try { mask && mask.close && mask.close(); } catch { /* old API */ }
  if (!lm) return { ok: false, code: 'NO_BODY' };
  const pose = poseHintFrom(lm, w, h);
  // где на фото одежда и кожа — тогда вещь «перекрашивает» вашу настоящую одежду
  engine.fullRes = true; // фото считаем в полном качестве
  if (GROUP[type] !== 'shoes') {
    try { engine.segmenter = await loadSegmenter('IMAGE'); engine.runSeg(frame, true); } catch { /* без неё — обычная посадка */ }
  }
  const P = lm.map((p) => engine.toScreen(p, g));
  const ctx = out.getContext('2d');
  ctx.drawImage(frame, 0, 0, w, h);
  const hint = engine.drawGarment(P, g);
  if (hint === 'SHOULDERS' || hint === 'STEP_BACK' && GROUP[type] !== 'top' || hint === 'FULL_BODY' || hint === 'FEET' || hint === 'FACE') return { ok: false, code: 'POSE_' + hint, pose };
  return { ok: true, image: out.toDataURL('image/jpeg', 0.92), hint, pose };
}

/* ---------- Вещь с фото на витрине → вещь на белом фоне (вход для нейросетей) ---------- */

const HEM_K = { tshirt: 0.12, longsleeve: 0.12, shirt: 0.16, hoodie: 0.14, jacket: 0.24, puffer: 0.2 };
const cutCache = new Map();

/**
 * На витрине вещь показана на человеке. Нейросетям примерки (IDM-VTON, Leffa, CatVTON, Decart) нужна
 * сама вещь на чистом фоне — иначе они получают рисунок без фактуры и логотипа.
 * Вырезаем верх прямо в браузере:
 *  1) поза модели на фото: плечи и бёдра;
 *  2) нейросеть сегментации отмечает, где одежда;
 *  3) низ отрезается: по смене цвета (футболка → джинсы) или чуть ниже линии бёдер;
 *     остаётся связная область от груди — вместе с рукавами, воротником и капюшоном;
 *  4) рука или ремень сумки поперёк корпуса закрашиваются тканью (вырез у шеи не трогаем);
 *  5) вещь ставится на белый фон 768×1024.
 * Возвращает canvas (в canvas.cut — что получилось) или null: тогда берётся рисунок вещи.
 */
export function garmentFromPhoto(src, type = 'hoodie') {
  const key = `${type}|${src}`;
  if (!cutCache.has(key)) {
    const job = cutFromPhoto(src, type).catch(() => null);
    cutCache.set(key, job);
    job.then((c) => { if (!c) setTimeout(() => cutCache.delete(key), 30000); }); // сбой сети — позже попробуем снова
  }
  return cutCache.get(key);
}

async function cutFromPhoto(src, type) {
  if ((GROUP[type] || 'top') !== 'top') return null;
  const img = await loadImage(src);
  const k = Math.min(1, 1280 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.round((img.naturalWidth || 1) * k), h = Math.round((img.naturalHeight || 1) * k);
  if (w < 240 || h < 240) return null;
  const base = document.createElement('canvas'); base.width = w; base.height = h;
  const bx = base.getContext('2d', { willReadFrequently: true });
  bx.drawImage(img, 0, 0, w, h);
  let pix;
  try { pix = bx.getImageData(0, 0, w, h); } catch { return null; } // чужой сайт не разрешил читать картинку

  // 1) поза модели
  const res = await stillPose(base);
  closeMasks(res);
  const lm = firstPose(res);
  if (!lm) return null;

  // 2) где одежда
  const seg = await loadSegmenter('IMAGE');
  const cls = await segmentStill(seg, base);
  if (!cls) return null;
  let max = 0;
  for (let i = 0; i < cls.arr.length; i += 97) if (cls.arr[i] > max) max = cls.arr[i];
  const scale = max > 6 ? 5 / 255 : 1;

  // рабочая сетка с пропорциями снимка (у маски нейросети они свои): геометрия считается без искажений
  const gk = Math.min(1, 384 / Math.max(w, h));
  const gw = Math.max(8, Math.round(w * gk)), gh = Math.max(8, Math.round(h * gk)), N = gw * gh;
  const cl = new Uint8Array(N), front = new Uint8Array(N); // одежда; то, что может её заслонять: кожа тела, волосы, аксессуары
  let count = 0;
  for (let y = 0; y < gh; y++) {
    const my = Math.min(cls.h - 1, Math.floor(((y + 0.5) * cls.h) / gh));
    for (let x = 0; x < gw; x++) {
      const raw = cls.arr[my * cls.w + Math.min(cls.w - 1, Math.floor(((x + 0.5) * cls.w) / gw))];
      const c = scale === 1 ? raw : Math.round(raw * scale);
      if (c === SEG.clothes) { cl[y * gw + x] = 1; count++; } else if (c === SEG.skin || c === 1 || c === 5) front[y * gw + x] = 1;
    }
  }
  if (count < N * 0.02) return null;
  const sm = document.createElement('canvas'); sm.width = gw; sm.height = gh;
  const sx = sm.getContext('2d', { willReadFrequently: true });
  sx.imageSmoothingQuality = 'high';
  sx.drawImage(base, 0, 0, gw, gh);
  const sd = sx.getImageData(0, 0, gw, gh).data;

  // оси корпуса: t — вдоль корпуса (0 у плеч, 1 у бёдер), u — поперёк (в точках сетки)
  const pt = (i) => ({ x: lm[i].x * gw, y: lm[i].y * gh, v: lm[i].visibility ?? 1 });
  const seen = (p) => p.v > 0.45;
  let A = pt(11), B = pt(12);
  if (!seen(A) || !seen(B)) return null;
  if (B.x < A.x) { const t = A; A = B; B = t; }
  const sw = Math.hypot(B.x - A.x, B.y - A.y);
  const sh = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const HA = pt(23), HB = pt(24), hips = seen(HA) && seen(HB);
  let ey = hips ? { x: (HA.x + HB.x) / 2 - sh.x, y: (HA.y + HB.y) / 2 - sh.y } : { x: -(B.y - A.y), y: B.x - A.x };
  if (ey.y < 0) ey = { x: -ey.x, y: -ey.y };
  const el = Math.hypot(ey.x, ey.y) || 1;
  ey = { x: ey.x / el, y: ey.y / el };
  const torso = hips ? el : Math.max(sw * 1.5, gh * 0.22);
  const ex = { x: ey.y, y: -ey.x };
  const profile = sw < torso * 0.3; // модель стоит боком: ширины плеч почти нет, корпус считаем только по маске
  const T = (x, y) => ((x - sh.x) * ey.x + (y - sh.y) * ey.y) / torso;
  const U = (x, y) => (x - sh.x) * ex.x + (y - sh.y) * ex.y;

  // 3) где кончается вещь: полоса за полосой вниз по корпусу — другой цвет или уже не одежда.
  //    Рука или ремень сумки поперёк корпуса — не низ вещи: ниже снова идёт та же ткань.
  let hem = 1 + (HEM_K[type] ?? 0.14), hemBy = 'pose';
  if (hips && !profile) {
    const half = sw * 0.3;
    const stat = (t0, t1) => {
      let n = 0, c = 0, r = 0, g = 0, b = 0, q = 0;
      const ya = sh.y + ey.y * torso * t0, yb = sh.y + ey.y * torso * t1;
      const y0 = Math.max(0, Math.floor(Math.min(ya, yb) - half)), y1 = Math.min(gh - 1, Math.ceil(Math.max(ya, yb) + half));
      for (let y = y0; y <= y1; y++) for (let x = 0; x < gw; x++) {
        const t = T(x, y);
        if (t < t0 || t >= t1 || Math.abs(U(x, y)) > half) continue;
        n++;
        const i = y * gw + x;
        if (!cl[i]) continue;
        c++; r += sd[i * 4]; g += sd[i * 4 + 1]; b += sd[i * 4 + 2];
        q += sd[i * 4] ** 2 + sd[i * 4 + 1] ** 2 + sd[i * 4 + 2] ** 2;
      }
      if (!c) return { n, c, cover: 0 };
      const m = [r / c, g / c, b / c];
      return { n, c, cover: n ? c / n : 0, m, sd: Math.sqrt(Math.max(0, q / c - (m[0] ** 2 + m[1] ** 2 + m[2] ** 2))) };
    };
    const ref = stat(0.2, 0.5);
    if (ref.c >= 12) {
      const thr = Math.max(55, ref.sd * 2.6), step = 0.04, t0 = 0.56;
      // по каждой полосе: 1 — та же ткань, -1 — другая вещь или не одежда, 0 — полоса за краем снимка
      const band = [];
      for (let t = t0; t < 1.4; t += step) {
        const st = stat(t, t + step);
        if (st.n <= 3) band.push(0);
        else band.push(st.cover >= 0.35 && Math.hypot(st.m[0] - ref.m[0], st.m[1] - ref.m[1], st.m[2] - ref.m[2]) <= thr ? 1 : -1);
      }
      for (let k = 0; k + 1 < band.length; k++) {
        if (band[k] !== -1 || band[k + 1] !== -1) continue;
        let again = false; // та же ткань появляется ниже (две полосы подряд) — значит, это было перекрытие
        for (let j = k + 2; j + 1 < band.length; j++) if (band[j] === 1 && band[j + 1] === 1) { again = true; break; }
        if (!again) { hem = t0 + k * step; hemBy = 'color'; break; }
      }
    }
    hem = Math.min(1.4, Math.max(0.6, hem));
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (cl[y * gw + x] && T(x, y) > hem) cl[y * gw + x] = 0;
  }

  // 4) рука, ремень сумки или прядь волос поверх корпуса закрывают ткань: вещь под ними цельная, закрашиваем.
  //    Фон сюда не попадает (нужен класс «кожа/волосы/аксессуар»), вырез у шеи остаётся вырезом
  //    (кожа, которая тянется вниз от верхнего края корпуса).
  const N4 = (i, x) => [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i >= gw ? i - gw : -1, i < N - gw ? i + gw : -1];
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  const cand = new Uint8Array(N);
  if (!profile) {
    const tTop = (sw * 0.3) / torso, tBot = hem - 0.03, half = sw * 0.5;
    const inside = (x, y) => { const t = T(x, y); return t >= tTop && t <= tBot && Math.abs(U(x, y)) <= half; };
    const neck = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!front[i]) continue;
      const x = i % gw, y = (i - x) / gw, t = T(x, y);
      if (t >= tTop && t < tTop + 2 / torso && Math.abs(U(x, y)) <= sw * 0.3) { neck[i] = 1; queue[qt++] = i; }
    }
    while (qh < qt) {
      const i = queue[qh++], x = i % gw;
      for (const j of N4(i, x)) {
        if (j < 0 || !front[j] || neck[j]) continue;
        const jx = j % gw;
        if (inside(jx, (j - jx) / gw)) { neck[j] = 1; queue[qt++] = j; }
      }
    }
    for (let i = 0; i < N; i++) {
      if (!front[i] || neck[i]) continue;
      const x = i % gw;
      if (inside(x, (i - x) / gw)) cand[i] = 1;
    }
  }

  // связная область от груди: рукава, воротник и капюшон остаются, отдельные вещи отпадают
  const chest = { x: sh.x + ey.x * torso * 0.35, y: sh.y + ey.y * torso * 0.35 };
  let seed = -1, best = Infinity;
  const rad = Math.max(3, Math.round(Math.max(sw, torso * 0.4) * 0.35));
  for (let y = Math.max(0, Math.round(chest.y - rad)); y <= Math.min(gh - 1, Math.round(chest.y + rad)); y++) {
    for (let x = Math.max(0, Math.round(chest.x - rad)); x <= Math.min(gw - 1, Math.round(chest.x + rad)); x++) {
      if (!cl[y * gw + x]) continue;
      const d = (x - chest.x) ** 2 + (y - chest.y) ** 2;
      if (d < best) { best = d; seed = y * gw + x; }
    }
  }
  if (seed < 0) return null;
  const keep = new Uint8Array(N), fill = new Uint8Array(N), seenCell = new Uint8Array(N);
  let kept = 0, filled = 0;
  qh = 0; qt = 0;
  seenCell[seed] = 1; queue[qt++] = seed;
  while (qh < qt) {
    const i = queue[qh++], x = i % gw;
    if (cl[i]) { keep[i] = 1; kept++; } else { fill[i] = 1; filled++; }
    for (const j of N4(i, x)) if (j >= 0 && !seenCell[j] && (cl[j] || cand[j])) { seenCell[j] = 1; queue[qt++] = j; }
  }
  if (kept < N * 0.012) return null;
  if (filled > kept * 0.6) return null; // «закрытого» больше, чем ткани — маске нельзя верить, пусть будет рисунок
  if (filled) {
    // Цвет заплатки — средний цвет ткани вокруг. Источник — только «чистая» ткань: клетки не ближе двух
    // от края вещи (на самом краю цвет смешан с кожей или фоном). Сначала берём близкую ткань, для середины
    // широкой заплатки — всё более дальнюю.
    let solid = Uint8Array.from(keep);
    for (let pass = 0; pass < 2; pass++) {
      const next = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        if (!solid[i]) continue;
        const x = i % gw;
        next[i] = N4(i, x).every((j) => j >= 0 && solid[j]) ? 1 : 0;
      }
      solid = next;
    }
    // красим саму заплатку и узкую кайму ткани вокруг неё (там цвет смешан с рукой)
    let paint = Uint8Array.from(fill);
    for (let pass = 0; pass < 2; pass++) {
      const next = Uint8Array.from(paint);
      for (let i = 0; i < N; i++) {
        if (paint[i] || !keep[i]) continue;
        const x = i % gw;
        if (N4(i, x).some((j) => j >= 0 && paint[j])) next[i] = 1;
      }
      paint = next;
    }
    const chan = (o) => { const f = new Float32Array(N); for (let i = 0; i < N; i++) if (solid[i]) f[i] = sd[i * 4 + o]; return f; };
    const wgt = Float32Array.from(solid), cr = chan(0), cg = chan(1), cb = chan(2);
    const col = new Float32Array(N * 3), has = new Uint8Array(N);
    for (const r of [6, 18, 54, 160]) {
      const W = boxSum(wgt, gw, gh, r), R = boxSum(cr, gw, gh, r), G = boxSum(cg, gw, gh, r), B = boxSum(cb, gw, gh, r);
      let left = 0;
      for (let i = 0; i < N; i++) {
        if (!paint[i] || has[i]) continue;
        if (W[i] >= 3) { has[i] = 1; col[i * 3] = R[i] / W[i]; col[i * 3 + 1] = G[i] / W[i]; col[i * 3 + 2] = B[i] / W[i]; } else left++;
      }
      if (!left) break;
    }
    const d = pix.data;
    for (let y = 0; y < h; y++) {
      const gy = Math.min(gh - 1, Math.floor(((y + 0.5) * gh) / h));
      for (let x = 0; x < w; x++) {
        const gi = gy * gw + Math.min(gw - 1, Math.floor(((x + 0.5) * gw) / w));
        if (!paint[gi] || !has[gi]) continue;
        const o = (y * w + x) * 4;
        d[o] = col[gi * 3]; d[o + 1] = col[gi * 3 + 1]; d[o + 2] = col[gi * 3 + 2];
      }
    }
  }

  // 5) вещь без фона → на белый лист 768×1024
  let a = new Float32Array(N), x0 = gw, y0 = gh, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    if (!keep[i] && !fill[i]) continue;
    a[i] = 1;
    const x = i % gw, y = (i - x) / gw;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < x0 || y1 < y0) return null;
  a = boxBlur(a, gw, gh, 1);
  const tex = document.createElement('canvas');
  cutGarment(pix, a, gw, gh, tex);
  const fx = w / gw, fy = h / gh;
  const bxs = Math.max(0, (x0 - 1) * fx), bys = Math.max(0, (y0 - 1) * fy);
  const bw = Math.min(w, (x1 + 2) * fx) - bxs, bh = Math.min(h, (y1 + 2) * fy) - bys;
  if (bw < 150 || bh < 150) return null; // вещь на фото слишком мелкая — после увеличения будет мыло
  const out = document.createElement('canvas'); out.width = 768; out.height = 1024;
  const ox = out.getContext('2d');
  ox.fillStyle = '#ffffff'; ox.fillRect(0, 0, 768, 1024);
  ox.imageSmoothingQuality = 'high';
  const s = Math.min(700 / bw, 940 / bh);
  ox.drawImage(tex, bxs, bys, bw, bh, (768 - bw * s) / 2, (1024 - bh * s) / 2, bw * s, bh * s);
  out.cut = { hem: Math.round(hem * 100) / 100, hemBy, filled, area: Math.round((kept / N) * 1000) / 1000, profile, scale: Math.round(s * 100) / 100 };
  return out;
}
