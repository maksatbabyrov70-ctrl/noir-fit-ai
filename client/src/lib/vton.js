/**
 * Бесплатная генеративная примерка без своего сервера: открытые нейросети на Hugging Face
 * (бесплатные GPU ZeroGPU). Нейросеть сама «переодевает» человека на фото: складки, свет, посадка.
 *   верх   → IDM-VTON, затем Leffa, затем CatVTON (если предыдущая недоступна)
 *   низ    → Leffa (DressCode), затем CatVTON
 *   платье → Leffa (DressCode), затем CatVTON
 * Ограничения: фото уходит на сервер Hugging Face, 30–90 секунд, небольшой дневной лимит
 * (он общий для всех бесплатных GPU, поэтому при исчерпании лимита другие модели не пробуем).
 */
import { GROUP, loadImage, prepareProductPhoto } from './tryon-engine.js';
import { media } from './format.js';

const CLIENT_URLS = ['https://cdn.jsdelivr.net/npm/@gradio/client@1/+esm', 'https://esm.sh/@gradio/client@1'];
let clientMod = null;

async function gradio() {
  if (clientMod) return clientMod;
  let last;
  for (const u of CLIENT_URLS) {
    try { clientMod = await import(/* webpackIgnore: true */ u); return clientMod; } catch (e) { last = e; }
  }
  throw Object.assign(new Error('VTON_NETWORK'), { code: 'VTON_NETWORK', cause: last });
}

const toBlob = (canvas, type = 'image/jpeg', q = 0.92) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('BLOB'))), type, q));
const withTimeout = (p, ms, code) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(code), { code })), ms))]);

/** Фото человека → 768×1024 (3:4), обрезка по центру без искажений */
async function personBlob(src) {
  const img = await loadImage(src);
  const W = img.naturalWidth, H = img.naturalHeight;
  let cw = W, ch = Math.round(W * 4 / 3);
  if (ch > H) { ch = H; cw = Math.round(H * 3 / 4); }
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  c.getContext('2d').drawImage(img, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, 768, 1024);
  return { blob: await toBlob(c), preview: c.toDataURL('image/jpeg', 0.9) };
}

/** Вещь на белом фоне 768×1024: официальное фото без фона или аккуратный рисунок изделия */
export async function garmentBlob(product, color) {
  const imgs = color.images || [];
  const real = imgs.find((i) => i.kind === 'cutout') || imgs.find((i) => i.kind === 'upload');
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 768, 1024);
  let src;
  if (real) src = prepareProductPhoto(await loadImage(real.url), GROUP[product.type] || 'top');
  else src = await loadImage(media(`/media/garment/${product.type}/${color.hex.slice(1)}.svg?view=flat`));
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const s = Math.min(700 / sw, 960 / sh);
  ctx.drawImage(src, (768 - sw * s) / 2, (1024 - sh * s) / 2, sw * s, sh * s);
  return toBlob(c);
}

/** Пустой прозрачный слой (CatVTON ждёт слой маски; пустой → маска строится автоматически) */
let blankLayer = null;
async function blank() {
  if (blankLayer) return blankLayer;
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  blankLayer = await toBlob(c, 'image/png');
  return blankLayer;
}

const TYPE_EN = { tshirt: 'T-shirt', longsleeve: 'long sleeve top', shirt: 'shirt', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer jacket', jeans: 'jeans', pants: 'trousers', shorts: 'shorts', dress: 'dress', skirt: 'skirt' };

const MODELS = {
  idm: {
    space: 'yisol/IDM-VTON', name: 'IDM-VTON', api: '/tryon',
    args: ({ f, person, garment, desc }) => [{ background: f(person), layers: [], composite: null }, f(garment), desc, true, false, 30, 42],
  },
  leffa: {
    space: 'franciszzj/Leffa', name: 'Leffa', api: '/leffa_predict_vt',
    args: ({ f, person, garment, grp }) => [f(person), f(garment), false, 30, 2.5, 42,
      grp === 'top' ? 'viton_hd' : 'dress_code',
      grp === 'top' ? 'upper_body' : grp === 'dress' ? 'dresses' : 'lower_body', false],
  },
  catvton: {
    space: 'zhengchong/CatVTON', name: 'CatVTON', api: '/submit_function',
    args: ({ f, person, garment, grp, layer }) => [{ background: f(person), layers: [f(layer)], composite: null }, f(garment),
      grp === 'top' ? 'upper' : grp === 'dress' ? 'overall' : 'lower', 30, 2.5, 42, 'result only'],
  },
};
const ORDER = { top: ['idm', 'leffa', 'catvton'], dress: ['leffa', 'catvton'], pants: ['leffa', 'catvton'], shorts: ['leffa', 'catvton'], skirt: ['leffa', 'catvton'] };

/** Умеют ли бесплатные нейросети эту вещь (обувь и аксессуары — нет) */
export const vtonSupports = (product) => !!ORDER[GROUP[product.type] || 'top'];

async function runModel(key, { Client, handle_file }, input, onStatus, timeoutMs) {
  const m = MODELS[key];
  onStatus({ stage: 'connect', model: m.name });
  const app = await withTimeout(Client.connect(m.space), 30000, 'VTON_DOWN');
  const job = app.submit(m.api, m.args({ ...input, f: handle_file }));
  const timer = setTimeout(() => { try { job.cancel(); } catch { /* */ } }, timeoutMs);
  let out = null, errMsg = '';
  try {
    for await (const msg of job) {
      if (msg.type === 'status') {
        if (msg.stage === 'error') { errMsg = msg.message || 'error'; break; }
        if (msg.stage === 'pending') onStatus({ stage: 'queue', model: m.name, position: msg.position, eta: msg.eta });
        else if (msg.stage === 'generating') onStatus({ stage: 'generating', model: m.name, eta: msg.eta });
      } else if (msg.type === 'data') { out = msg.data; break; }
    }
  } catch (e) { errMsg = String((e && e.message) || e); } finally { clearTimeout(timer); }
  if (!out) {
    const code = /quota|GPU|exceeded|login/i.test(errMsg) ? 'VTON_QUOTA' : errMsg ? 'VTON_FAILED' : 'VTON_TIMEOUT';
    throw Object.assign(new Error(code), { code, detail: errMsg });
  }
  const file = out[0];
  const url = typeof file === 'string' ? file : file && (file.url || file.path);
  if (!url) throw Object.assign(new Error('VTON_FAILED'), { code: 'VTON_FAILED' });
  return { url, model: m.name };
}

/**
 * Запуск генерации. onStatus({ stage: 'connect'|'queue'|'generating', model, position, eta })
 * Возвращает { image, before, model } — image: data:URL (или ссылка на файл Space, если его нельзя скопировать).
 */
export async function freeTryOn({ personSrc, product, color, custom = null, onStatus = () => {}, timeoutMs = 180000 }) {
  if (typeof window !== 'undefined' && window.__NOIR_TEST_VTON) return window.__NOIR_TEST_VTON({ personSrc, product, custom, onStatus }); // для тестов без сети
  const grp = GROUP[custom ? custom.type : product.type] || 'top';
  const order = ORDER[grp];
  if (!order) throw Object.assign(new Error('VTON_UNSUPPORTED'), { code: 'VTON_UNSUPPORTED' });
  onStatus({ stage: 'connect' });
  const [lib, person, garment, layer] = await Promise.all([gradio(), personBlob(personSrc), custom ? custom.blob : garmentBlob(product, color), blank()]);
  const desc = custom ? 'garment' : `${(product.brand && product.brand.name) || ''} ${TYPE_EN[product.type] || 'garment'}`.trim();
  const input = { person: person.blob, garment, layer, desc, grp };
  let lastErr = null, res = null;
  for (const key of order) {
    try { res = await runModel(key, lib, input, onStatus, timeoutMs); break; } catch (e) {
      lastErr = e;
      if (e.code === 'VTON_QUOTA') break; // лимит бесплатных GPU общий — другие модели тоже откажут
    }
  }
  if (!res) throw lastErr || Object.assign(new Error('VTON_DOWN'), { code: 'VTON_DOWN' });
  // копируем результат к себе (data:URL), чтобы его можно было сохранить в «Мои примерки»
  try {
    const b = await (await fetch(res.url)).blob();
    const image = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
    return { image, before: person.preview, model: res.model, remote: false };
  } catch {
    return { image: res.url, before: person.preview, model: res.model, remote: true };
  }
}
