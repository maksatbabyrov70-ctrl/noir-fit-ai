/**
 * AI-примерка через Google Gemini («Nano Banana»): нейросеть Google заново рисует человека в выбранной вещи.
 * Мощнее бесплатных моделей Hugging Face и без дневного лимита GPU, но платно: Google списывает за каждое
 * изображение с предоплаченного счёта проекта (≈ $0.05 у Nano Banana 2.1, тарифы — ai.google.dev/gemini-api/docs/pricing).
 *
 * Ключ Gemini API вводит сам пользователь: он хранится только в этом браузере (localStorage)
 * и уходит только в Google — в заголовке x-goog-api-key, не в адресе. В коде сайта ключей нет.
 * В полной версии ключ можно положить на сервер (GEMINI_API_KEY в .env) — тогда браузеру он не нужен.
 *
 * Один запрос: текст задания + фото человека + изображение вещи → готовая картинка.
 * У Google два интерфейса: generateContent (прежний, поддерживается) и Interactions API (основной с июня 2026).
 * Сайт сначала идёт в generateContent; если модель там недоступна — тот же запрос уходит в Interactions API.
 * Ошибки Google разбираются на понятные причины: ключ, оплата, страна, ограничение по сайтам, частота.
 */
import { loadImage } from './tryon-engine.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const INTERACTIONS = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const KEY = 'noir_gemini_key';
const MODEL = 'noir_gemini_model';

/**
 * Модели Nano Banana и примерная цена одной примерки 1K (картинка-результат + два входных фото + «размышления»,
 * стандартный тариф). Nano Banana 2.1 (октябрь 2026) — новее и дешевле Nano Banana 2, качество лучше.
 * legacy — в окне выбора не показывается, но остаётся запасной, если новую модель ключ не видит.
 */
export const GEMINI_MODELS = [
  { id: 'gemini-nano-banana-2.1', name: 'Nano Banana 2.1', price: '0.05', expect: 18 },
  { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', price: '0.2', expect: 35 },
  { id: 'gemini-2.5-flash-image', name: 'Nano Banana', price: '0.04', expect: 14, legacy: true },
];
export const geminiModel = (id) => GEMINI_MODELS.find((m) => m.id === id) || GEMINI_MODELS[0];

const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* приватный режим */ } },
};
const changed = () => { try { window.dispatchEvent(new Event('noir:gemini')); } catch { /* вне браузера */ } };

/** Ключ и выбранная модель — только в этом браузере */
export const geminiKey = {
  get: () => store.get(KEY),
  set(v) { store.set(KEY, String(v || '').trim()); changed(); },
  valid: (v) => /^[A-Za-z0-9_-]{30,200}$/.test(String(v || '').trim()),
  model() { const m = store.get(MODEL); return GEMINI_MODELS.some((x) => x.id === m) ? m : GEMINI_MODELS[0].id; },
  setModel(m) { store.set(MODEL, GEMINI_MODELS.some((x) => x.id === m) ? m : ''); changed(); },
};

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

/** Бесплатная проверка ключа (сведения о модели — генерации нет, денег не стоит) */
export async function checkGeminiKey(key, model = GEMINI_MODELS[0].id) {
  const res = await call(`${API}${encodeURIComponent(model)}`, { method: 'GET', headers: { 'x-goog-api-key': key } }, { timeoutMs: 15000 });
  if (!res.ok) throw geminiError(res);
  return { ok: true, name: (res.json && res.json.displayName) || model };
}

/* ---------- изображения ---------- */

const blobToDataUrl = (b) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); });
const b64 = (dataUrl) => String(dataUrl).slice(String(dataUrl).indexOf(',') + 1);

// пропорции, которые умеют все модели Nano Banana
const RATIOS = [[9, 16], [2, 3], [3, 4], [4, 5], [1, 1], [5, 4], [4, 3], [3, 2], [16, 9]];

/**
 * Фото человека целиком (обувь и ноги тоже нужны): ближайшая поддерживаемая пропорция с минимальной обрезкой,
 * длинная сторона до 1024 px. Этот же кадр — «до» в сравнении, поэтому результат совпадает с ним по пропорциям.
 */
export async function personFrame(src) {
  const img = await loadImage(src);
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const r = W / H;
  let best = RATIOS[0], bd = Infinity;
  for (const q of RATIOS) { const d = Math.abs(Math.log(q[0] / q[1] / r)); if (d < bd) { bd = d; best = q; } }
  const target = best[0] / best[1];
  let cw = W, ch = H;
  if (r > target) cw = Math.round(H * target); else ch = Math.round(W / target);
  const k = Math.min(1, 1024 / Math.max(cw, ch));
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
  if (found) return `data:${found.mime_type || found.mimeType || 'image/png'};base64,${found.data}`;
  throw err('GEMINI_NOIMAGE', { detail: `${(json && json.status) || 'NO_IMAGE'}${text ? `:${text.replace(/\s+/g, ' ').slice(0, 300)}` : ''}` });
}

/**
 * Примерка через Gemini.
 * person — кадр из personFrame(); garment — Blob изображения вещи (фото товара или рисунок).
 * onStatus — те же стадии, что у бесплатных моделей (connect → generating → download).
 * Возвращает { image (JPEG data:URL), before, model, space, seconds, provider: 'gemini' }.
 */
export async function geminiTryOn({ key, person, garment, group, type, color, brand, name, drawing, onStatus = () => {}, signal = null, timeoutMs = 120000 }) {
  const chosen = geminiKey.model();
  // если выбранная модель недоступна ключу — пробуем другие (кроме дорогой Pro)
  const queue = [chosen, ...GEMINI_MODELS.map((m) => m.id).filter((id) => id !== chosen && id !== 'gemini-3-pro-image')];
  const garmentData = b64(await blobToDataUrl(garment));
  const garmentMime = garment.type || 'image/jpeg';
  const prompt = tryOnPrompt({ group, type, color, brand, name, drawing });
  const parts = [
    { text: 'First image — the customer:' },
    { inline_data: { mime_type: 'image/jpeg', data: person.data } },
    { text: 'Second image — the product to try on:' },
    { inline_data: { mime_type: garmentMime, data: garmentData } },
    { text: prompt },
  ];
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
  const t0 = Date.now();
  const done = async (dataUrl, label) => {
    const out = await toJpeg(dataUrl);
    const before = await fitBefore(person.preview, out.w, out.h);
    return { image: out.image, before, model: label, space: 'Google Gemini', seconds: Math.round((Date.now() - t0) / 1000), provider: 'gemini' };
  };
  // настройки картинки в generateContent: поле менялось между версиями API — идём от нового к самому простому
  const configs = [
    { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: person.aspect } },
    { responseModalities: ['IMAGE'], responseFormat: { image: { aspectRatio: person.aspect } } },
    { responseModalities: ['TEXT', 'IMAGE'] },
  ];
  const CONFIG_RE = /image_?config|aspect_?ratio|response_?modalit|response_?format|unknown name|invalid json payload/i;
  let last = null;
  for (const id of queue) {
    const m = geminiModel(id);
    const label = `Gemini · ${m.name}`;
    const base = { model: label, provider: 'gemini', expected: m.expect, startedAt: t0 };
    onStatus({ ...base, stage: 'connect' });
    let ci = 0, empty = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      onStatus({ ...base, stage: 'generating', genAt: Date.now() });
      const res = await call(`${API}${encodeURIComponent(id)}:generateContent`, {
        method: 'POST', headers,
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: configs[ci] }),
      }, { signal, timeoutMs });
      if (res.ok) {
        let img;
        try { img = pickImage(res.json); } catch (e) {
          // картинки нет (фильтр, сбой): один повтор — чаще всего со второго раза получается
          last = e;
          if (++empty < 2) continue;
          break;
        }
        onStatus({ ...base, stage: 'download', progress: 1 });
        return done(img, label);
      }
      last = geminiError(res);
      if (last.code === 'GEMINI_FAILED' && CONFIG_RE.test(last.detail || '') && ci < configs.length - 1) { ci++; continue; }
      break;
    }
    if (last.code === 'GEMINI_MODEL') {
      // в generateContent модели нет — тот же запрос через Interactions API
      const res = await call(INTERACTIONS, {
        method: 'POST', headers,
        body: JSON.stringify({
          model: id,
          input: [
            { type: 'text', text: 'First image — the customer:' },
            { type: 'image', mime_type: 'image/jpeg', data: person.data },
            { type: 'text', text: 'Second image — the product to try on:' },
            { type: 'image', mime_type: garmentMime, data: garmentData },
            { type: 'text', text: prompt },
          ],
          response_format: { type: 'image', aspect_ratio: person.aspect },
        }),
      }, { signal, timeoutMs });
      if (res.ok) {
        const img = pickInteractionImage(res.json);
        onStatus({ ...base, stage: 'download', progress: 1 });
        return done(img, label);
      }
      const e2 = geminiError(res);
      if (e2.code !== 'GEMINI_MODEL' && e2.code !== 'GEMINI_FAILED') last = e2; // ключ, оплата, страна — причина важнее «модель не найдена»
    }
    if (last.code !== 'GEMINI_MODEL') throw last;
    onStatus({ stage: 'next', model: label });
  }
  throw last || err('GEMINI_FAILED');
}
