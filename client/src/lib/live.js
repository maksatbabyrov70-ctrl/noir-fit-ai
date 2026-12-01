/**
 * Живая AI-примерка прямо в видео — как в Anywear: модель Decart Lucy V-TON.
 * Камера уходит в Decart по WebRTC, обратно приходит видео, где на вас уже надета вещь
 * (с настоящей физикой ткани, ~1,5 секунды после выбора вещи).
 *
 * Ключ:
 *  • полная версия (npm start): DECART_API_KEY в .env → сервер выдаёт короткоживущий токен;
 *  • сайт без сервера (GitHub Pages): ключ вводится в настройках и хранится только в этом браузере.
 * Цена у Decart: ~2 кредита ($0.02) за секунду генерации; новым аккаунтам дают бесплатные кредиты.
 */
import { post } from './api.js';
import { GROUP } from './tryon-engine.js';
import { garmentBlob } from './vton.js';

const SDK_URLS = ['https://cdn.jsdelivr.net/npm/@decartai/sdk/+esm', 'https://esm.sh/@decartai/sdk'];
const KEY = 'noir_decart_key';
export const LIVE_PRICE_PER_SEC = 0.02;

export const liveKey = {
  get() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } },
  set(v) { try { if (v) localStorage.setItem(KEY, String(v).trim()); else localStorage.removeItem(KEY); } catch { /* приватный режим */ } },
};
export const liveAvailable = (meta) => !!(meta && meta.features && meta.features.live) || !!liveKey.get();

let sdkMod = null;
async function sdk() {
  if (sdkMod) return sdkMod;
  let last;
  for (const u of SDK_URLS) {
    try { sdkMod = await import(/* webpackIgnore: true */ u); if (sdkMod.createDecartClient) return sdkMod; } catch (e) { last = e; }
  }
  sdkMod = null;
  throw Object.assign(new Error('LIVE_NETWORK'), { code: 'LIVE_NETWORK', cause: last });
}

function mapErr(e) {
  if (e && /^LIVE_/.test(e.code || '')) return e;
  const c = e && (e.code || e.name);
  const msg = String((e && e.message) || e || '');
  const code = c === 'INVALID_API_KEY' || c === 'TOKEN_EXPIRED' || /401|unauthor|invalid api key/i.test(msg) ? 'LIVE_KEY'
    : /credit|balance|quota|insufficient|payment|402/i.test(msg) ? 'LIVE_CREDITS'
      : c === 'WEB_RTC_ERROR' ? 'LIVE_NETWORK'
        : c === 'NotAllowedError' || c === 'SecurityError' ? 'LIVE_DENIED' : 'LIVE_FAILED';
  return Object.assign(new Error(code), { code, detail: msg });
}

const TYPE_EN = { tshirt: 'T-shirt', longsleeve: 'long sleeve top', shirt: 'shirt', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer jacket', jeans: 'jeans', pants: 'trousers', shorts: 'shorts', dress: 'dress', skirt: 'skirt', sneakers: 'sneakers', shoes: 'shoes', boots: 'boots', cap: 'cap', bag: 'bag' };

const KEEP = "keeping the person's face, pose, body shape, lighting and the background unchanged";

/** Текст для модели по образцу Decart (20–30 слов): «Substitute the current top with …» / «Add a …» */
export function livePrompt(product, color) {
  const grp = GROUP[product.type] || 'top';
  const colorName = String((color && color.name && (color.name.en || color.name.ru)) || '').toLowerCase();
  const desc = `${colorName} ${(product.brand && product.brand.name) || ''} ${TYPE_EN[product.type] || 'garment'}`.replace(/\s+/g, ' ').trim();
  if (grp === 'cap') return `Add a ${desc} from the reference image on the person's head, ${KEEP}`;
  if (grp === 'bag') return `Add a ${desc} from the reference image on the person's shoulder, ${KEEP}`;
  const slot = { top: 'top', dress: 'outfit', pants: 'pants', shorts: 'shorts', skirt: 'skirt', shoes: 'shoes' }[grp] || 'top';
  return `Substitute the current ${slot} with the ${desc} from the reference image, ${KEEP}`;
}
const CUSTOM_PROMPT = `Substitute the current top with the garment from the reference image, ${KEEP}`;

/** Подключение: своя камера с параметрами модели → Decart → видео с надетой вещью */
export async function startLive({ meta, facing = 'user', onStream, onState, onTick, onError }) {
  const { createDecartClient, models } = await sdk();
  let model;
  try { model = models.realtime('lucy-vton-latest'); } catch { try { model = models.realtime('lucy-vton-3.6'); } catch (e) { throw mapErr(e); } }
  // ключ: короткий токен ek_… с нашего сервера (сам ключ Decart лежит в .env) или ключ, введённый в этом браузере
  const server = !!(meta && meta.features && meta.features.live);
  const fetchToken = async () => (await post('/api/tryon/live-token', {})).apiKey;
  const apiKey = server ? await fetchToken() : liveKey.get(); // первый токен — до включения камеры
  if (!apiKey) throw Object.assign(new Error('LIVE_NOT_CONFIGURED'), { code: 'LIVE_NOT_CONFIGURED' });
  let fresh = apiKey;
  // apiKeyProvider вызывается перед каждым подключением и переподключением — так токен никогда не устаревает
  const keyOpts = server ? { apiKeyProvider: async () => { if (fresh) { const k = fresh; fresh = null; return k; } return fetchToken(); } } : { apiKey };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: model.width || 1280 }, height: { ideal: model.height || 720 },
        ...(model.fps ? { frameRate: { ideal: model.fps } } : {}),
      },
    });
  } catch (e) { throw mapErr(e); }
  let client, rt;
  try {
    try { client = createDecartClient({ ...keyOpts, telemetry: false }); } catch { client = createDecartClient({ apiKey }); }
    rt = await client.realtime.connect(stream, { model, onRemoteStream: onStream });
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw mapErr(e);
  }
  try {
    rt.on('connectionChange', (s) => onState && onState(s));
    rt.on('generationTick', (x) => onTick && onTick((x && x.seconds) || 0));
    rt.on('error', (e) => onError && onError(mapErr(e)));
  } catch { /* старые версии SDK без событий */ }
  return { rt, stream };
}

/**
 * Надеть вещь: картинка вещи (на белом фоне, ≥512 px) + описание.
 * Вещь берётся с официального фото или вырезается с фото на витрине (vton.js → garmentInput); рисунок — запасной вариант.
 * Можно вызывать сколько угодно раз за сессию — переподключаться не нужно.
 */
export async function dressLive(rt, { product, color, custom }) {
  const image = custom ? custom.blob : await garmentBlob(product, color);
  const prompt = custom ? CUSTOM_PROMPT : livePrompt(product, color);
  let last;
  for (const send of [
    () => rt.set({ prompt, image, enhance: false }), // по документации Decart: картинка вещи + подробное описание
    () => rt.setImage(image, { prompt, enhance: false }), // старые версии SDK
  ]) {
    try { await send(); return; } catch (e) { last = e; }
  }
  throw mapErr(last);
}
