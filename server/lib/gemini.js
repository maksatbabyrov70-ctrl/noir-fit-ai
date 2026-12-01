'use strict';
/**
 * Google Gemini («Nano Banana») для AI-примерки на сервере магазина.
 * Ключ хранится ТОЛЬКО на сервере: GEMINI_API_KEY в .env — в браузер он не попадает.
 * Платно: Google списывает за каждое изображение с предоплаченного счёта (≈ $0.05 у gemini-nano-banana-2.1), дневного лимита GPU нет.
 * Используется, если не подключён FASHN. Модель — GEMINI_MODEL (по умолчанию gemini-nano-banana-2.1).
 * Тот же запрос, что в браузерной версии (client/src/lib/gemini.js): текст задания + фото человека + вещь.
 */
const NAMES = { 'gemini-nano-banana-2.1': 'Nano Banana 2.1', 'gemini-2.5-flash-image': 'Nano Banana', 'gemini-3.1-flash-image': 'Nano Banana 2', 'gemini-3-pro-image': 'Nano Banana Pro' };
const api = () => (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/models/').replace(/\/*$/, '/');
const model = () => process.env.GEMINI_MODEL || 'gemini-nano-banana-2.1';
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

const CONFIG_RE = /image_?config|aspect_?ratio|response_?modalit|response_?format|unknown name|invalid json payload/i;

/**
 * Генерация примерки. Возвращает { image: data URI, model } или бросает ошибку с понятным кодом.
 * Сначала generateContent (прежний интерфейс, поддерживается); если модели там нет — Interactions API.
 * Картинка не пришла (фильтр, сбой) — один повтор.
 */
async function tryOn({ personImage, garmentImage, garmentType, color, brand, name }) {
  if (!isConfigured()) throw fail(503, 'AI_NOT_CONFIGURED');
  const person = part(personImage), garment = part(garmentImage);
  if (!person || !garment) throw fail(400, 'INVALID_IMAGE');
  const aspect = aspectOf(person);
  const text = prompt({ type: garmentType, color, brand, name });
  const contents = [{ role: 'user', parts: [
    { text: 'First image — the customer:' }, person,
    { text: 'Second image — the product to try on:' }, garment,
    { text },
  ] }];
  // поле настроек картинки менялось между версиями API — от нового к самому простому
  const configs = [
    { responseModalities: ['IMAGE'], ...(aspect ? { imageConfig: { aspectRatio: aspect } } : {}) },
    { responseModalities: ['IMAGE'], ...(aspect ? { responseFormat: { image: { aspectRatio: aspect } } } : {}) },
    { responseModalities: ['TEXT', 'IMAGE'] },
  ];
  let ci = 0, empty = 0, noImage = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const { res, data } = await post(`${api()}${encodeURIComponent(model())}:generateContent`, { contents, generationConfig: configs[ci] });
    if (res.ok) {
      const cand = (data.candidates || [])[0];
      const parts = (cand && cand.content && cand.content.parts) || [];
      const img = parts.filter((p) => (p.inlineData || p.inline_data) && !p.thought).pop();
      if (img) {
        const d = img.inlineData || img.inline_data;
        return { image: `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`, model: label() };
      }
      noImage = fail(502, 'AI_GENERATION_FAILED', 'no image', { reason: (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || 'NO_IMAGE' });
      if (++empty < 2) continue;
      throw noImage;
    }
    const msg = String((data.error && data.error.message) || '');
    if (res.status === 400 && CONFIG_RE.test(msg) && ci < configs.length - 1) { ci++; continue; }
    if (res.status === 404) {
      const r2 = await post(api().replace(/models\/$/, 'interactions'), {
        model: model(),
        input: [
          { type: 'text', text: 'First image — the customer:' }, { type: 'image', mime_type: person.inline_data.mime_type, data: person.inline_data.data },
          { type: 'text', text: 'Second image — the product to try on:' }, { type: 'image', mime_type: garment.inline_data.mime_type, data: garment.inline_data.data },
          { type: 'text', text },
        ],
        response_format: { type: 'image', ...(aspect ? { aspect_ratio: aspect } : {}) },
      });
      if (r2.res.ok) {
        let found = null;
        for (const st of r2.data.steps || r2.data.outputs || []) {
          if (st && st.type && st.type !== 'model_output') continue;
          for (const c of (st && st.content) || []) if (c && c.type === 'image' && c.data) found = c;
        }
        if (found) return { image: `data:${found.mime_type || 'image/png'};base64,${found.data}`, model: label() };
        throw fail(502, 'AI_GENERATION_FAILED', 'no image', { reason: r2.data.status || 'NO_IMAGE' });
      }
      if (r2.res.status !== 404) throw providerError(r2.res, r2.data);
    }
    throw providerError(res, data);
  }
  throw noImage || fail(502, 'AI_PROVIDER_ERROR');
}

module.exports = { isConfigured, tryOn, label, prompt, dims };
