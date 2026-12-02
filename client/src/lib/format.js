export const LANGS = ['ru', 'ky', 'en'];
export const pick = (obj, lang) => (obj ? obj[lang] || obj.ru || obj.en || '' : '');
export const money = (n, lang) => {
  const s = Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return lang === 'en' ? `${s} KGS` : `${s} сом`;
};
export const date = (s, lang) => {
  const d = new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z');
  const loc = { ru: 'ru-RU', ky: 'ky-KG', en: 'en-GB' }[lang] || 'ru-RU';
  try { return d.toLocaleString(loc, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return d.toISOString(); }
};
export const parseJson = (s) => { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch { return { ru: s, ky: s, en: s }; } };

/** В демо-версии (без сервера) медиа-адреса превращаются в data:-URI */
export const media = (u) => (typeof window !== 'undefined' && window.__NOIR_MEDIA ? window.__NOIR_MEDIA(u) : u);
const PHOTO_WIDTHS = [120, 160, 240, 320, 480, 640];
/**
 * Фото под размер места на экране. Витринные фото лежат у Pexels шириной 900 px; для карточки или миниатюры
 * просим у того же сервера уменьшенную копию — телефону не приходится качать и разворачивать в памяти лишнее
 * (миниатюра 112 px раньше грузилась как фото 900 px). css — ширина места в CSS-пикселях, плотность экрана
 * учитывается (не больше ×2). Свои, загруженные и нарисованные изображения не меняются, запасное (#fb=) сохраняется.
 */
export const sized = (u, css) => {
  if (typeof u !== 'string' || !u.startsWith('https://images.pexels.com/')) return u;
  const dpr = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
  const w = PHOTO_WIDTHS.find((x) => x >= css * dpr);
  return w ? u.replace(/([?&])w=\d+/, `$1w=${w}`) : u;
};
/** Ширина карточки товара в сетке: телефон — две в ряд, планшет — три, компьютер — четыре */
export const cardCss = () => { const vw = (typeof window !== 'undefined' && window.innerWidth) || 390; return vw <= 640 ? vw / 2 : vw <= 1100 ? vw / 3 : 330; };
/** Есть ли у устройства наведение мышью (на телефоне второе фото карточки «при наведении» не нужно и не грузится) */
export const canHover = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(hover: hover)').matches;
export const isDemo = () => typeof window !== 'undefined' && !!window.__NOIR_DEMO;
export const confirmAction = (text) => (isDemo() ? true : window.confirm(text));

/**
 * Запасные варианты для фото с Pexels. Уменьшенная копия не пришла — один раз просим исходное фото (как было раньше);
 * не пришло и оно — показываем демо-изображение, адрес которого записан после #fb=.
 */
export function installImageFallback() {
  document.addEventListener('error', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'IMG') return;
    const src = el.getAttribute('src') || '';
    // на каждом шаге адрес меняется (ширина → 900 → запасной без #fb=), поэтому по кругу не пойдёт,
    // а если в этой же картинке потом покажут другую вещь — запасные варианты сработают заново
    const w = /^https:\/\/images\.pexels\.com\/[^#]*[?&]w=(\d+)/.exec(src);
    if (w && w[1] !== '900') { el.src = src.replace(/([?&])w=\d+/, '$1w=900'); return; }
    const m = /#fb=([^#]+)$/.exec(src);
    if (m) el.src = media(decodeURIComponent(m[1]));
  }, true);
}
