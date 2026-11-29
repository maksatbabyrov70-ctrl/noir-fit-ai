'use strict';
/**
 * Поиск и фильтры каталога — общий код для сервера (server/services.js) и демо-версии (client/src/demo/backend.js).
 * Без зависимостей от Node: модуль собирается и в браузер.
 *
 * Параметры запроса: q, brand, category, color, size (через запятую), gender, min, max,
 * new=1, sale=1, pop=hits (хиты продаж), sort=popular|new|price_asc|price_desc|rating, page, limit.
 * Ответ содержит facets — количество товаров по каждому значению фильтра с учётом остальных выбранных фильтров.
 */

const HITS_FROM = 85; // «Хит продаж» — популярность от 85 из 100

const csv = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);
const num = (v) => (v === undefined || v === '' || v === null || isNaN(Number(v)) ? null : Number(v));
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');

const GENDER_WORDS = {
  women: 'женщин женск аял аялдар women womens woman',
  men: 'мужчин мужск эркек эркектер men mens man',
  unisex: 'унисекс unisex',
};

function haystack(p) {
  const colorNames = p.colors.flatMap((c) => [c.name && c.name.ru, c.name && c.name.ky, c.name && c.name.en]);
  return norm([p.name.ru, p.name.ky, p.name.en, p.brand.name, p.brand.slug, p.category.slug,
    p.category.name.ru, p.category.name.ky, p.category.name.en, ...colorNames, GENDER_WORDS[p.gender] || ''].join(' '));
}

/** Слово запроса подходит, если оно есть в тексте целиком или по основе (без окончания): «чёрная» → «черн», «рубашку» → «рубаш» */
function wordMatches(hay, w) {
  if (hay.includes(w)) return true;
  if (w.length >= 5) return hay.includes(w.slice(0, Math.max(4, w.length - 2)));
  return false;
}

function parse(q) {
  return {
    q: norm(q.q).trim(),
    brands: csv(q.brand), cats: csv(q.category), colors: csv(q.color), sizes: csv(q.size),
    gender: q.gender, min: num(q.min), max: num(q.max), isNew: q.new === '1', sale: q.sale === '1', hits: q.pop === 'hits',
  };
}

/** Проверка товара по всем фильтрам, кроме skip (для подсчёта фасетов) */
function matches(p, f, skip) {
  if (f.q) {
    const hay = p._hay || (p._hay = haystack(p));
    if (!f.q.split(/\s+/).every((w) => wordMatches(hay, w))) return false;
  }
  if (skip !== 'brand' && f.brands.length && !f.brands.includes(p.brand.slug)) return false;
  if (skip !== 'category' && f.cats.length && !f.cats.includes(p.category.slug)) return false;
  if (skip !== 'gender' && f.gender && f.gender !== 'all') {
    if (f.gender === 'men' && !['men', 'unisex'].includes(p.gender)) return false;
    if (f.gender === 'women' && !['women', 'unisex'].includes(p.gender)) return false;
  }
  if (skip !== 'color' && f.colors.length && !p.colors.some((c) => f.colors.includes(c.code))) return false;
  if (skip !== 'size' && f.sizes.length && !p.availableSizes.some((s) => f.sizes.includes(s))) return false;
  if (skip !== 'price' && f.min != null && p.price < f.min) return false;
  if (skip !== 'price' && f.max != null && p.price > f.max) return false;
  if (skip !== 'flags' && f.isNew && !p.isNew) return false;
  if (skip !== 'flags' && f.sale && !p.oldPrice) return false;
  if (skip !== 'flags' && f.hits && p.popularity < HITS_FROM) return false;
  return true;
}

function count(list, keyFn) {
  const out = {};
  list.forEach((p) => [...new Set(keyFn(p))].forEach((k) => { out[k] = (out[k] || 0) + 1; }));
  return out;
}

function facets(all, f) {
  const by = (skip) => all.filter((p) => matches(p, f, skip));
  const priced = by('price').map((p) => p.price);
  const flagsBase = by('flags');
  return {
    brand: count(by('brand'), (p) => [p.brand.slug]),
    category: count(by('category'), (p) => [p.category.slug]),
    color: count(by('color'), (p) => p.colors.map((c) => c.code)),
    size: count(by('size'), (p) => p.availableSizes),
    gender: count(by('gender'), (p) => (p.gender === 'unisex' ? ['men', 'women'] : [p.gender])),
    flags: { new: flagsBase.filter((p) => p.isNew).length, sale: flagsBase.filter((p) => p.oldPrice).length, hits: flagsBase.filter((p) => p.popularity >= HITS_FROM).length },
    price: { min: priced.length ? Math.min(...priced) : 0, max: priced.length ? Math.max(...priced) : 0 },
  };
}

const SORTERS = {
  popular: (a, b) => b.popularity - a.popularity,
  new: (a, b) => (b.isNew - a.isNew) || b.id - a.id,
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
};

/**
 * @param {Array} all   товары в форме shapeProduct (с colors, availableSizes, popularity…)
 * @param {Object} q    параметры запроса
 * @param {Function} toCard  функция, превращающая товар в карточку списка
 */
function searchProducts(all, q, toCard = (p) => p) {
  const f = parse(q);
  let items = all.filter((p) => matches(p, f));
  items.sort(SORTERS[q.sort] || SORTERS.popular);
  // «Женщинам»/«Мужчинам»: сначала вещи именно для них, унисекс (кеды и т. п.) — после
  if ((f.gender === 'men' || f.gender === 'women') && !String(q.sort || '').startsWith('price')) items.sort((a, b) => (b.gender === f.gender) - (a.gender === f.gender));
  const total = items.length;
  const limit = Math.min(60, Math.max(1, num(q.limit) || 24));
  const page = Math.max(1, num(q.page) || 1);
  const slice = items.slice((page - 1) * limit, page * limit);
  const out = { items: slice.map((p) => { const { _hay, ...rest } = p; void _hay; return toCard(rest); }), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
  if (q.facets !== '0') out.facets = facets(all, f);
  all.forEach((p) => { delete p._hay; });
  return out;
}

module.exports = { searchProducts, facets, HITS_FROM, csv, num };
