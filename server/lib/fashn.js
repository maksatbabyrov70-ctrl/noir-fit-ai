'use strict';
/**
 * Интеграция FASHN AI Virtual Try-On (https://docs.fashn.ai).
 * Ключ хранится ТОЛЬКО на сервере: FASHN_API_KEY в .env.
 * Одежда (tops/bottoms/one-pieces) -> модель tryon-v1.6 (1 кредит за изображение).
 * Обувь и аксессуары -> модель tryon-max (product_image), generation_mode=fast.
 */
const API = process.env.FASHN_API_URL || 'https://api.fashn.ai/v1';

const CATEGORY = {
  tshirt: 'tops', longsleeve: 'tops', shirt: 'tops', hoodie: 'tops', jacket: 'tops', puffer: 'tops',
  pants: 'bottoms', jeans: 'bottoms', shorts: 'bottoms', skirt: 'bottoms', dress: 'one-pieces',
};

const isConfigured = () => !!process.env.FASHN_API_KEY;

async function call(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.FASHN_API_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data?.error?.message || data?.message || `FASHN HTTP ${res.status}`);
    e.status = 502; e.code = 'AI_PROVIDER_ERROR'; e.details = { http: res.status, provider: data?.error || data };
    throw e;
  }
  return data;
}

/** Запускает генерацию и ждёт результат (до ~120 с). Возвращает data URI или URL изображения. */
async function tryOn({ personImage, garmentImage, garmentType }) {
  if (!isConfigured()) { const e = new Error('AI_NOT_CONFIGURED'); e.status = 503; e.code = 'AI_NOT_CONFIGURED'; throw e; }
  const cat = CATEGORY[garmentType];
  const body = cat
    ? { model_name: 'tryon-v1.6', inputs: { model_image: personImage, garment_image: garmentImage, category: cat, mode: 'balanced', garment_photo_type: 'auto', output_format: 'jpeg', return_base64: true } }
    : { model_name: 'tryon-max', inputs: { model_image: personImage, product_image: garmentImage, generation_mode: 'fast', output_format: 'jpeg', return_base64: true } };
  const { id, error } = await call('/run', { method: 'POST', body: JSON.stringify(body) });
  if (!id) { const e = new Error(error?.message || 'AI_PROVIDER_ERROR'); e.status = 502; e.code = 'AI_PROVIDER_ERROR'; throw e; }
  const started = Date.now();
  while (Date.now() - started < 120000) {
    await new Promise((r) => setTimeout(r, 2500));
    const st = await call(`/status/${encodeURIComponent(id)}`);
    if (st.status === 'completed' && st.output && st.output[0]) return { image: st.output[0], predictionId: id, model: body.model_name };
    if (['failed', 'canceled', 'time_out'].includes(st.status)) {
      const e = new Error(st.error?.message || st.status); e.status = 502; e.code = 'AI_GENERATION_FAILED'; e.details = st.error; throw e;
    }
  }
  const e = new Error('AI_TIMEOUT'); e.status = 504; e.code = 'AI_TIMEOUT'; throw e;
}

module.exports = { isConfigured, tryOn, CATEGORY };
