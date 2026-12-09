// Полная версия: Gemini на сервере (GEMINI_API_KEY в .env, ключ в браузер не попадает).
// Вместо Google — локальная заглушка двух интерфейсов (Interactions API и generateContent); сервер магазина работает по-настоящему на временной БД.
// Запуск: node tests/gemini-server.mjs
import { spawn } from 'child_process';
import http from 'http';
import path from 'path';
import os from 'os';
import fs from 'fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const JPEG = fs.readFileSync(path.join(root, 'tests/fixtures/vton-result.jpg'));
const KEY = 'server-only-test-key-0123456789';
let fails = 0, passes = 0;
const t = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (c) passes++; else fails++; };

// «Google»: журнал запросов и режим ответа
const g = { mode: 'ok', log: [] };
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const entry = { url: req.url, key: req.headers['x-goog-api-key'], body: body ? JSON.parse(body) : null };
    g.log.push(entry);
    const send = (st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (entry.key !== KEY || g.mode === 'badkey') return send(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
    if (g.mode === 'billing') return send(402, { error: { code: 402, message: 'Payment required: no available credits.', status: 'FAILED_PRECONDITION' } });
    const inter = /\/interactions$/.test(req.url);
    entry.api = inter ? 'interactions' : 'generateContent';
    if (inter) {
      if (g.mode === 'inter404') return send(404, { error: { code: 404, message: 'Model not found.', status: 'NOT_FOUND' } });
      if (g.mode === 'noimage') return send(200, { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'no' }] }] });
      return send(200, { status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: 'ok' }, { type: 'image', mime_type: 'image/jpeg', data: JPEG.toString('base64') }] }] });
    }
    if (g.mode === 'noimage') return send(200, { candidates: [{ content: { parts: [{ text: 'no' }] }, finishReason: 'IMAGE_SAFETY' }] });
    return send(200, { candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { mimeType: 'image/jpeg', data: JPEG.toString('base64') } }] }, finishReason: 'STOP' }] });
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const mockUrl = `http://127.0.0.1:${mock.address().port}/v1beta/models/`;

const PORT = 3996;
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noir-gem-'));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root, stdio: 'ignore',
  env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '3995', DB_PATH: path.join(dbDir, 't.db'), FASHN_API_KEY: '', AI_DAILY_LIMIT: '5', GEMINI_API_KEY: KEY, GEMINI_API_URL: mockUrl, GEMINI_MODEL: 'gemini-nano-banana-2.1', PUBLIC_URL: 'https://shop.test' },
});
const B = `http://localhost:${PORT}`;
let cookie = '';
const req = async (p, method = 'GET', body) => {
  const r = await fetch(B + p, { method, headers: { 'x-noir-client': '1', 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  (r.headers.getSetCookie?.() || []).forEach((c) => { const [kv] = c.split(';'); const [k] = kv.split('='); cookie = cookie.split('; ').filter((x) => x && !x.startsWith(k + '=')).concat(kv).join('; '); });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* не JSON */ }
  return { status: r.status, body: json, text, type: r.headers.get('content-type') || '' };
};
for (let i = 0; i < 80; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

try {
  const meta = await req('/api/meta');
  t(meta.body.features.ai === true && meta.body.features.aiProvider === 'Google Gemini', 'сервер сообщает: AI-генерация через Google Gemini');
  t(!meta.text.includes(KEY), 'ключ Gemini не попадает в ответы сервера');
  const p = (await req('/api/products/champion-reverse-weave-hoodie')).body.product;
  const s = (await req('/api/tryon/sessions', 'POST', { productId: p.id })).body;
  cookie = '';
  const info = await req('/api/m/' + s.token);
  t(info.body.ai === true && !info.text.includes(KEY), 'страница телефона знает, что AI есть, но ключа не видит');
  const person = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  g.log = [];
  const r = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, colorId: p.colors[0].id, personImage: person, garmentImage: person });
  const call = g.log[0] || {};
  const input = (call.body && call.body.input) || [];
  t(r.status === 200 && r.body.kind === 'ai' && r.body.model === 'Gemini · Nano Banana 2.1' && /^\/uploads\//.test(r.body.image), `генерация: ${r.status} ${r.body && r.body.model} → ${r.body && r.body.image}`);
  t(g.log.length === 1 && /\/v1beta\/interactions$/.test(call.url || '') && call.body.model === 'gemini-nano-banana-2.1' && call.key === KEY && !/key=/.test(call.url || ''), 'запрос в Google: основной интерфейс Interactions API, модель из .env, ключ в заголовке');
  t(input.filter((x) => x.type === 'image' && x.data.length > 1000).length === 2 && call.body.response_format.aspect_ratio === '3:4' && call.body.response_format.image_size === '2K', 'фото человека и вещь ушли в Google, пропорции результата 3:4 (по фото человека), чёткость 2K');
  const prompt = input.map((x) => x.text || '').join(' ');
  t(/Champion Reverse Weave Hoodie/.test(prompt) && /hoodie/.test(prompt) && /Replace only the upper-body garment/.test(prompt), 'задание: заменить только верх, название товара из каталога');
  const img = await fetch(B + r.body.image);
  t(img.ok && /image\/jpeg/.test(img.headers.get('content-type') || ''), 'результат сохранён на сервере и открывается');
  // основной интерфейс не знает модель → тот же запрос уходит в generateContent
  g.mode = 'inter404'; g.log = [];
  const f = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, colorId: p.colors[0].id, personImage: person, garmentImage: person });
  const g2 = g.log[1] || {};
  t(f.status === 200 && g.log.length === 2 && g.log[0].api === 'interactions' && /gemini-nano-banana-2\.1:generateContent$/.test(g2.url || '') && g2.body.contents[0].parts.filter((x) => x.inline_data).length === 2 && g2.body.generationConfig.responseFormat.image.imageSize === '2K',
    'Interactions API не знает модель → запасной generateContent, результат получен');
  g.mode = 'billing'; g.log = [];
  const b = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, personImage: person, garmentImage: person });
  t(b.status === 502 && b.body && (b.body.error === 'AI_BILLING' || b.body.code === 'AI_BILLING') && g.log.length === 1, `на счёте нет денег (402) → понятный код AI_BILLING, второй интерфейс не дёргается (${b.status} ${b.text.slice(0, 60)})`);
  // ключ в .env неверный (здесь — сервер запущен с другим ключом, чем ждёт «Google»): один запрос, второй интерфейс не дёргается
  g.mode = 'badkey'; g.log = [];
  const k = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, personImage: person, garmentImage: person });
  t(k.status === 502 && g.log.length === 1 && !k.text.includes(KEY), `Google отклонил ключ → ошибка без повторов и без ключа в ответе (${k.status})`);
  g.mode = 'noimage';
  const n = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, personImage: person, garmentImage: person });
  t(n.status === 502 && /AI_GENERATION_FAILED/.test(n.text), 'Google не вернул картинку → AI_GENERATION_FAILED');
  // ключ один на всех посетителей, платит владелец сайта: после дневного потолка (здесь 5) в Google больше ничего не уходит
  const before = g.log.length;
  const lim = await req('/api/m/' + s.token + '/ai', 'POST', { productId: p.id, personImage: person, garmentImage: person });
  t(lim.status === 429 && /AI_DAILY_LIMIT/.test(lim.text) && g.log.length === before, 'дневной потолок AI-примерок: шестой запрос за сутки отклонён, в Google он не ушёл');
} catch (e) {
  t(false, 'исключение: ' + e.message);
} finally {
  srv.kill();
  mock.close();
}
console.log(`\nИтог: ${passes} ✓, ${fails} ✗`);
process.exit(fails ? 1 : 0);
