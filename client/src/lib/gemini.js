/**
 * AI-примерка через Google Gemini («Nano Banana»): нейросеть Google заново рисует человека в выбранной вещи.
 * Мощнее бесплатных моделей Hugging Face и без дневного лимита GPU, но платно: Google списывает за каждое
 * изображение с предоплаченного счёта проекта (у Nano Banana 2.1 — $0.0336 за картинку 1K и $0.0504 за 2K
 * плюс входные фото; тарифы — aistudio.google.com/docs/pricing). Бесплатного уровня для картинок нет.
 *
 * Ключ Gemini API вводит сам пользователь: он хранится только в этом браузере (localStorage)
 * и уходит только в Google — в заголовке x-goog-api-key, не в адресе. В коде сайта ключей нет.
 * В полной версии ключ кладётся на сервер (GEMINI_API_KEY в .env) — тогда браузеру он не нужен.
 *
 * Один запрос: текст задания + фото человека + изображение вещи → готовая картинка.
 * У Google два интерфейса. Основной — Interactions API (/v1beta/interactions): в нём Google показывает все примеры
 * для Nano Banana 2.1. Запасной — generateContent. Сайт идёт в основной; если тот не знает модель, не принимает
 * формат запроса или недоступен — тот же запрос уходит в запасной. Какой сработал, запоминается до закрытия вкладки.
 * Ошибки Google разбираются на понятные причины: ключ, оплата, страна, ограничение по сайтам, частота.
 */
import { loadImage } from './tryon-engine.js';

const ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const API = `${ROOT}/models/`;
const INTERACTIONS = `${ROOT}/interactions`;
const KEY = 'noir_gemini_key';
const MODEL = 'noir_gemini_model';
const SIZE = 'noir_gemini_size';

/**
 * Модели Nano Banana. cost — примерная цена одной примерки в долларах (картинка-результат + два входных фото +
 * «размышления» модели, стандартный тариф; проверено по странице тарифов Google 2 декабря 2026):
 *   Nano Banana 2.1 — $0.0336 за 1K, $0.0504 за 2K; Nano Banana Pro — $0.134 за 1K и 2K.
 * legacy — в окне выбора не показывается, но остаётся запасной, если новую модель ключ не видит.
 */
export const GEMINI_MODELS = [
  { id: 'gemini-nano-banana-2.1', name: 'Nano Banana 2.1', cost: { '1K': '0.05', '2K': '0.06' }, expect: { '1K': 18, '2K': 26 } },
  { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', cost: { '1K': '0.15', '2K': '0.15' }, expect: { '1K': 35, '2K': 40 } },
  { id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', cost: { '1K': '0.08', '2K': '0.11' }, expect: { '1K': 20, '2K': 28 }, legacy: true },
];
/** Чёткость результата: 1K — около 1024 px по длинной стороне, 2K — около 2048 px (резче на экране телефона) */
export const GEMINI_SIZES = ['1K', '2K'];
export const geminiModel = (id) => GEMINI_MODELS.find((m) => m.id === id) || GEMINI_MODELS[0];

const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* приватный режим */ } },
};
const changed = () => { try { window.dispatchEvent(new Event('noir:gemini')); } catch { /* вне браузера */ } };

/**
 * Ключ часто вставляют с лишним: пробелы и переносы строк из мессенджера, невидимые символы, кавычки по краям.
 * Всё это убирается само — в самом ключе таких символов не бывает.
 */
const cleanKey = (v) => String(v || '').replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, '').replace(/^["'«»“”‘’`]+|["'«»“”‘’`]+$/g, '');

/** Ключ, выбранная модель и чёткость — только в этом браузере */
export const geminiKey = {
  get: () => store.get(KEY),
  clean: cleanKey,
  set(v) { store.set(KEY, cleanKey(v)); changed(); },
  /** Почему строка не похожа на ключ: cyr — русские буквы, dots — сокращённая запись с точками, short — не целиком, chars — лишние символы */
  why(v) {
    const s = cleanKey(v);
    if (/[\u0400-\u04FF]/.test(s)) return 'cyr';
    if (/…|\.{3,}|[•●*]{2,}/.test(s)) return 'dots';
    return s.length < 20 ? 'short' : 'chars';
  },
  // формат не проверяем по первым буквам: у новых ключей Google он может отличаться; настоящая проверка — запрос в Google
  valid: (v) => /^[A-Za-z0-9._~+/=-]{20,400}$/.test(cleanKey(v)),
  model() { const m = store.get(MODEL); return GEMINI_MODELS.some((x) => x.id === m && !x.legacy) ? m : GEMINI_MODELS[0].id; },
  setModel(m) { store.set(MODEL, GEMINI_MODELS.some((x) => x.id === m) ? m : ''); changed(); },
  size() { const z = store.get(SIZE); return GEMINI_SIZES.includes(z) ? z : '2K'; },
  setSize(z) { store.set(SIZE, GEMINI_SIZES.includes(z) ? z : ''); changed(); },
};
/** Примерная цена одной примерки для выбранных (или указанных) модели и чёткости */
export const geminiCost = (id = geminiKey.model(), size = geminiKey.size()) => { const m = geminiModel(id); return m.cost[size] || m.cost['1K']; };

const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

/** Запрос к Google с отменой и таймаутом; тело ответа читается внутри (оно тоже может зависнуть) */
async function call(url, init, { signal = null, timeoutMs = 120000 } = {}) {
  if (signal && signal.aborted) throw err('VTON_CANCELLED');
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs);
  try {
    const r = await fetch(url, { ...init, signal: ac.signal, credentials: 'omit', cache: 'no-store' });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* не JSON */ }
    return { status: r.status, ok: r.ok, json, text };
  } catch (e) {
    if (signal && signal.aborted) throw err('VTON_CANCELLED');
    if (timedOut) throw err('VTON_TIMEOUT', { detail: `Google не ответил за ${Math.round(timeoutMs / 1000)} с` });
    throw err('VTON_NETWORK_FAIL', { detail: String((e && e.message) || e) });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** Тот же запрос — для других обращений к Google (AI-видео в lib/video.js) */
export const geminiCall = call;

/** Ответ Google с ошибкой → понятная причина (технические подробности остаются в detail) */
export function geminiError(res) {
  const e = (res.json && res.json.error) || {};
  const msg = String(e.message || res.text || '').replace(/\s+/g, ' ').slice(0, 700);
  const status = String(e.status || '');
  const all = `${status} ${msg} ${JSON.stringify(e.details || '')}`;
  const detail = `HTTP ${res.status}${status ? ` ${status}` : ''}: ${msg}`.slice(0, 600);
  if (/API_KEY_INVALID|API key not valid|API_KEY_EXPIRED|API key expired/i.test(all)) return err('GEMINI_KEY', { detail });
  if (/location is not supported|not (?:yet )?available in your (?:country|region)|UNSUPPORTED_LOCATION/i.test(all)) return err('GEMINI_REGION', { detail });
  if (/referr?er/i.test(all) && (res.status === 403 || res.status === 400)) return err('GEMINI_REFERRER', { detail });
  if (res.status === 429 || status === 'RESOURCE_EXHAUSTED') {
    // у бесплатного уровня Gemini API на картинки лимит 0 — значит, не включена оплата
    if (/free_tier|FreeTier|limit: 0\b|billing/i.test(all)) return err('GEMINI_BILLING', { detail });
    const m = /retry in ([\d.]+)\s*s/i.exec(all) || /"retryDelay"\s*:\s*"(\d+)s"/.exec(all);
    return err('GEMINI_RATE', { detail, quota: { retryIn: m ? `${Math.ceil(Number(m[1]))} с` : null } });
  }
  if (/BILLING_DISABLED|billing (?:is )?(?:not|disabled)|enable billing|prepay|credits? (?:are )?(?:depleted|exhausted)/i.test(all)) return err('GEMINI_BILLING', { detail });
  // 402 — на предоплаченном счёте проекта кончились деньги (все ключи проекта перестают работать)
  if (res.status === 402) return err('GEMINI_BILLING', { detail });
  if (res.status === 401 || res.status === 403) return err('GEMINI_KEY', { detail });
  if (res.status === 404) return err('GEMINI_MODEL', { detail });
  if (res.status >= 500) return err('VTON_DOWN', { detail });
  return err('GEMINI_FAILED', { detail });
}

/**
 * Бесплатная проверка ключа: список моделей (генерации нет, денег не стоит).
 * Возвращает { ok, listed } — listed: видит ли ключ выбранную модель. Оплата этим запросом не проверяется:
 * она выясняется при первой генерации (без денег на счёте Google отвечает 402 или 429 с лимитом 0).
 */
export async function checkGeminiKey(key, model = GEMINI_MODELS[0].id) {
  const res = await call(`${ROOT}/models?pageSize=1000`, { method: 'GET', headers: { 'x-goog-api-key': key } }, { timeoutMs: 15000 });
  if (!res.ok) throw geminiError(res);
  const list = ((res.json && res.json.models) || []).map((m) => String((m && m.name) || '').replace(/^models\//, ''));
  return { ok: true, listed: !list.length || list.includes(model), count: list.length };
}

/* ---------- изображения ---------- */

const blobToDataUrl = (b) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); });
const b64 = (dataUrl) => String(dataUrl).slice(String(dataUrl).indexOf(',') + 1);

// пропорции, которые умеют все модели Nano Banana
const RATIOS = [[9, 16], [2, 3], [3, 4], [4, 5], [1, 1], [5, 4], [4, 3], [3, 2], [16, 9]];

/**
 * Фото человека целиком (обувь и ноги тоже нужны): ближайшая поддерживаемая пропорция с минимальной обрезкой,
 * длинная сторона до 1024 px (для чёткости 2K — до 1536 px: лицо в полный рост остаётся узнаваемым).
 * Этот же кадр — «до» в сравнении, поэтому результат совпадает с ним по пропорциям.
 */
export async function personFrame(src, maxSide = geminiKey.size() === '2K' ? 1536 : 1024) {
  const img = await loadImage(src);
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const r = W / H;
  let best = RATIOS[0], bd = Infinity;
  for (const q of RATIOS) { const d = Math.abs(Math.log(q[0] / q[1] / r)); if (d < bd) { bd = d; best = q; } }
  const target = best[0] / best[1];
  let cw = W, ch = H;
  if (r > target) cw = Math.round(H * target); else ch = Math.round(W / target);
  const k = Math.min(1, maxSide / Math.max(cw, ch));
  const c = document.createElement('canvas');
  c.width = Math.round(cw * k); c.height = Math.round(ch * k);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, Math.round((W - cw) / 2), Math.round((H - ch) / 2), cw, ch, 0, 0, c.width, c.height);
  const preview = c.toDataURL('image/jpeg', 0.9);
  return { preview, data: b64(preview), aspect: `${best[0]}:${best[1]}`, w: c.width, h: c.height };
}

/** Картинка Google (обычно PNG на 1–2 МБ) → JPEG: быстрее сохраняется, скачивается и открывается на телефоне */
async function toJpeg(dataUrl) {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (w < 64 || h < 64) throw err('GEMINI_NOIMAGE', { detail: `изображение ${w}×${h}` });
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0);
  return { image: c.toDataURL('image/jpeg', 0.92), w, h };
}

/** Если пропорции ответа всё же отличаются — подгоняем «до» под «после», чтобы сравнение совпадало */
async function fitBefore(src, w, h) {
  const img = await loadImage(src);
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  if (Math.abs(W / H - w / h) < 0.01) return src;
  const s = Math.max(w / W, h / H);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, (w - W * s) / 2, (h - H * s) / 2, W * s, H * s);
  return c.toDataURL('image/jpeg', 0.9);
}

/* ---------- задание для нейросети ---------- */

export const TYPE_EN = {
  tshirt: 'T-shirt', longsleeve: 'long-sleeve top', shirt: 'shirt', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer jacket',
  jeans: 'jeans', pants: 'trousers', shorts: 'shorts', dress: 'dress', skirt: 'skirt',
  sneakers: 'sneakers', boots: 'boots', cap: 'cap', bag: 'bag', backpack: 'backpack',
};
const KEEP = {
  top: "Replace only the upper-body garment; keep the person's trousers or skirt and shoes unchanged.",
  pants: "Replace only the trousers; keep the person's top and shoes unchanged.",
  shorts: "Replace only the lower-body garment with the shorts; keep the person's top and shoes unchanged.",
  skirt: "Replace only the lower-body garment with the skirt; keep the person's top and shoes unchanged.",
  dress: "Replace the person's outfit with the dress; keep the shoes if they are visible.",
  shoes: "Replace only the footwear; keep all the clothing unchanged.",
  cap: 'The person wears the cap on the head; keep all the clothing unchanged.',
  bag: 'The person carries the bag naturally on the shoulder or in the hand; keep all the clothing unchanged.',
};

/** Текст задания (по-английски модели понимают точнее). Описание вещи — из карточки товара. */
export function tryOnPrompt({ group, type, color = '', brand = '', name = '', drawing = false }) {
  const kind = TYPE_EN[type] || 'garment';
  const what = [color, kind].filter(Boolean).join(' ') + (brand ? ` by ${brand}` : '') + (name ? ` (${name})` : '');
  return [
    'Virtual try-on for an online clothing store.',
    `Create a photorealistic photo of the SAME person from the first image wearing the ${what} shown in the second image.`,
    "Preserve exactly the person's face and identity, hairstyle, skin tone, body shape and proportions, pose, camera angle, framing, background and lighting.",
    `Reproduce the ${kind} faithfully: color, fabric and texture, pattern, prints and logos, cut, neckline, sleeves and length, with a natural fit, realistic folds and shadows.`,
    drawing ? 'The second image is a flat illustration of the product: render it as a real item made of real materials.'
      : "The second image shows the product, possibly worn by a different person: take only the product itself. Never copy that person's face, hair, body, pose or the background of the second image.",
    KEEP[group] || KEEP.top,
    'Do not add text, watermarks, extra people or accessories that are not in the images. Return one image only.',
  ].join(' ');
}

/** Последняя картинка ответа (у Pro бывают черновые «мысли» — их пропускаем) */
function pickImage(json) {
  const cand = ((json && json.candidates) || [])[0];
  const parts = (cand && cand.content && cand.content.parts) || [];
  const imgs = parts.filter((p) => (p.inlineData || p.inline_data) && !p.thought);
  const last = imgs[imgs.length - 1];
  if (last) {
    const d = last.inlineData || last.inline_data;
    return `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`;
  }
  const text = parts.map((p) => p.text).filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 300);
  const reason = (json && json.promptFeedback && json.promptFeedback.blockReason) || (cand && cand.finishReason) || 'NO_IMAGE';
  throw err('GEMINI_NOIMAGE', { detail: `${reason}${text ? `: ${text}` : ''}` });
}

/** То же для Interactions API: картинка лежит в шаге model_output (шаги thought — черновики) */
function pickInteractionImage(json) {
  const steps = (json && (json.steps || json.outputs)) || [];
  let found = null, text = '';
  for (const st of steps) {
    if (st && st.type && st.type !== 'model_output') continue;
    for (const c of (st && st.content) || []) {
      if (c && c.type === 'image' && c.data) found = c;
      else if (c && c.type === 'text' && c.text) text += ` ${c.text}`;
    }
  }
  // короткая запись ответа: последняя картинка отдельным полем
  const oi = json && (json.output_image || json.outputImage);
  if (!found && oi && oi.data) found = oi;
  if (found) return `data:${found.mime_type || found.mimeType || 'image/png'};base64,${found.data}`;
  const why = (json && (json.status || (json.error && json.error.message))) || 'NO_IMAGE';
  throw err('GEMINI_NOIMAGE', { detail: `${why}${text ? `:${text.replace(/\s+/g, ' ').slice(0, 300)}` : ''}` });
}

// что сработало в этой вкладке: интерфейс Google и вариант настроек картинки (чтобы не повторять неудачные попытки)
const pref = { api: null, fi: 0, gi: 0 };
// сменили ключ, модель или чёткость — выясняем заново
try { window.addEventListener('noir:gemini', () => { pref.api = null; pref.fi = 0; pref.gi = 0; }); } catch { /* вне браузера */ }
// Google не принял поле настроек картинки — это видно по тексту ошибки 400
const SHAPE_RE = /response_?format|image_?size|aspect_?ratio|mime_?type|image_?config|response_?modalit|unknown name|unknown field|cannot find field|invalid json payload|unrecognized/i;
// после этих причин второй интерфейс пробовать бессмысленно: ответ будет тем же (а таймаут удвоил бы ожидание)
const STOP = new Set(['GEMINI_KEY', 'GEMINI_BILLING', 'GEMINI_REGION', 'GEMINI_REFERRER', 'GEMINI_RATE', 'GEMINI_NOIMAGE', 'VTON_TIMEOUT', 'VTON_CANCELLED']);

/** Основной интерфейс: Interactions API. Возвращает data:URL картинки или бросает ошибку с понятным кодом. */
async function viaInteractions(id, c) {
  const formats = [
    { type: 'image', mime_type: 'image/jpeg', aspect_ratio: c.aspect, image_size: c.size },
    { type: 'image', aspect_ratio: c.aspect, image_size: c.size },
    { type: 'image', aspect_ratio: c.aspect },
    null,
  ];
  let fi = Math.min(pref.fi, formats.length - 1), empty = 0, last = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const body = {
      model: id,
      input: [
        { type: 'text', text: 'First image — the customer:' },
        { type: 'image', mime_type: 'image/jpeg', data: c.person },
        { type: 'text', text: 'Second image — the product to try on:' },
        { type: 'image', mime_type: c.garmentMime, data: c.garment },
        { type: 'text', text: c.prompt },
      ],
    };
    if (formats[fi]) body.response_format = formats[fi];
    const res = await call(INTERACTIONS, { method: 'POST', headers: c.headers, body: JSON.stringify(body) }, { signal: c.signal, timeoutMs: c.timeoutMs });
    if (res.ok) {
      try { const img = pickInteractionImage(res.json); pref.fi = fi; return img; } catch (e) {
        // картинки нет (фильтр, сбой): один повтор — чаще всего со второго раза получается
        last = e;
        if (++empty < 2) continue;
        throw e;
      }
    }
    last = geminiError(res);
    if (last.code === 'GEMINI_FAILED' && res.status === 400 && SHAPE_RE.test(last.detail || '') && fi < formats.length - 1) { fi++; continue; }
    throw last;
  }
  throw last || err('GEMINI_FAILED');
}

/** Запасной интерфейс: generateContent */
async function viaGenerate(id, c) {
  const parts = [
    { text: 'First image — the customer:' },
    { inline_data: { mime_type: 'image/jpeg', data: c.person } },
    { text: 'Second image — the product to try on:' },
    { inline_data: { mime_type: c.garmentMime, data: c.garment } },
    { text: c.prompt },
  ];
  // настройки картинки: в REST — responseFormat.image, в библиотеках Google — imageConfig; от полного к самому простому
  const configs = [
    { responseModalities: ['IMAGE'], responseFormat: { image: { aspectRatio: c.aspect, imageSize: c.size } } },
    { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: c.aspect, imageSize: c.size } },
    { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: c.aspect } },
    { responseModalities: ['TEXT', 'IMAGE'] },
  ];
  let ci = Math.min(pref.gi, configs.length - 1), empty = 0, last = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await call(`${API}${encodeURIComponent(id)}:generateContent`, {
      method: 'POST', headers: c.headers,
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: configs[ci] }),
    }, { signal: c.signal, timeoutMs: c.timeoutMs });
    if (res.ok) {
      try { const img = pickImage(res.json); pref.gi = ci; return img; } catch (e) {
        last = e;
        if (++empty < 2) continue;
        throw e;
      }
    }
    last = geminiError(res);
    if (last.code === 'GEMINI_FAILED' && res.status === 400 && SHAPE_RE.test(last.detail || '') && ci < configs.length - 1) { ci++; continue; }
    throw last;
  }
  throw last || err('GEMINI_FAILED');
}

/**
 * Примерка через Gemini.
 * person — кадр из personFrame(); garment — Blob изображения вещи (фото товара или рисунок).
 * onStatus — те же стадии, что у бесплатных моделей (connect → generating → download).
 * Возвращает { image (JPEG data:URL), before, model, space, seconds, provider: 'gemini' }.
 */
export async function geminiTryOn({ key, person, garment, group, type, color, brand, name, drawing, onStatus = () => {}, signal = null, timeoutMs = 120000 }) {
  const chosen = geminiKey.model();
  const size = geminiKey.size();
  // если выбранная модель недоступна ключу — пробуем другие (кроме дорогой Pro)
  const queue = [chosen, ...GEMINI_MODELS.map((m) => m.id).filter((id) => id !== chosen && id !== 'gemini-3-pro-image')];
  const c = {
    person: person.data, garment: b64(await blobToDataUrl(garment)), garmentMime: garment.type || 'image/jpeg',
    prompt: tryOnPrompt({ group, type, color, brand, name, drawing }), aspect: person.aspect, size,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal, timeoutMs,
  };
  const t0 = Date.now();
  const done = async (dataUrl, label) => {
    const out = await toJpeg(dataUrl);
    const before = await fitBefore(person.preview, out.w, out.h);
    return { image: out.image, before, model: label, space: 'Google Gemini', seconds: Math.round((Date.now() - t0) / 1000), provider: 'gemini', size };
  };
  let last = null;
  for (const id of queue) {
    const m = geminiModel(id);
    const label = `Gemini · ${m.name}`;
    const base = { model: label, provider: 'gemini', expected: m.expect[size] || m.expect['1K'], startedAt: t0 };
    onStatus({ ...base, stage: 'connect' });
    const errs = [];
    for (const api of pref.api === 'g' ? ['g', 'i'] : ['i', 'g']) {
      onStatus({ ...base, stage: 'generating', genAt: Date.now() });
      try {
        const img = api === 'i' ? await viaInteractions(id, c) : await viaGenerate(id, c);
        pref.api = api;
        onStatus({ ...base, stage: 'download', progress: 1 });
        return await done(img, label);
      } catch (e) {
        if (!e.code) e.code = 'GEMINI_FAILED';
        if (STOP.has(e.code)) throw e; // ключ, оплата, страна, частота, нет картинки — второй интерфейс не поможет
        errs.push(e);                  // модели нет, формат не принят, сеть, сбой Google → второй интерфейс
      }
    }
    // оба интерфейса отказали: важнее та причина, что не «модель не найдена» и не «нет связи»
    last = errs.find((e) => e.code !== 'GEMINI_MODEL' && e.code !== 'VTON_NETWORK_FAIL') || errs.find((e) => e.code !== 'GEMINI_MODEL') || errs[0];
    if (errs.length > 1 && last) last.detail = errs.map((e) => e.detail).filter(Boolean).join(' · ').slice(0, 900);
    if (!errs.every((e) => e.code === 'GEMINI_MODEL')) throw last;
    onStatus({ stage: 'next', model: label }); // модели нет ни в одном интерфейсе → следующая модель
  }
  throw last || err('GEMINI_FAILED');
}
