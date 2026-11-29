/**
 * Бесплатная генеративная примерка без своего сервера: нейросеть IDM-VTON
 * (открытая модель, Hugging Face Space yisol/IDM-VTON, бесплатные GPU ZeroGPU).
 * Нейросеть сама «переодевает» человека на фото: складки, свет, посадка по фигуре.
 * Ограничения: фото уходит на сервер Hugging Face, генерация 30–90 секунд,
 * у бесплатного режима небольшой дневной лимит, Space иногда бывает занят.
 */
import { GROUP, loadImage, prepareProductPhoto } from './tryon-engine.js';
import { media } from './format.js';

const SPACE = 'yisol/IDM-VTON';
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
async function garmentBlob(product, color) {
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

const TYPE_EN = { tshirt: 'T-shirt', longsleeve: 'long sleeve top', shirt: 'shirt', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer jacket', jeans: 'jeans', pants: 'trousers', shorts: 'shorts', dress: 'dress', skirt: 'skirt' };

/** Поддерживает ли бесплатная модель этот тип вещи (IDM-VTON переодевает верх) */
export const vtonSupports = (product) => ['top', 'dress'].includes(GROUP[product.type] || 'top');

/**
 * Запуск генерации. onStatus({ stage: 'connect'|'queue'|'generating', position, eta })
 * Возвращает { image, before } — image: data:URL (или ссылка на файл Space, если его нельзя скопировать).
 */
export async function freeTryOn({ personSrc, product, color, onStatus = () => {}, timeoutMs = 240000 }) {
  onStatus({ stage: 'connect' });
  const [{ Client, handle_file }, person, garment] = await Promise.all([gradio(), personBlob(personSrc), garmentBlob(product, color)]);
  let app;
  try { app = await Client.connect(SPACE); } catch (e) { throw Object.assign(new Error('VTON_DOWN'), { code: 'VTON_DOWN', detail: String(e && e.message || e) }); }
  const desc = `${(product.brand && product.brand.name) || ''} ${TYPE_EN[product.type] || 'garment'}`.trim();
  const job = app.submit('/tryon', {
    dict: { background: handle_file(person.blob), layers: [], composite: null },
    garm_img: handle_file(garment),
    garment_des: desc,
    is_checked: true,
    is_checked_crop: false,
    denoise_steps: 30,
    seed: 42,
  });
  const timer = setTimeout(() => { try { job.cancel(); } catch { /* */ } }, timeoutMs);
  let out = null, errMsg = '';
  try {
    for await (const msg of job) {
      if (msg.type === 'status') {
        if (msg.stage === 'error') { errMsg = msg.message || 'error'; break; }
        if (msg.stage === 'pending') onStatus({ stage: 'queue', position: msg.position, eta: msg.eta });
        else if (msg.stage === 'generating') onStatus({ stage: 'generating', eta: msg.eta });
      } else if (msg.type === 'data') { out = msg.data; break; }
    }
  } catch (e) { errMsg = String(e && e.message || e); } finally { clearTimeout(timer); }
  if (!out) {
    const code = /quota|GPU|exceeded/i.test(errMsg) ? 'VTON_QUOTA' : errMsg ? 'VTON_FAILED' : 'VTON_TIMEOUT';
    throw Object.assign(new Error(code), { code, detail: errMsg });
  }
  const file = out[0];
  const url = typeof file === 'string' ? file : file && (file.url || file.path);
  if (!url) throw Object.assign(new Error('VTON_FAILED'), { code: 'VTON_FAILED' });
  // копируем результат к себе (data:URL), чтобы его можно было сохранить в «Мои примерки»
  try {
    const b = await (await fetch(url)).blob();
    const image = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
    return { image, before: person.preview, remote: false };
  } catch {
    return { image: url, before: person.preview, remote: true };
  }
}
