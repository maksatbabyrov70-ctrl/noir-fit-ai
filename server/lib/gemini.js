'use strict';
/**
 * Google Gemini («Nano Banana») для AI-примерки на сервере магазина.
 * Ключ хранится ТОЛЬКО на сервере: GEMINI_API_KEY в .env — в браузер он не попадает.
 * Платно: Google списывает за каждое изображение с предоплаченного счёта (у gemini-nano-banana-2.1 — $0.0336 за 1K
 * и $0.0504 за 2K плюс входные фото), дневного лимита GPU нет, бесплатного уровня для картинок нет.
 * Используется, если не подключён FASHN. Модель — GEMINI_MODEL (по умолчанию gemini-nano-banana-2.1),
 * чёткость — GEMINI_IMAGE_SIZE (1K или 2K, по умолчанию 2K).
 * Тот же запрос, что в браузерной версии (client/src/lib/gemini.js): текст задания + фото человека + вещь.
 * Основной интерфейс Google — Interactions API, запасной — generateContent.
 */
const NAMES = { 'gemini-nano-banana-2.1': 'Nano Banana 2.1', 'gemini-3.1-flash-image': 'Nano Banana 2', 'gemini-3-pro-image': 'Nano Banana Pro' };
const api = () => (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/models/').replace(/\/*$/, '/');
const model = () => process.env.GEMINI_MODEL || 'gemini-nano-banana-2.1';
const imageSize = () => (/^(1K|2K|4K)$/.test(process.env.GEMINI_IMAGE_SIZE || '') ? process.env.GEMINI_IMAGE_SIZE : '2K');
const isConfigured = () => !!process.env.GEMINI_API_KEY;
const label = () => `Gemini · ${NAMES[model()] || model()}`;

const GROUP = {
  tshirt: 'top', longsleeve: 'top', shirt: 'top', hoodie: 'top', jacket: 'top', puffer: 'top',
  pants: 'pants', jeans: 'pants', shorts: 'shorts', skirt: 'skirt', dress: 'dress',
  sneakers: 'shoes', boots: 'shoes', cap: 'cap', bag: 'bag', backpack: 'bag',
};
const TYPE_EN = {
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
  shoes: 'Replace only the footwear; keep all the clothing unchanged.',
  cap: 'The person wears the cap on the head; keep all the clothing unchanged.',
  bag: 'The person carries the bag naturally on the shoulder or in the hand; keep all the clothing unchanged.',
};

function prompt({ type, color = '', brand = '', name = '' }) {
  const kind = TYPE_EN[type] || 'garment';
  const what = [color, kind].filter(Boolean).join(' ') + (brand ? ` by ${brand}` : '') + (name ? ` (${name})` : '');
  return [
    'Virtual try-on for an online clothing store.',
    `Create a photorealistic photo of the SAME person from the first image wearing the ${what} shown in the second image.`,
    "Preserve exactly the person's face and identity, hairstyle, skin tone, body shape and proportions, pose, camera angle, framing, background and lighting.",
    `Reproduce the ${kind} faithfully: color, fabric and texture, pattern, prints and logos, cut, neckline, sleeves and length, with a natural fit, realistic folds and shadows.`,
    "The second image shows the product, possibly worn by a different person: take only the product itself. Never copy that person's face, hair, body, pose or the background of the second image.",
    KEEP[GROUP[type] || 'top'],
    'Do not add text, watermarks, extra people or accessories that are not in the images. Return one image only.',
  ].join(' ');
}

const part = (dataUrl) => {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec(String(dataUrl || ''));
  return m ? { inline_data: { mime_type: m[1], data: m[2] } } : null;
};

/** Размер картинки по заголовку PNG/JPEG — чтобы результат был в тех же пропорциях, что фото человека */
function dims(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}
const RATIOS = [[9, 16], [2, 3], [3, 4], [4, 5], [1, 1], [5, 4], [4, 3], [3, 2], [16, 9]];
function aspectOf(p) {
  try {
    const d = dims(Buffer.from(p.inline_data.data.slice(0, 200000), 'base64'));
    if (!d || !d.w || !d.h) return null;
    let best = RATIOS[0], bd = Infinity;
    for (const q of RATIOS) { const x = Math.abs(Math.log(q[0] / q[1] / (d.w / d.h))); if (x < bd) { bd = x; best = q; } }
    return `${best[0]}:${best[1]}`;
  } catch { return null; }
}

const fail = (status, code, message, details) => Object.assign(new Error(message || code), { status, code, details });

async function post(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(Number(process.env.GEMINI_TIMEOUT_MS || 150000)),
    });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw fail(504, 'AI_TIMEOUT');
    throw fail(502, 'AI_PROVIDER_ERROR', String((e && e.message) || e));
  }
  return { res, data: await res.json().catch(() => ({})) };
}

/** Ошибка Google → понятный код (оплата, прочее) */
function providerError(res, data) {
  const er = data.error || {};
  const all = `${er.status || ''} ${er.message || ''} ${JSON.stringify(er.details || '')}`;
  const details = { http: res.status, provider: er.status || null, message: String(er.message || '').slice(0, 300) };
  // 402 — на предоплаченном счёте проекта кончились деньги; у бесплатного уровня на картинки лимит 0
  if (res.status === 402 || (res.status === 429 && /free_tier|FreeTier|limit: 0\b/i.test(all)) || /BILLING_DISABLED|enable billing|prepay/i.test(all)) return fail(502, 'AI_BILLING', er.message, details);
  return fail(502, 'AI_PROVIDER_ERROR', er.message || `Gemini HTTP ${res.status}`, details);
}

// Google не принял поле настроек картинки — это видно по тексту ошибки 400
const SHAPE_RE = /response_?format|image_?size|aspect_?ratio|mime_?type|image_?config|response_?modalit|unknown name|unknown field|cannot find field|invalid json payload|unrecognized/i;
const noImage = (reason) => fail(502, 'AI_GENERATION_FAILED', 'no image', { reason: reason || 'NO_IMAGE' });
// после этих причин второй интерфейс пробовать бессмысленно
const stops = (e) => ['AI_BILLING', 'AI_TIMEOUT', 'AI_GENERATION_FAILED'].includes(e.code)
  || (e.details && ([401, 403, 429].includes(e.details.http) || /API key not valid|API_KEY_INVALID|API key expired/i.test(e.details.message || '')));

/** Основной интерфейс: Interactions API (картинка — в шаге model_output) */
async function viaInteractions({ person, garment, text, aspect }) {
  const fmt = (o) => ({ type: 'image', ...o });
  const formats = [
    fmt({ mime_type: 'image/jpeg', ...(aspect ? { aspect_ratio: aspect } : {}), image_size: imageSize() }),
    fmt({ ...(aspect ? { aspect_ratio: aspect } : {}), image_size: imageSize() }),
    fmt(aspect ? { aspect_ratio: aspect } : {}),
    null,
  ];
  let fi = 0, empty = 0, last = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const body = {
      model: model(),
      input: [
        { type: 'text', text: 'First image — the customer:' }, { type: 'image', mime_type: person.inline_data.mime_type, data: person.inline_data.data },
        { type: 'text', text: 'Second image — the product to try on:' }, { type: 'image', mime_type: garment.inline_data.mime_type, data: garment.inline_data.data },
        { type: 'text', text },
      ],
    };
    if (formats[fi]) body.response_format = formats[fi];
    const { res, data } = await post(api().replace(/models\/$/, 'interactions'), body);
    if (res.ok) {
      let found = null;
      for (const st of data.steps || data.outputs || []) {
        if (st && st.type && st.type !== 'model_output') continue;
        for (const c of (st && st.content) || []) if (c && c.type === 'image' && c.data) found = c;
      }
      const oi = data.output_image || data.outputImage;
      if (!found && oi && oi.data) found = oi;
      if (found) return `data:${found.mime_type || found.mimeType || 'image/png'};base64,${found.data}`;
      last = noImage(data.status);
      if (++empty < 2) continue; // картинки нет (фильтр, сбой) — один повтор
      throw last;
    }
    const msg = String((data.error && data.error.message) || '');
    if (res.status === 400 && SHAPE_RE.test(msg) && fi < formats.length - 1) { fi++; continue; }
    throw providerError(res, data);
  }
  throw last || fail(502, 'AI_PROVIDER_ERROR');
}

/** Запасной интерфейс: generateContent */
async function viaGenerate({ person, garment, text, aspect }) {
  const contents = [{ role: 'user', parts: [
    { text: 'First image — the customer:' }, person,
    { text: 'Second image — the product to try on:' }, garment,
    { text },
  ] }];
  // настройки картинки: в REST — responseFormat.image, в библиотеках Google — imageConfig; от полного к самому простому
  const configs = [
    { responseModalities: ['IMAGE'], responseFormat: { image: { ...(aspect ? { aspectRatio: aspect } : {}), imageSize: imageSize() } } },
    { responseModalities: ['IMAGE'], imageConfig: { ...(aspect ? { aspectRatio: aspect } : {}), imageSize: imageSize() } },
    { responseModalities: ['IMAGE'], ...(aspect ? { imageConfig: { aspectRatio: aspect } } : {}) },
    { responseModalities: ['TEXT', 'IMAGE'] },
  ];
  let ci = 0, empty = 0, last = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { res, data } = await post(`${api()}${encodeURIComponent(model())}:generateContent`, { contents, generationConfig: configs[ci] });
    if (res.ok) {
      const cand = (data.candidates || [])[0];
      const parts = (cand && cand.content && cand.content.parts) || [];
      const img = parts.filter((p) => (p.inlineData || p.inline_data) && !p.thought).pop();
      if (img) { const d = img.inlineData || img.inline_data; return `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`; }
      last = noImage((data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason));
      if (++empty < 2) continue;
      throw last;
    }
    const msg = String((data.error && data.error.message) || '');
    if (res.status === 400 && SHAPE_RE.test(msg) && ci < configs.length - 1) { ci++; continue; }
    throw providerError(res, data);
  }
  throw last || fail(502, 'AI_PROVIDER_ERROR');
}

let prefApi = null; // какой интерфейс сработал в прошлый раз
/**
 * Генерация примерки. Возвращает { image: data URI, model } или бросает ошибку с понятным кодом.
 * Сначала Interactions API; если он не знает модель, не принял формат или недоступен — generateContent.
 * Нет денег, неверный ключ, превышена частота, нет картинки — второй интерфейс не пробуем: ответ будет тем же.
 */
async function tryOn({ personImage, garmentImage, garmentType, color, brand, name }) {
  if (!isConfigured()) throw fail(503, 'AI_NOT_CONFIGURED');
  const person = part(personImage), garment = part(garmentImage);
  if (!person || !garment) throw fail(400, 'INVALID_IMAGE');
  const input = { person, garment, aspect: aspectOf(person), text: prompt({ type: garmentType, color, brand, name }) };
  const errs = [];
  for (const which of prefApi === 'g' ? ['g', 'i'] : ['i', 'g']) {
    try {
      const image = which === 'i' ? await viaInteractions(input) : await viaGenerate(input);
      prefApi = which;
      return { image, model: label() };
    } catch (e) {
      if (stops(e)) throw e;
      errs.push(e);
    }
  }
  throw errs.find((e) => !(e.details && e.details.http === 404)) || errs[0];
}

module.exports = { isConfigured, tryOn, label, prompt, dims };
