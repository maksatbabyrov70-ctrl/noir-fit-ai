/**
 * Настоящая генеративная AI-примерка (без своего сервера): открытые нейросети на Hugging Face
 * (бесплатные GPU ZeroGPU). Нейросеть заново рисует человека в выбранной вещи: складки, свет, посадка.
 *   верх   → IDM-VTON, затем Leffa, затем CatVTON (если предыдущая недоступна)
 *   низ    → Leffa (DressCode), затем CatVTON
 *   платье → Leffa (DressCode), затем CatVTON
 *
 * Что делается для надёжности:
 *  • перед запуском проверяется статус каждого Space на Hugging Face (работает / спит / сломан) —
 *    сломанные пропускаются, у CatVTON есть рабочее зеркало;
 *  • сетевые сбои — одна повторная попытка, затем следующая модель;
 *  • лимит бесплатных GPU (ZeroGPU) распознаётся по ответу: если оставшихся секунд хватит
 *    «более лёгкой» модели — пробуем её, иначе честно сообщаем, сколько ждать;
 *  • прогресс: очередь, ожидаемое время, шаги генерации (если Space их сообщает); генерацию можно отменить;
 *  • свой токен Hugging Face (необязательно) хранится только в этом браузере и увеличивает дневной лимит.
 *
 * Ограничения: фото уходит на сервер Hugging Face, 30–90 секунд, лимит без входа — около 2 минут GPU в день.
 *
 * Если пользователь подключил свой ключ Google Gemini (gemini.js) — сначала пробуем Gemini: он мощнее,
 * умеет и обувь с аксессуарами и не упирается в дневной лимит (но платный). Не получилось — бесплатные модели.
 */
import { GROUP, loadImage, prepareProductPhoto, garmentFromPhoto } from './tryon-engine.js';
import { media } from './format.js';
import * as lite from './gradio-lite.js';
import { geminiKey, geminiTryOn, personFrame } from './gemini.js';

const CLIENT_URLS = ['https://cdn.jsdelivr.net/npm/@gradio/client@1/+esm', 'https://esm.sh/@gradio/client@1'];
const HF_API = 'https://huggingface.co/api/spaces/';
let clientMod = null;

const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

async function gradio() {
  if (typeof window !== 'undefined' && window.__NOIR_TEST_GRADIO) return window.__NOIR_TEST_GRADIO;
  if (clientMod) return clientMod;
  let last;
  for (const u of CLIENT_URLS) {
    try {
      const m = await import(/* webpackIgnore: true */ u);
      if (m && m.Client && m.handle_file) { clientMod = m; return m; }
    } catch (e) { last = e; }
  }
  throw err('VTON_NETWORK', { cause: last });
}

/** Свой токен Hugging Face (необязательно): хранится только в этом браузере, уходит только в Hugging Face */
const TOKEN_KEY = 'noir_hf_token';
export const hfToken = {
  get() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } },
  set(v) { try { const s = String(v || '').trim(); if (s) localStorage.setItem(TOKEN_KEY, s); else localStorage.removeItem(TOKEN_KEY); } catch { /* приватный режим */ } },
  valid(v) { return /^hf_[A-Za-z0-9]{20,}$/.test(String(v || '').trim()); },
};

const toBlob = (canvas, type = 'image/jpeg', q = 0.92) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('BLOB'))), type, q));
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(err('VTON_CANCELLED')); }, { once: true });
});
const withTimeout = (p, ms, code) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(err(code)), ms))]);

/**
 * Фото человека → 768×1024 (3:4) без искажений. Кадр берётся вокруг человека:
 * hint = { cx, top } в долях снимка (центр корпуса и верх головы), если поза известна.
 */
export async function personBlob(src, hint = null) {
  const img = await loadImage(src);
  const W = img.naturalWidth, H = img.naturalHeight;
  let cw = W, ch = Math.round(W * 4 / 3), x0 = 0, y0 = 0;
  if (ch > H) { ch = H; cw = Math.round(H * 3 / 4); }
  const cx = hint && Number.isFinite(hint.cx) ? hint.cx * W : W / 2;
  x0 = Math.round(Math.min(W - cw, Math.max(0, cx - cw / 2)));
  if (H > ch) {
    // высокое фото: голова и плечи важнее ног — держим верх кадра
    const top = hint && Number.isFinite(hint.top) ? hint.top * H - ch * 0.06 : (H - ch) * 0.22;
    y0 = Math.round(Math.min(H - ch, Math.max(0, top)));
  }
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, x0, y0, cw, ch, 0, 0, 768, 1024);
  return { blob: await toBlob(c), preview: c.toDataURL('image/jpeg', 0.9) };
}

/** Лист 768×1024 с вещью по центру (так нейросети примерки видели вещи при обучении) */
function onSheet(src) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 768, 1024);
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const s = Math.min(700 / sw, 960 / sh);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, (768 - sw * s) / 2, (1024 - sh * s) / 2, sw * s, sh * s);
  return c;
}

/** Рисунок вещи в цвете варианта — когда фото нет или его не удалось прочитать */
async function drawingSheet(product, color) {
  return onSheet(await loadImage(media(`/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`)));
}

/** Фото с витрины в размере, которого хватает, чтобы вырезать вещь (в карточке товара оно меньше) */
const shopPhotoUrl = (url) => String(url).replace(/([?&])w=\d+/, '$1w=1280');

/**
 * Изображение вещи для нейросетей примерки (бесплатные модели и живое видео Decart):
 *   'photo'   — официальное фото товара из админки (без фона);
 *   'catalog' — вещь вырезана с фото на витрине, где она на модели (см. garmentFromPhoto);
 *   'drawing' — рисунок вещи в цвете варианта: фото нет или вырезать не получилось.
 * kind попадает в подпись под результатом — покупатель видит, что именно ушло в нейросеть.
 * Возвращает { canvas, blob, kind }.
 */
export async function garmentInput(product, color, { cut = true } = {}) {
  const imgs = (color && color.images) || [];
  const real = imgs.find((i) => i.kind === 'cutout') || imgs.find((i) => i.kind === 'upload');
  let canvas = null, kind = 'drawing';
  if (real) {
    try { canvas = onSheet(prepareProductPhoto(await loadImage(real.url), GROUP[product.type] || 'top')); kind = 'photo'; } catch { /* ниже — другие источники */ }
  }
  const shop = !canvas && cut && imgs.find((i) => i.kind === 'photo');
  if (shop) {
    // нейросети позы и сегментации грузятся из сети: если долго — не держим генерацию, берём рисунок
    try { canvas = await withTimeout(garmentFromPhoto(shopPhotoUrl(shop.url), product.type), 25000, 'CUT_TIMEOUT'); } catch { canvas = null; }
    if (canvas) kind = 'catalog';
  }
  if (!canvas) { canvas = await drawingSheet(product, color); kind = 'drawing'; }
  return { canvas, blob: await toBlob(canvas), kind };
}

/** Только файл изображения вещи (для живого видео Decart) */
export async function garmentBlob(product, color) { return (await garmentInput(product, color)).blob; }

/**
 * Для Gemini — то фото вещи, которое видит покупатель: официальное (без фона), иначе фото с витрины целиком
 * (Gemini сам берёт с него только вещь, даже если она на модели). Не загрузилось (сеть, CORS) — рисунок вещи.
 * kind: 'photo' | 'catalog' | 'drawing' — для честной подписи у результата.
 */
async function garmentForGemini(product, color) {
  const imgs = (color && color.images) || [];
  if (imgs.some((i) => i.kind === 'cutout' || i.kind === 'upload')) { const g = await garmentInput(product, color, { cut: false }); return { blob: g.blob, kind: g.kind }; }
  const shop = imgs.find((i) => i.kind === 'photo');
  if (shop) {
    try {
      const img = await withTimeout(loadImage(shop.url), 12000, 'IMG');
      const W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, 1024 / Math.max(W, H));
      const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
      const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      return { blob: await toBlob(c), kind: 'catalog' }; // «грязный» холст (нет CORS) бросит ошибку — тогда рисунок
    } catch { /* ниже — рисунок */ }
  }
  return { blob: await toBlob(await drawingSheet(product, color)), kind: 'drawing' };
}

/** Пустой прозрачный слой (CatVTON ждёт слой маски; пустой → маска строится автоматически) */
let blankLayer = null;
async function blank() {
  if (blankLayer) return blankLayer;
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  blankLayer = await toBlob(c, 'image/png');
  return blankLayer;
}

const TYPE_EN = { tshirt: 'short sleeve T-shirt', longsleeve: 'long sleeve top', shirt: 'shirt', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer jacket', jeans: 'jeans', pants: 'trousers', shorts: 'shorts', dress: 'dress', skirt: 'skirt' };
/** Короткое описание вещи для нейросети: цвет и тип («black hoodie»). Бренд не пишем — модель может дорисовать случайную надпись. */
export const garmentDesc = (product, color) => `${String((color && color.name && color.name.en) || '').toLowerCase()} ${TYPE_EN[product.type] || 'garment'}`.trim();

/**
 * Нейросети. gpu — сколько секунд GPU Space просит у ZeroGPU на один запуск (так он списывает лимит),
 * expect — обычное время генерации без очереди (для полосы прогресса).
 * spaces — основной Space и зеркала с тем же API (официальный CatVTON сейчас сломан у автора).
 */
export const VTON_MODELS = {
  idm: {
    name: 'IDM-VTON', spaces: ['yisol/IDM-VTON'], api: '/tryon', gpu: 60, expect: 45,
    args: ({ f, person, garment, desc }) => [{ background: f(person), layers: [], composite: null }, f(garment), desc, true, false, 30, 42],
  },
  leffa: {
    name: 'Leffa', spaces: ['franciszzj/Leffa'], api: '/leffa_predict_vt', gpu: 120, expect: 35,
    args: ({ f, person, garment, grp }) => [f(person), f(garment), false, 30, 2.5, 42,
      grp === 'top' ? 'viton_hd' : 'dress_code',
      grp === 'top' ? 'upper_body' : grp === 'dress' ? 'dresses' : 'lower_body', false],
  },
  catvton: {
    name: 'CatVTON', spaces: ['zhengchong/CatVTON', 'multimodalart/CatVTON-zerogpu'], api: '/submit_function', gpu: 120, expect: 40,
    args: ({ f, person, garment, grp, layer }) => [{ background: f(person), layers: [f(layer)], composite: null }, f(garment),
      grp === 'top' ? 'upper' : grp === 'dress' ? 'overall' : 'lower', 30, 2.5, 42, 'result only'],
  },
};
const ORDER = { top: ['idm', 'leffa', 'catvton'], dress: ['leffa', 'catvton'], pants: ['leffa', 'catvton'], shorts: ['leffa', 'catvton'], skirt: ['leffa', 'catvton'] };

export const vtonGroup = (type) => GROUP[type] || 'top';
/** Умеют ли бесплатные нейросети эту вещь (обувь и аксессуары — нет) */
export const vtonSupports = (product) => !!ORDER[vtonGroup(product && product.type)];
/** Можно ли сгенерировать примерку этой вещи: бесплатные модели или подключённый Gemini (он умеет всё) */
export const aiSupports = (product) => vtonSupports(product) || !!geminiKey.get();
export const vtonModelsFor = (type) => (ORDER[vtonGroup(type)] || []).map((k) => VTON_MODELS[k].name);

/* ---------- статус Space на Hugging Face ---------- */
const BROKEN = ['RUNTIME_ERROR', 'BUILD_ERROR', 'CONFIG_ERROR', 'NO_APP_FILE', 'PAUSED', 'STOPPED', 'DELETING'];
const statusCache = new Map();

/** Стадия Space: RUNNING | SLEEPING | BUILDING | RUNTIME_ERROR | PAUSED | … | UNKNOWN (не удалось узнать) */
export async function spaceStatus(space, { fresh = false } = {}) {
  if (typeof window !== 'undefined' && window.__NOIR_TEST_HF_STATUS) return window.__NOIR_TEST_HF_STATUS(space);
  const c = statusCache.get(space);
  if (!fresh && c && Date.now() - c.at < 120000) return c.value;
  let value = { stage: 'UNKNOWN' };
  try {
    const r = await withTimeout(fetch(`${HF_API}${space}/runtime`, { cache: 'no-store' }), 8000, 'TIMEOUT');
    if (r.ok) {
      const j = await r.json();
      value = { stage: String(j.stage || 'UNKNOWN').toUpperCase(), hardware: j.hardware && (j.hardware.current || j.hardware.requested) };
    }
  } catch { /* сеть или CORS — не блокируем, попробуем подключиться */ }
  statusCache.set(space, { at: Date.now(), value });
  return value;
}
const usable = (stage) => !BROKEN.includes(stage);

/** Проверка всех нейросетей для экрана диагностики: [{ key, name, space, stage, ok }] */
export async function checkModels(type = 'hoodie') {
  const keys = ORDER[vtonGroup(type)] || ORDER.top;
  return Promise.all(keys.map(async (key) => {
    const m = VTON_MODELS[key];
    for (const space of m.spaces) {
      const st = await spaceStatus(space, { fresh: true });
      if (usable(st.stage)) return { key, name: m.name, space, stage: st.stage, ok: true };
      if (space === m.spaces[m.spaces.length - 1]) return { key, name: m.name, space, stage: st.stage, ok: false };
    }
    return { key, name: m.name, space: m.spaces[0], stage: 'UNKNOWN', ok: true };
  }));
}

/* ---------- ошибки ---------- */
const QUOTA_RE = /quota|exceeded your|gpu limit|daily limit|run out of|requested vs|ZeroGPU.*(limit|left)|too many requests|rate limit/i;
const NET_RE = /fetch|network|connection|errored out|timed? ?out|ECONN|socket|50[234]|upstream|temporar|could not connect|Failed to fetch|Load failed/i;

/** Разбор сообщения о лимите: сколько секунд GPU осталось и когда сбросится лимит */
export function parseQuota(msg) {
  const s = String(msg || '');
  const left = /(\d+)\s*s\s*requested\s*vs\.?\s*(\d+)\s*s\s*left/i.exec(s);
  const again = /try again in\s*([0-9:]+|\d+\s*(?:h|m|s|hours?|minutes?|seconds?)[^.]*)/i.exec(s);
  return { requested: left ? Number(left[1]) : null, left: left ? Number(left[2]) : null, retryIn: again ? again[1].trim() : null };
}

function classify(msg) {
  if (QUOTA_RE.test(msg)) return 'VTON_QUOTA';
  if (NET_RE.test(msg)) return 'VTON_NETWORK_FAIL';
  return 'VTON_FAILED';
}

/* ---------- запуск одной нейросети на одном Space ---------- */

/** Основной путь: свой клиент напрямую к *.hf.space (без API huggingface.co, без cookies) */
async function runLite(space, key, input, { onStatus, signal, timeoutMs, token }) {
  const m = VTON_MODELS[key];
  const t0 = Date.now();
  const base = { model: m.name, space, expected: m.expect, startedAt: t0 };
  const map = (x) => {
    if (!x || !x.code) return err('VTON_FAILED', { detail: String((x && x.message) || x), model: m.name, space });
    const detail = x.detail || x.message;
    switch (x.code) {
      case 'CANCELLED': return err('VTON_CANCELLED');
      case 'RATE': return err('VTON_RATE', { detail, model: m.name, space });
      case 'AUTH': return err(token ? 'VTON_TOKEN' : 'VTON_DOWN', { detail, model: m.name, space });
      case 'DOWN': return err('VTON_DOWN', { detail, model: m.name, space });
      case 'NET': return err('VTON_NETWORK_FAIL', { detail, model: m.name, space });
      case 'TIMEOUT': return err(genAt ? 'VTON_TIMEOUT' : 'VTON_DOWN', { detail, model: m.name, space });
      case 'PROTOCOL': return err('VTON_PROTOCOL', { detail, model: m.name, space });
      default: {
        const code = classify(detail);
        return err(code === 'VTON_NETWORK_FAIL' ? 'VTON_FAILED' : code, { detail, model: m.name, space, quota: code === 'VTON_QUOTA' ? parseQuota(detail) : null });
      }
    }
  };
  let genAt = 0;
  onStatus({ ...base, stage: 'connect' });
  let app, data;
  try {
    app = await lite.connect(space, { token, signal });
    data = await lite.predict(app, m.api, (f) => m.args({ ...input, f }), {
      signal, timeout: timeoutMs,
      onEvent: (ev) => {
        if (ev.stage === 'generating' && !genAt) genAt = Date.now();
        onStatus({ ...base, ...ev, genAt: genAt || undefined });
      },
    });
  } catch (x) { throw map(x); }
  const url = lite.fileUrl(app, data && data[0]);
  if (!url) throw err('VTON_FAILED', { detail: 'empty result', model: m.name, space });
  onStatus({ ...base, stage: 'download', progress: 1, genAt });
  return { url, model: m.name, space, seconds: Math.round((Date.now() - t0) / 1000) };
}

/** Запасной путь: официальный клиент @gradio/client (если свой не понял ответ Space) */
async function runOnSpace(space, key, input, ctx) {
  try { return await runLite(space, key, input, ctx); } catch (x) {
    if (x.code !== 'VTON_PROTOCOL') throw x;
    let lib;
    try { lib = await gradio(); } catch { throw x; }
    return runSdk(space, key, lib, input, ctx);
  }
}

async function runSdk(space, key, lib, input, { onStatus, signal, timeoutMs, token }) {
  const m = VTON_MODELS[key];
  const t0 = Date.now();
  const base = { model: m.name, space, expected: m.expect, startedAt: t0 };
  onStatus({ ...base, stage: 'connect' });
  // без events: ['status'] клиент Gradio сообщает только результат — ни очереди, ни текста ошибки
  // (раньше из-за этого лимит GPU выглядел как «нейросеть не ответила»)
  const opts = { events: ['data', 'status', 'log'] };
  if (token) { opts.hf_token = token; opts.token = token; }
  let app;
  try {
    app = await withTimeout(lib.Client.connect(space, opts), 45000, 'VTON_DOWN');
  } catch (e) {
    const msg = String((e && e.message) || e);
    throw err(e.code === 'VTON_DOWN' ? 'VTON_DOWN' : classify(msg) === 'VTON_QUOTA' ? 'VTON_QUOTA' : 'VTON_DOWN', { detail: msg, model: m.name, space });
  }
  if (signal && signal.aborted) throw err('VTON_CANCELLED');
  const job = app.submit(m.api, m.args({ ...input, f: lib.handle_file }));
  let cancelled = false, timedOut = false;
  const stop = () => { try { job.cancel(); } catch { /* уже завершено */ } };
  const onAbort = () => { cancelled = true; stop(); };
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  let out = null, errMsg = '', genAt = 0;
  try {
    for await (const msg of job) {
      if (cancelled || timedOut) break;
      if (msg.type === 'status') {
        if (msg.stage === 'error') { errMsg = msg.message || 'error'; break; }
        if (msg.stage === 'pending') onStatus({ ...base, stage: 'queue', position: msg.position, size: msg.size, eta: msg.eta });
        else if (msg.stage === 'generating') {
          if (!genAt) genAt = Date.now();
          const arr = Array.isArray(msg.progress_data) ? msg.progress_data : [];
          const p1 = arr.find((x) => x && x.length), p2 = arr.find((x) => x && typeof x.progress === 'number');
          const progress = p1 ? Math.min(1, ((p1.index ?? 0) + 1) / p1.length) : p2 ? Math.min(1, p2.progress) : null;
          onStatus({ ...base, stage: 'generating', eta: msg.eta, progress, genAt });
        }
      } else if (msg.type === 'log' && (msg.level === 'warning' || msg.level === 'error') && msg.log) {
        errMsg = msg.log; // ZeroGPU сообщает о лимите предупреждением
      } else if (msg.type === 'data') { out = msg.data; break; }
    }
  } catch (e) { errMsg = String((e && e.message) || e); } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
  if (cancelled) throw err('VTON_CANCELLED');
  if (!out) {
    const code = timedOut ? 'VTON_TIMEOUT' : classify(errMsg);
    throw err(code, { detail: errMsg, model: m.name, space, quota: code === 'VTON_QUOTA' ? parseQuota(errMsg) : null });
  }
  const file = out[0];
  const url = typeof file === 'string' ? file : file && (file.url || file.path);
  if (!url) throw err('VTON_FAILED', { detail: 'empty result', model: m.name, space });
  onStatus({ ...base, stage: 'download', progress: 1, genAt });
  return { url, model: m.name, space, seconds: Math.round((Date.now() - t0) / 1000) };
}

/** Результат нейросети → data:URL (чтобы сохранить в «Мои примерки» и скачать) + проверка, что это картинка */
async function fetchResult(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw err('VTON_FAILED', { detail: `result HTTP ${r.status}` });
  const b = await r.blob();
  if (!/^image\//.test(b.type || 'image/') || b.size < 2000) throw err('VTON_FAILED', { detail: 'result is not an image' });
  const image = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); });
  await loadImage(image); // картинка действительно открывается
  return image;
}

/**
 * Запуск генерации.
 * onStatus({ stage: 'check'|'connect'|'queue'|'generating'|'download'|'retry'|'next', model, space, position, eta, progress, expected, startedAt })
 * signal — AbortSignal для кнопки «Отменить».
 * Возвращает { image, before, model, space, remote, seconds, garment: 'photo'|'catalog'|'drawing'|'custom' }.
 */
export async function freeTryOn({ personSrc, product, color, custom = null, hint = null, onStatus = () => {}, signal = null, timeoutMs = 240000 }) {
  if (typeof window !== 'undefined' && window.__NOIR_TEST_VTON) return window.__NOIR_TEST_VTON({ personSrc, product, custom, onStatus, signal });
  const type = custom ? custom.type : product.type;
  const grp = vtonGroup(type);
  const order = ORDER[grp] || null;
  const gKey = geminiKey.get();
  if (!order && !gKey) throw err('VTON_UNSUPPORTED');
  onStatus({ stage: 'check' });
  const tried = [];
  let gErr = null;
  // 1) свой ключ Gemini: платно, без дневного лимита, умеет и обувь с аксессуарами
  if (gKey) {
    try {
      const [person, g] = await Promise.all([personFrame(personSrc), custom ? { blob: custom.blob, kind: 'custom' } : garmentForGemini(product, color)]);
      if (signal && signal.aborted) throw err('VTON_CANCELLED');
      const r = await geminiTryOn({
        key: gKey, person, garment: g.blob, group: grp, type, drawing: g.kind === 'drawing',
        color: custom ? '' : (color && color.name && color.name.en) || '',
        brand: custom ? '' : (product.brand && product.brand.name) || '',
        name: custom ? '' : (product.name && product.name.en) || '',
        onStatus, signal, timeoutMs: Math.min(timeoutMs, 150000),
      });
      return { ...r, remote: false, garment: g.kind };
    } catch (e) {
      if (e.code === 'VTON_CANCELLED') throw e;
      if (!e.code) e.code = 'GEMINI_FAILED';
      gErr = e;
      tried.push({ model: 'Gemini', code: e.code || 'GEMINI_FAILED', detail: e.detail || String(e.message || '') });
      console.warn('[NOIR AI] Gemini', e.code, e.detail || '');
      if (!order) { e.tried = tried; throw e; } // обувь и аксессуары бесплатные модели не умеют
      onStatus({ stage: 'next', model: 'Gemini' });
    }
  }
  // 2) бесплатные нейросети Hugging Face
  const token = hfToken.get();
  onStatus({ stage: 'prep' });
  const [person, g, layer] = await Promise.all([personBlob(personSrc, hint), custom ? { blob: custom.blob, kind: 'custom' } : garmentInput(product, color), blank()]);
  if (signal && signal.aborted) throw err('VTON_CANCELLED');
  const kind = g.kind;
  const desc = custom ? 'garment' : garmentDesc(product, color);
  const input = { person: person.blob, garment: g.blob, layer, desc, grp };
  // какие Space сейчас живы (параллельно, кэш 2 минуты)
  const plan = [];
  await Promise.all(order.map(async (key, i) => {
    const sts = await Promise.all(VTON_MODELS[key].spaces.map((s) => spaceStatus(s)));
    plan[i] = { key, spaces: VTON_MODELS[key].spaces.filter((s, j) => usable(sts[j].stage)) };
  }));
  let lastErr = null, res = null, quotaLeft = null;
  for (const { key, spaces } of plan) {
    const m = VTON_MODELS[key];
    if (!spaces.length) { tried.push({ model: m.name, code: 'VTON_DOWN', detail: 'Space сломан (статус на Hugging Face)' }); continue; }
    if (quotaLeft != null && m.gpu > quotaLeft) { tried.push({ model: m.name, code: 'VTON_QUOTA', detail: `нужно ${m.gpu} с GPU, осталось ${quotaLeft} с` }); continue; }
    for (const space of spaces) {
      for (let attempt = 0; attempt < 2 && !res; attempt++) {
        try {
          res = await runOnSpace(space, key, input, { onStatus, signal, timeoutMs, token });
        } catch (e) {
          if (e.code === 'VTON_CANCELLED') throw e;
          lastErr = e;
          if (e.code === 'VTON_NETWORK_FAIL' && attempt === 0) { onStatus({ stage: 'retry', model: m.name, space }); await sleep(2500, signal); continue; }
          break;
        }
      }
      if (res) break;
      if (lastErr && lastErr.code === 'VTON_QUOTA') {
        // лимит общий для всех Space; если секунд хватит более лёгкой модели — попробуем её
        quotaLeft = lastErr.quota && lastErr.quota.left != null ? lastErr.quota.left : 0;
        break;
      }
    }
    if (res) break;
    tried.push({ model: m.name, code: lastErr ? lastErr.code : 'VTON_DOWN', detail: lastErr ? lastErr.detail || '' : 'Space сломан (статус на Hugging Face)' });
    if (lastErr && (lastErr.code === 'VTON_TOKEN')) break; // токен не подошёл — другие модели откажут так же
    onStatus({ stage: 'next', model: m.name });
  }
  if (!res) {
    const e = lastErr || err('VTON_DOWN');
    const codes = tried.filter((x) => x.model !== 'Gemini').map((x) => x.code);
    if (codes.length && codes.every((c) => c === 'VTON_RATE')) e.code = 'VTON_RATE';
    else if (codes.length && codes.every((c) => c === 'VTON_DOWN' || c === 'VTON_NETWORK_FAIL' || c === 'VTON_PROTOCOL')) e.code = codes.includes('VTON_NETWORK_FAIL') ? 'VTON_NETWORK_FAIL' : 'VTON_DOWN';
    if (e.code === 'VTON_PROTOCOL') e.code = 'VTON_DOWN';
    e.tried = tried;
    if (gErr) e.gemini = gErr.code;
    console.warn('[NOIR AI]', e.code, tried); // для диагностики в консоли браузера
    throw e;
  }
  // Gemini не сработал, а бесплатная модель — да: покажем у результата, почему не Gemini
  const notice = gErr ? { model: 'Gemini', code: gErr.code || 'GEMINI_FAILED' } : null;
  try {
    const image = await fetchResult(res.url, signal);
    return { image, before: person.preview, model: res.model, space: res.space, seconds: res.seconds, remote: false, garment: kind, notice };
  } catch (e) {
    if (e.code === 'VTON_CANCELLED' || (e.name === 'AbortError')) throw err('VTON_CANCELLED');
    // файл с сервера Hugging Face нельзя скопировать (например, CORS) — показываем по ссылке
    return { image: res.url, before: person.preview, model: res.model, space: res.space, seconds: res.seconds, remote: true, garment: kind, notice };
  }
}
