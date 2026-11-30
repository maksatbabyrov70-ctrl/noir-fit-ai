#!/usr/bin/env node
/**
 * Проверка нейросетей AI-примерки на Hugging Face с вашего компьютера:  npm run check:ai
 *  • работает ли каждый Space сейчас (RUNNING / SLEEPING / RUNTIME_ERROR …) и на каком GPU;
 *  • отвечает ли его API и совпадает ли вызов с тем, что отправляет сайт (имя метода и число параметров);
 *  • (если задан HF_TOKEN) — действителен ли токен Hugging Face.
 * GPU при этом не тратится: настоящую генерацию проверяйте на сайте кнопкой «Сгенерировать примерку».
 */
const HF = (process.env.HF_ENDPOINT || 'https://huggingface.co').replace(/\/+$/, '');
const MODELS = [
  { name: 'IDM-VTON', for: 'верх', spaces: ['yisol/IDM-VTON'], api: '/tryon', args: 7, gpu: 60 },
  { name: 'Leffa', for: 'верх, низ, платья', spaces: ['franciszzj/Leffa'], api: '/leffa_predict_vt', args: 9, gpu: 120 },
  { name: 'CatVTON', for: 'верх, низ, платья', spaces: ['zhengchong/CatVTON', 'multimodalart/CatVTON-zerogpu'], api: '/submit_function', args: 7, gpu: 120 },
];
const OK = new Set(['RUNNING', 'RUNNING_BUILDING', 'SLEEPING', 'APP_STARTING', 'BUILDING', 'RUNNING_APP_STARTING']);
const color = (c, s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
const green = (s) => color(32, s), red = (s) => color(31, s), yellow = (s) => color(33, s), dim = (s) => color(2, s);

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const subdomain = (space) => space.toLowerCase().replace(/[^a-z0-9]+/g, '-');

async function checkSpace(space, m) {
  const out = { space, stage: 'UNKNOWN', hardware: null, api: null, note: '' };
  try {
    const rt = await getJson(`${HF}/api/spaces/${space}/runtime`);
    out.stage = String(rt.stage || 'UNKNOWN').toUpperCase();
    out.hardware = rt.hardware && (rt.hardware.current || rt.hardware.requested);
    if (rt.errorMessage) out.note = String(rt.errorMessage).split('\n').filter(Boolean).slice(-1)[0].slice(0, 140);
  } catch (e) { out.note = `статус не получен: ${e.message}`; }
  if (out.stage !== 'RUNNING') return out;
  let host = `https://${subdomain(space)}.hf.space`;
  try { const h = await getJson(`${HF}/api/spaces/${space}/host`); if (h.host) host = h.host; } catch { /* имя по правилу Hugging Face */ }
  for (const path of ['/gradio_api/info', '/info']) {
    try {
      const info = await getJson(host + path);
      const ep = info.named_endpoints && info.named_endpoints[m.api];
      if (!ep) { out.api = { ok: false, text: `метода ${m.api} нет (есть: ${Object.keys(info.named_endpoints || {}).join(', ')})` }; break; }
      const n = (ep.parameters || []).length;
      out.api = { ok: n === m.args, text: n === m.args ? `${m.api}: ${n} параметров — совпадает с сайтом` : `${m.api}: ${n} параметров, сайт отправляет ${m.args} — нужно обновить vton.js` };
      break;
    } catch { /* пробуем другой путь (Gradio 4 / Gradio 5) */ }
  }
  if (!out.api) out.api = { ok: false, text: 'API не ответил' };
  return out;
}

console.log('\nNOIR FIT AI — проверка нейросетей примерки на Hugging Face\n');
const summary = [];
for (const m of MODELS) {
  console.log(`${m.name} ${dim(`(${m.for}, списывает ${m.gpu} с GPU за запуск)`)}`);
  let usable = null;
  for (const space of m.spaces) {
    const r = await checkSpace(space, m);
    const good = r.stage === 'RUNNING' && r.api && r.api.ok;
    const mark = good ? green('✓') : OK.has(r.stage) ? yellow('~') : red('✗');
    console.log(`  ${mark} ${space}: ${r.stage}${r.hardware ? `, ${r.hardware}` : ''}${r.api ? ` · ${r.api.text}` : ''}${r.note ? dim(` · ${r.note}`) : ''}`);
    if (good && !usable) usable = space;
  }
  summary.push({ name: m.name, usable });
}
if (process.env.HF_TOKEN) {
  try {
    const me = await getJson(`${HF}/api/whoami-v2`, { Authorization: `Bearer ${process.env.HF_TOKEN}` });
    console.log(`\nТокен HF_TOKEN: ${green('действителен')} (аккаунт ${me.name})`);
  } catch (e) { console.log(`\nТокен HF_TOKEN: ${red('не подошёл')} (${e.message})`); }
}
console.log('\nИтог:');
for (const s of summary) console.log(`  ${s.usable ? green('работает') : red('недоступна')} — ${s.name}${s.usable ? dim(` (${s.usable})`) : ''}`);
const any = summary.some((s) => s.usable);
console.log(any
  ? '\nСайт пробует модели по очереди и сам пропускает сломанные. Лимит GPU без входа — около 2 минут в день на устройство.'
  : '\nСейчас ни одна модель не доступна — сайт честно покажет ошибку, AI Live (камера) работает без них.');
process.exit(any ? 0 : 1);
