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

const LI = { ru: 0, ky: 1, en: 2 };
/** Названия стран брендов на трёх языках (в базе хранятся по-английски, например «USA / Germany») */
const COUNTRIES = {
  USA: ['США', 'АКШ', 'USA'], Germany: ['Германия', 'Германия', 'Germany'], Japan: ['Япония', 'Япония', 'Japan'],
  Sweden: ['Швеция', 'Швеция', 'Sweden'], Spain: ['Испания', 'Испания', 'Spain'], Italy: ['Италия', 'Италия', 'Italy'],
  Canada: ['Канада', 'Канада', 'Canada'], France: ['Франция', 'Франция', 'France'], UK: ['Великобритания', 'Улуу Британия', 'UK'],
  'United Kingdom': ['Великобритания', 'Улуу Британия', 'United Kingdom'], Denmark: ['Дания', 'Дания', 'Denmark'],
  Netherlands: ['Нидерланды', 'Нидерланд', 'Netherlands'], China: ['Китай', 'Кытай', 'China'], Korea: ['Корея', 'Корея', 'Korea'],
  'South Korea': ['Южная Корея', 'Түштүк Корея', 'South Korea'], Turkey: ['Турция', 'Түркия', 'Türkiye'],
  Kyrgyzstan: ['Кыргызстан', 'Кыргызстан', 'Kyrgyzstan'], Kazakhstan: ['Казахстан', 'Казакстан', 'Kazakhstan'], Russia: ['Россия', 'Россия', 'Russia'],
};
export const country = (s, lang) => String(s || '').split('/').map((x) => { const k = x.trim(); const e = COUNTRIES[k]; return e ? e[LI[lang] ?? 0] : k; }).join(' / ');

/** Города Кыргызстана для доставки: подсказки в поле «Город» на языке интерфейса */
export const CITIES = [['Бишкек', 'Бишкек', 'Bishkek'], ['Ош', 'Ош', 'Osh'], ['Жалал-Абад', 'Жалал-Абад', 'Jalal-Abad'], ['Каракол', 'Каракол', 'Karakol'],
  ['Токмок', 'Токмок', 'Tokmok'], ['Нарын', 'Нарын', 'Naryn'], ['Талас', 'Талас', 'Talas'], ['Баткен', 'Баткен', 'Batken'],
  ['Кара-Балта', 'Кара-Балта', 'Kara-Balta'], ['Чолпон-Ата', 'Чолпон-Ата', 'Cholpon-Ata']];
export const cityList = (lang) => CITIES.map((c) => c[LI[lang] ?? 0]);
export const defaultCity = (lang) => CITIES[0][LI[lang] ?? 0];
