/**
 * AI-видео из примерки: нейросеть «оживляет» готовое AI-фото — человек в примеренной вещи двигается.
 * Это настоящая генерация видео (image-to-video): каждый кадр рисует нейросеть, а не наложение картинки на камеру.
 *
 *  • с ключом Google Gemini — модель Gemini Omni Flash (тот же Interactions API и тот же ключ, что у AI-фото):
 *    платно, без дневного лимита; Google считает цену за секунду ролика; на выбор 360p, 720p или 1080p
 *    и длина 4 или 8 секунд;
 *  • без ключа — открытая модель Wan 2.2 на бесплатных Spaces Hugging Face (ZeroGPU): общий дневной лимит
 *    с AI-фото, 1–2 ролика в день, около минуты на ролик, кадр 480p.
 *
 * Ключ Gemini берётся только из localStorage этого браузера и уходит только в Google (заголовок x-goog-api-key).
 * Готовый ролик живёт в памяти вкладки (blob:), в хранилище браузера не пишется.
 */
import * as lite from './gradio-lite.js';
import { hfToken, parseQuota, spaceStatus } from './vton.js';
import { geminiKey, geminiError, geminiCall } from './gemini.js';
import { loadImage } from './tryon-engine.js';

const GOOGLE = 'https://generativelanguage.googleapis.com';
const INTERACTIONS = `${GOOGLE}/v1beta/interactions`;
const RES_KEY = 'noir_video_res';
const LEN_KEY = 'noir_video_len';
const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Платная модель Google для видео. Тарифы Google (aistudio.google.com/docs/pricing, сверено 6 декабря 2026):
 * около $0.023 за секунду ролика 360p, $0.07 — 720p, $0.104 — 1080p (1080p Google получает увеличением
 * готового ролика); бесплатного уровня нет. Длина ролика у модели — от 3 до 15 секунд.
 * expect — сколько секунд обычно ждать ролик 4 с (оценка для полосы хода, не обещание).
 */
export const OMNI = {
  id: 'gemini-omni-1.2-flash', name: 'Gemini Omni Flash', seconds: 4,
  perSec: { '360p': 0.023, '720p': 0.07, '1080p': 0.104 },
  expect: { '360p': 50, '720p': 75, '1080p': 100 },
};
export const VIDEO_RES = ['360p', '720p', '1080p'];
export const VIDEO_LEN = [4, 8];
export const videoRes = {
  get() { try { const v = localStorage.getItem(RES_KEY); return VIDEO_RES.includes(v) ? v : '720p'; } catch { return '720p'; } },
  set(v) { try { if (VIDEO_RES.includes(v)) localStorage.setItem(RES_KEY, v); } catch { /* приватный режим */ } },
};
export const videoLen = {
  get() { try { const v = Number(localStorage.getItem(LEN_KEY)); return VIDEO_LEN.includes(v) ? v : OMNI.seconds; } catch { return OMNI.seconds; } },
  set(v) { try { if (VIDEO_LEN.includes(Number(v))) localStorage.setItem(LEN_KEY, String(v)); } catch { /* приватный режим */ } },
};
/** Цена одного ролика в долларах, строкой: 4 с — '0.09' (360p), '0.28' (720p), '0.42' (1080p); 8 с — вдвое больше */
export const omniCost = (res = videoRes.get(), len = videoLen.get()) => (len * (OMNI.perSec[res] || OMNI.perSec['720p'])).toFixed(2);
const omniExpect = (res, len) => Math.round((OMNI.expect[res] || OMNI.expect['720p']) * (1 + (len - OMNI.seconds) * 0.12));
/** Длинная сторона первого кадра: под 1080p нужен кадр 1080×1920, иначе ролик выйдет мягким */
const frameSide = (res) => (res === '1080p' ? 1920 : 1280);

/**
 * Бесплатная модель: Wan 2.2 (image-to-video) на Spaces с ZeroGPU. 4 шага и 3 секунды — чтобы один ролик
 * просил у дневного лимита как можно меньше секунд GPU (у Space запрос растёт с числом шагов и кадров).
 */
export const WAN = {
  name: 'Wan 2.2', api: '/generate_video', seconds: 3, steps: 4, expect: 55,
  spaces: ['zerogpu-aoti/wan2-2-fp8da-aoti-faster', 'r3gm/wan2-2-fp8da-aoti-preview', 'Saravutw/WAN2.2_I2V_LIGHTNING_4-8step_custom'],
};

/** Кто снимет ролик: Gemini (если в браузере есть ключ) или бесплатная Wan 2.2 */
export const videoPlan = () => (geminiKey.get()
  ? { provider: 'gemini', model: OMNI.name, seconds: videoLen.get(), res: videoRes.get(), cost: omniCost() }
  : { provider: 'hf', model: WAN.name, seconds: WAN.seconds });

const PROMPT_WAN = 'The person stays in place and slowly turns the body a little to the left and then to the right, showing the outfit. Natural subtle movement, the clothing fabric moves realistically. Same face, same clothes, same background, static camera, photorealistic.';
const PROMPT_OMNI = 'Use the image as the first frame of the video. The person stays in place, slowly turns the body a little to the left, then to the right, then looks at the camera; arms relaxed. The clothing fabric moves realistically with the body. Keep exactly the same face, hair, body shape, clothing design and colors, and the same background. Static camera, one continuous shot, photorealistic. No text, no captions, no other people. Quiet room sound, no speech, no music.';

/* ---------- первый кадр ---------- */

/**
 * Первый кадр ролика: AI-фото, обрезанное по центру до 9:16 (альбомное — до 16:9). Такие пропорции понимают обе
 * модели, а узкий кадр ещё и экономит бесплатный лимит GPU. При обрезке по высоте голова остаётся в кадре.
 */
export async function startFrame(src, { long = 1280 } = {}) {
  const img = await loadImage(src);
  const W = img.naturalWidth, H = img.naturalHeight;
  const portrait = H >= W;
  const ar = portrait ? 9 / 16 : 16 / 9; // ширина к высоте
  let sw = W, sh = H;
  if (W / H > ar) sw = Math.round(H * ar); else sh = Math.round(W / ar);
  const sx = Math.round((W - sw) / 2), sy = Math.round((H - sh) * (portrait ? 0.3 : 0.5));
  const k = Math.min(1, long / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round((sw * k) / 2) * 2); c.height = Math.max(2, Math.round((sh * k) / 2) * 2);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  let blob;
  try { blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/jpeg', 0.92)); } catch (e) {
    throw err('VIDEO_SOURCE', { detail: String((e && e.message) || e) }); // фото с чужого сервера браузер не даёт прочитать
  }
  return { blob, dataUrl: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height, aspect: portrait ? '9:16' : '16:9' };
}

const b64 = (dataUrl) => String(dataUrl).slice(String(dataUrl).indexOf(',') + 1);
function b64ToBlob(data, type) {
  const bin = atob(String(data).replace(/\s+/g, ''));
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
const asVideo = (blob) => (/^video\//.test(blob.type) ? blob : new Blob([blob], { type: 'video/mp4' }));

/* ---------- Google Gemini Omni Flash ---------- */

/** Видео в ответе Interactions API: шаг model_output → блок type "video" с data (base64) или uri */
export function pickVideo(json) {
  if (!json) return null;
  let found = null;
  for (const st of json.steps || json.outputs || []) {
    if (st && st.type && st.type !== 'model_output') continue;
    for (const c of (st && st.content) || []) if (c && c.type === 'video' && (c.data || c.uri)) found = c;
  }
  const ov = json.output_video || json.outputVideo; // так его называют библиотеки Google
  if (!found && ov && (ov.data || ov.uri)) found = ov;
  return found;
}

/**
 * Если Google отдал не сам ролик, а ссылку на файл: файл появляется не сразу — несколько попыток.
 * Ключ прикладывается только к адресам самого Gemini API. Если в доступе отказано или браузеру дважды подряд
 * не дали даже обратиться к файлу, ждать дальше бессмысленно — вызывающий код возьмёт ролик другим путём.
 */
async function fetchGoogleFile(uri, key, signal) {
  let own = false;
  try { own = new URL(uri).origin === GOOGLE; } catch { /* не адрес */ }
  let last = '', blocked = 0;
  for (let i = 0; i < 12; i++) {
    if (signal && signal.aborted) throw err('VTON_CANCELLED');
    try {
      const r = await fetch(uri, { headers: own ? { 'x-goog-api-key': key } : {}, credentials: 'omit', cache: 'no-store', signal });
      blocked = 0;
      if (r.ok) { const b = await r.blob(); if (b.size > 2000) return b; last = 'пустой файл'; } else {
        last = `HTTP ${r.status}`;
        if (r.status === 401 || r.status === 403) break; // отказ в доступе сам не пройдёт
      }
    } catch (e) {
      if (signal && signal.aborted) throw err('VTON_CANCELLED');
      last = String((e && e.message) || e);
      if (++blocked >= 2) break;
    }
    await sleep(3000);
  }
  throw err('GEMINI_NOVIDEO', { detail: `файл видео не скачался: ${last}` });
}

/** Запись Google о генерации: в ней ролик лежит целиком (base64), даже если в ответе была только ссылка */
async function getInteraction(id, key, signal) {
  const r = await geminiCall(`${INTERACTIONS}/${encodeURIComponent(id)}`, { method: 'GET', headers: { 'x-goog-api-key': key } }, { signal, timeoutMs: 120000 });
  if (!r.ok) throw geminiError(r);
  return r.json;
}

const FINISHED = /^(completed|failed|cancell?ed|incomplete|error|expired)$/i;

/** Google ответил раньше, чем ролик готов (фоновый режим): спрашиваем ту же запись, пока она не завершится */
async function waitInteraction(json, key, signal, until) {
  let cur = json;
  while (cur && cur.id && cur.status && !FINISHED.test(String(cur.status)) && !pickVideo(cur)) {
    if (Date.now() > until) throw err('VTON_TIMEOUT', { detail: `Google не закончил ролик (${cur.status})` });
    await sleep(4000);
    if (signal && signal.aborted) throw err('VTON_CANCELLED');
    cur = await getInteraction(cur.id, key, signal);
  }
  return cur;
}

/**
 * Один платный запрос — один ролик. Настройки — как советует Google: обычный ролик приходит сразу в ответе
 * и у Google не хранится; ролик 1080p большой, поэтому его отдают ссылкой на файл (для неё запрос хранится
 * у Google). Повторная генерация не запускается никогда: если Google отклонил сам запрос (HTTP 400, денег
 * не списано) — он отправляется ещё раз без дополнительных настроек; если ролик снят, но файл по ссылке
 * не скачался — тот же ролик берётся из записи о генерации.
 */
async function viaOmni({ key, frame, onStatus, signal, timeoutMs }) {
  const res = videoRes.get(), len = videoLen.get();
  const t0 = Date.now();
  const base = { model: OMNI.name, provider: 'gemini', expected: omniExpect(res, len), startedAt: t0 };
  onStatus({ ...base, stage: 'generating', genAt: t0 });
  const core = {
    model: OMNI.id,
    input: [
      { type: 'image', data: b64(frame.dataUrl), mime_type: 'image/jpeg' },
      { type: 'text', text: PROMPT_OMNI },
    ],
  };
  const fmt = { type: 'video', duration: `${len}s`, resolution: res, aspect_ratio: frame.aspect };
  const byLink = res === '1080p';
  const bodies = [
    byLink
      ? { ...core, response_format: { ...fmt, delivery: 'uri' }, store: true, background: false, stream: false }
      : { ...core, response_format: fmt, store: false, background: false, stream: false },
    { ...core, response_format: fmt }, // только то, что есть в каждом примере Google
  ];
  let r = null;
  for (let i = 0; i < bodies.length; i++) {
    r = await geminiCall(INTERACTIONS, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(bodies[i]) }, { signal, timeoutMs });
    if (r.ok) break;
    // ключ, оплата, страна, частота — второй запрос их не исправит
    if (r.status !== 400 || geminiError(r).code !== 'GEMINI_FAILED') break;
  }
  if (!r.ok) throw geminiError(r);
  const json = await waitInteraction(r.json, key, signal, t0 + timeoutMs);
  const v = pickVideo(json);
  if (!v) {
    // ролика нет: фильтр безопасности или сбой — показываем, что ответил Google
    const said = ((json && json.steps) || []).flatMap((s) => (s && s.content) || []).filter((c) => c && c.type === 'text' && c.text).map((c) => c.text).join(' ');
    throw err('GEMINI_NOVIDEO', { detail: `${(json && json.status) || 'no video'}${said ? `: ${said.slice(0, 300)}` : ''}` });
  }
  onStatus({ ...base, stage: 'download', progress: 1, genAt: t0 });
  const type = v.mime_type || v.mimeType || 'video/mp4';
  let blob;
  if (v.data) blob = b64ToBlob(v.data, type);
  else {
    try { blob = await fetchGoogleFile(v.uri, key, signal); } catch (e) {
      if (e.code === 'VTON_CANCELLED' || !json.id) throw e;
      const again = await getInteraction(json.id, key, signal).catch((x) => { if (x && x.code === 'VTON_CANCELLED') throw x; return null; });
      const v2 = pickVideo(again);
      if (!v2 || !v2.data) throw e;
      blob = b64ToBlob(v2.data, v2.mime_type || v2.mimeType || type);
    }
  }
  return { blob: asVideo(blob), model: OMNI.name, provider: 'gemini', duration: len, res };
}

/* ---------- Wan 2.2 на Hugging Face ---------- */

const clamp = (v, lo, hi) => Math.min(typeof hi === 'number' ? hi : v, Math.max(typeof lo === 'number' ? lo : v, v));

/**
 * Аргументы функции Space. У копий одного и того же приложения поля могут идти в разном порядке и с лишними
 * настройками, поэтому берём описание полей из конфигурации самого Space: своё подставляем по смыслу поля
 * (фото, описание, длительность, шаги, зерно), всё остальное оставляем как задумал автор Space.
 */
export function wanArgs(app, api, { file, prompt, seconds, steps }) {
  const name = String(api).replace(/^\//, '');
  const dep = ((app.cfg && app.cfg.dependencies) || []).find((d) => d && d.api_name === name);
  const comps = new Map((((app.cfg && app.cfg.components) || [])).map((c) => [c.id, c]));
  const ids = (dep && Array.isArray(dep.inputs) && dep.inputs) || [];
  const known = ids.length && ids.every((id) => comps.has(id));
  // описания полей нет — порядок как у исходного приложения Wan 2.2
  if (!known) return [file, prompt, steps, '', seconds, 1, 1, 42, true];
  let gotImage = false, gotPrompt = false;
  return ids.map((id) => {
    const c = comps.get(id) || {};
    const p = c.props || {};
    const label = `${p.label || ''} ${p.elem_id || ''} ${p.info || ''}`.toLowerCase();
    switch (c.type) {
      case 'image': if (gotImage) return null; gotImage = true; return file; // второе фото (последний кадр) не задаём
      case 'textbox':
        if (/negative/.test(label)) return p.value ?? '';
        if (gotPrompt) return p.value ?? '';
        gotPrompt = true; return prompt;
      case 'slider': case 'number':
        if (/duration|second|length/.test(label)) return clamp(seconds, p.minimum, p.maximum);
        if (/step/.test(label)) return clamp(steps, p.minimum, p.maximum);
        if (/seed/.test(label)) return 42;
        return p.value ?? null;
      case 'checkbox': return /random/.test(label) ? true : !!p.value;
      default: return p.value ?? null;
    }
  });
}

/**
 * Имя функции Space, которая снимает ролик. Обычно это /generate_video; у копии с другим именем берём ту
 * функцию, которая принимает фото и возвращает видео.
 */
export function wanApi(app) {
  const deps = ((app.cfg && app.cfg.dependencies) || []).filter((d) => d && typeof d.api_name === 'string' && d.api_name);
  const want = WAN.api.replace(/^\//, '');
  if (deps.some((d) => d.api_name === want)) return WAN.api;
  const type = new Map((((app.cfg && app.cfg.components) || [])).map((c) => [c.id, c.type]));
  const has = (ids, t) => Array.isArray(ids) && ids.some((id) => type.get(id) === t);
  const d = deps.find((x) => has(x.inputs, 'image') && has(x.outputs, 'video'));
  return d ? `/${d.api_name}` : WAN.api;
}

/** Файл ролика в ответе Space: { video: { url, path } } у новых Gradio, { url, path } или строка у старых */
function wanFile(app, data) {
  const d = Array.isArray(data) ? data[0] : data;
  const f = d && typeof d === 'object' && d.video ? d.video : d;
  return lite.fileUrl(app, f);
}

const QUOTA_RE = /quota|exceeded your|gpu limit|daily limit|run out of|requested vs|ZeroGPU.*(limit|left)|runs limit/i;

async function wanOnSpace(space, { frame, onStatus, signal, timeoutMs, token }) {
  const t0 = Date.now();
  const base = { model: WAN.name, provider: 'hf', space, expected: WAN.expect, startedAt: t0 };
  let genAt = 0;
  const map = (x) => {
    if (!x || !x.code) return err('VTON_FAILED', { detail: String((x && x.message) || x), model: WAN.name, space });
    const detail = x.detail || x.message;
    switch (x.code) {
      case 'CANCELLED': return err('VTON_CANCELLED');
      case 'RATE': return err('VTON_RATE', { detail, space });
      case 'AUTH': return err(token ? 'VTON_TOKEN' : 'VTON_DOWN', { detail, space });
      case 'DOWN': return err('VTON_DOWN', { detail, space });
      case 'NET': return err('VTON_NETWORK_FAIL', { detail, space });
      case 'TIMEOUT': return err(genAt ? 'VTON_TIMEOUT' : 'VTON_DOWN', { detail, space });
      case 'PROTOCOL': return err('VTON_PROTOCOL', { detail, space });
      default: return QUOTA_RE.test(detail) ? err('VTON_QUOTA', { detail, space, quota: parseQuota(detail) }) : err('VTON_FAILED', { detail, space });
    }
  };
  onStatus({ ...base, stage: 'connect' });
  let app, data;
  try {
    app = await lite.connect(space, { token, signal });
    const api = wanApi(app);
    data = await lite.predict(app, api, (f) => wanArgs(app, api, { file: f(frame.blob), prompt: PROMPT_WAN, seconds: WAN.seconds, steps: WAN.steps }), {
      signal, timeout: timeoutMs,
      onEvent: (ev) => { if (ev.stage === 'generating' && !genAt) genAt = Date.now(); onStatus({ ...base, ...ev, genAt: genAt || undefined }); },
    });
  } catch (x) { throw map(x); }
  const url = wanFile(app, data);
  if (!url) throw err('VTON_FAILED', { detail: 'Space не вернул видео', space });
  onStatus({ ...base, stage: 'download', progress: 1, genAt });
  // у Space несколько копий: файл лежит на той, что его сделала, — при промахе пробуем ещё
  let last = '';
  for (let i = 0; i < 4; i++) {
    if (signal && signal.aborted) throw err('VTON_CANCELLED');
    try {
      const r = await fetch(url, { headers: app.headers, credentials: 'omit', cache: 'no-store', signal });
      if (r.ok) { const b = await r.blob(); if (b.size > 8000) return { blob: asVideo(b), model: WAN.name, provider: 'hf', space, duration: WAN.seconds }; last = 'пустой файл'; } else last = `HTTP ${r.status}`;
    } catch (e) {
      if (signal && signal.aborted) throw err('VTON_CANCELLED');
      last = String((e && e.message) || e);
    }
    await sleep(900);
  }
  throw err('VTON_FAILED', { detail: `ролик готов, но не скачался: ${last}`, space });
}

const BROKEN = ['RUNTIME_ERROR', 'BUILD_ERROR', 'CONFIG_ERROR', 'NO_APP_FILE', 'PAUSED', 'STOPPED', 'DELETING'];
// после этих причин другая копия Space не поможет: лимит общий, отмена — это отмена
const FINAL = ['VTON_CANCELLED', 'VTON_QUOTA', 'VTON_RATE', 'VTON_TOKEN'];

async function viaWan(ctx) {
  const tried = [];
  let last = null;
  for (const space of WAN.spaces) {
    const st = await spaceStatus(space).catch(() => ({ stage: 'UNKNOWN' }));
    if (st && BROKEN.includes(st.stage)) { tried.push({ space, code: 'VTON_DOWN', detail: `Space: ${st.stage}` }); continue; }
    try { return await wanOnSpace(space, ctx); } catch (e) {
      last = e; tried.push({ space, code: e.code, detail: e.detail });
      if (FINAL.includes(e.code)) break;
      ctx.onStatus({ stage: 'retry', model: WAN.name, provider: 'hf' });
    }
  }
  throw Object.assign(last || err('VTON_DOWN', { detail: 'все Spaces с Wan 2.2 недоступны' }), { tried });
}

/* ---------- запуск ---------- */

/**
 * Снять ролик из AI-фото.
 * onStatus({ stage: 'prep'|'connect'|'queue'|'generating'|'download'|'retry'|'next', model, provider, position, eta, progress, expected, genAt })
 * Возвращает { url (blob:), blob, poster, model, provider, duration, res, seconds, notice } —
 * notice: почему не сработал Gemini, если ролик в итоге сняла бесплатная нейросеть.
 */
export async function makeVideo({ image, onStatus = () => {}, signal = null }) {
  const t0 = Date.now();
  if (signal && signal.aborted) throw err('VTON_CANCELLED');
  onStatus({ stage: 'prep' });
  const key = geminiKey.get();
  const frame = await startFrame(image, { long: key ? frameSide(videoRes.get()) : 1280 });
  let out = null, notice = null;
  if (key) {
    try { out = await viaOmni({ key, frame, onStatus, signal, timeoutMs: 360000 }); } catch (e) {
      if (e.code === 'VTON_CANCELLED') throw e;
      notice = { code: e.code, detail: e.detail || '' };
      onStatus({ stage: 'next', model: WAN.name, provider: 'hf' });
    }
  }
  if (!out) {
    try { out = await viaWan({ frame, onStatus, signal, timeoutMs: 240000, token: hfToken.get() }); } catch (e) {
      throw Object.assign(e, { gemini: notice });
    }
  }
  if (signal && signal.aborted) throw err('VTON_CANCELLED');
  return { ...out, url: URL.createObjectURL(out.blob), poster: frame.dataUrl, w: frame.w, h: frame.h, notice, seconds: Math.round((Date.now() - t0) / 1000) };
}
