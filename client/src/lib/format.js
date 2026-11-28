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
export const isDemo = () => typeof window !== 'undefined' && !!window.__NOIR_DEMO;
export const confirmAction = (text) => (isDemo() ? true : window.confirm(text));
