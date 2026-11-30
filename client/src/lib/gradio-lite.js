/**
 * Маленький клиент Gradio для Spaces на Hugging Face — без внешних библиотек и без cookies.
 *
 * Зачем свой: официальный @gradio/client сначала спрашивает адрес Space у API huggingface.co
 * (у мобильных операторов один IP на тысячи людей — этот API часто отвечает «слишком много запросов»),
 * грузится с CDN и шлёт запросы с cookies (credentials: include). Здесь всё напрямую к *.hf.space:
 *   GET  /config                          — версия, префикс API, номер функции
 *   POST {prefix}/upload                  — фото человека и вещи
 *   POST {prefix}/queue/join              — постановка в очередь
 *   GET  {prefix}/queue/data?session_hash — поток событий: очередь, старт, шаги, результат
 * Протокол sse_v3 одинаков для Gradio 4.x (IDM-VTON) и 5.x (Leffa, CatVTON); у 5.x префикс /gradio_api.
 */

const e = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

/** Адрес Space по правилу Hugging Face: «yisol/IDM-VTON» → https://yisol-idm-vton.hf.space */
export const spaceHost = (space) => `https://${space.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}.hf.space`;

async function http(url, init, { timeout = 30000, signal } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  const onAbort = () => ac.abort();
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  try {
    return await fetch(url, { ...init, signal: ac.signal, credentials: 'omit', mode: 'cors', cache: 'no-store' });
  } catch (x) {
    if (signal && signal.aborted) throw e('CANCELLED');
    const host = (() => { try { return new URL(url).host; } catch { return url; } })();
    throw e(ac.signal.aborted ? 'TIMEOUT' : 'NET', { detail: `${host}: ${(x && x.message) || x}` });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** Ошибка по HTTP-статусу: 429 — лимит запросов, 5xx — Space недоступен, 404/422 — другой API */
async function httpFail(r, what) {
  let body = '';
  try { body = (await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); } catch { /* пусто */ }
  const code = r.status === 429 ? 'RATE' : r.status >= 500 ? 'DOWN' : r.status === 401 || r.status === 403 ? 'AUTH' : 'PROTOCOL';
  return e(code, { status: r.status, detail: `${what}: HTTP ${r.status}${body ? ` — ${body}` : ''}` });
}

/** Подключение: конфигурация приложения */
export async function connect(space, { token = '', signal = null } = {}) {
  const host = spaceHost(space);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const r = await http(`${host}/config`, { headers }, { timeout: 25000, signal });
  if (!r.ok) throw await httpFail(r, `${space} /config`);
  let cfg = null;
  try { cfg = await r.json(); } catch { /* Space спит и отдаёт страницу вместо JSON */ }
  if (!cfg || !Array.isArray(cfg.dependencies)) throw e('DOWN', { detail: `${space}: Space не отдал конфигурацию (спит или запускается)` });
  return { space, host, prefix: cfg.api_prefix || '', version: cfg.version || '', cfg, headers };
}

/** Номер функции и кнопки по имени API ('/tryon' → fn_index, trigger_id) */
function findFn(app, api) {
  const name = String(api).replace(/^\//, '');
  const deps = app.cfg.dependencies;
  const i = deps.findIndex((d) => d && d.api_name === name);
  if (i < 0) throw e('PROTOCOL', { detail: `${app.space}: нет метода ${api}` });
  const d = deps[i];
  const target = Array.isArray(d.targets) && d.targets[0];
  return { fn_index: typeof d.id === 'number' ? d.id : i, trigger_id: Array.isArray(target) ? target[0] : typeof target === 'number' ? target : null };
}

/** Загрузка файлов одной пачкой → FileData для каждого */
async function upload(app, blobs, signal) {
  if (!blobs.length) return [];
  const fd = new FormData();
  blobs.forEach((b, i) => fd.append('files', b, `${i === 0 ? 'person' : 'garment'}-${i}.${/png/.test(b.type) ? 'png' : 'jpg'}`));
  const r = await http(`${app.host}${app.prefix}/upload`, { method: 'POST', body: fd, headers: app.headers }, { timeout: 60000, signal });
  if (!r.ok) throw await httpFail(r, `${app.space} upload`);
  const paths = await r.json().catch(() => null);
  if (!Array.isArray(paths) || paths.length !== blobs.length) throw e('PROTOCOL', { detail: `${app.space}: неожиданный ответ upload` });
  return paths.map((p, i) => ({
    path: typeof p === 'string' ? p : p && p.path, url: null, size: blobs[i].size,
    orig_name: `${i === 0 ? 'person' : 'garment'}-${i}.${/png/.test(blobs[i].type) ? 'png' : 'jpg'}`,
    mime_type: blobs[i].type || 'image/jpeg', is_stream: false, meta: { _type: 'gradio.FileData' },
  }));
}

/** Поток событий SSE: возвращает сообщения по одному */
async function* events(res, signal) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      if (signal && signal.aborted) return;
      const { value, done } = await reader.read();
      if (done) return;
      buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
        if (!data) continue;
        try { yield JSON.parse(data); } catch { /* не JSON — пропускаем */ }
      }
    }
  } finally {
    try { reader.cancel(); } catch { /* уже закрыт */ }
  }
}

const progressOf = (pd) => {
  const arr = Array.isArray(pd) ? pd : [];
  const a = arr.find((x) => x && x.length), b = arr.find((x) => x && typeof x.progress === 'number');
  return a ? Math.min(1, ((a.index ?? 0) + 1) / a.length) : b ? Math.min(1, b.progress) : null;
};

/** Адрес файла результата: url (абсолютный или от корня) или путь на сервере */
export function fileUrl(app, f) {
  if (!f) return null;
  if (typeof f === 'string') return /^https?:/.test(f) ? f : `${app.host}${app.prefix}/file=${f}`;
  if (f.url) return /^https?:/.test(f.url) ? f.url : `${app.host}${f.url.startsWith('/') ? '' : '/'}${f.url}`;
  if (f.path) return `${app.host}${app.prefix}/file=${f.path}`;
  return null;
}

/**
 * Запуск функции Space. buildArgs(f) — f(blob) подставляет файл (он загрузится перед запуском).
 * onEvent({ stage: 'queue'|'generating', position, size, eta, progress }). Возвращает output.data.
 */
export async function predict(app, api, buildArgs, { onEvent = () => {}, signal = null, timeout = 240000 } = {}) {
  const { fn_index, trigger_id } = findFn(app, api);
  const blobs = [];
  const args = buildArgs((b) => { blobs.push(b); return { __file: blobs.length - 1 }; });
  const files = await upload(app, blobs, signal);
  const fill = (v) => (v && typeof v === 'object' && '__file' in v ? files[v.__file] : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
  const data = args.map(fill);
  const session_hash = Math.random().toString(36).slice(2, 13);
  const jr = await http(`${app.host}${app.prefix}/queue/join`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...app.headers },
    body: JSON.stringify({ data, event_data: null, fn_index, trigger_id, session_hash }),
  }, { timeout: 30000, signal });
  if (!jr.ok) throw await httpFail(jr, `${app.space} queue/join`);
  const { event_id } = await jr.json().catch(() => ({}));
  // поток событий (общий таймаут на всю генерацию)
  const ac = new AbortController();
  const stopAll = () => ac.abort();
  if (signal) signal.addEventListener('abort', stopAll, { once: true });
  const timer = setTimeout(stopAll, timeout);
  let lastLog = '';
  try {
    let res;
    try {
      res = await fetch(`${app.host}${app.prefix}/queue/data?session_hash=${encodeURIComponent(session_hash)}`, { headers: { Accept: 'text/event-stream', ...app.headers }, credentials: 'omit', cache: 'no-store', signal: ac.signal });
    } catch (x) {
      if (signal && signal.aborted) throw e('CANCELLED');
      throw e(ac.signal.aborted ? 'TIMEOUT' : 'NET', { detail: `${app.space} queue/data: ${(x && x.message) || x}` });
    }
    if (!res.ok) throw await httpFail(res, `${app.space} queue/data`);
    try {
      for await (const m of events(res, ac.signal)) {
        if (m.event_id && event_id && m.event_id !== event_id) continue;
        switch (m.msg) {
          case 'estimation': onEvent({ stage: 'queue', position: m.rank, size: m.queue_size, eta: m.rank_eta }); break;
          case 'process_starts': onEvent({ stage: 'generating', eta: m.eta, progress: progressOf(m.progress_data) }); break;
          case 'progress': onEvent({ stage: 'generating', progress: progressOf(m.progress_data) }); break;
          case 'log': if (m.level === 'warning' || m.level === 'error') lastLog = m.log || lastLog; break;
          case 'process_completed': {
            const out = m.output || {};
            if (m.success && Array.isArray(out.data)) return out.data;
            throw e('FAILED', { detail: String(out.error || out.title || m.title || lastLog || 'ошибка в Space') });
          }
          case 'unexpected_error': throw e('FAILED', { detail: String(m.message || 'unexpected error') });
          case 'close_stream': throw e('FAILED', { detail: lastLog || 'поток закрыт без результата' });
          default: break; // heartbeat, process_generating
        }
      }
    } catch (x) {
      if (x && x.code) throw x;
      if (signal && signal.aborted) throw e('CANCELLED');
      throw e(ac.signal.aborted ? 'TIMEOUT' : 'NET', { detail: `${app.space} queue/data: ${(x && x.message) || x}` });
    }
    if (signal && signal.aborted) throw e('CANCELLED');
    throw e(ac.signal.aborted ? 'TIMEOUT' : 'NET', { detail: lastLog || `${app.space}: связь прервалась до результата` });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', stopAll);
    if (signal && signal.aborted && event_id) {
      // отмена в самом Space (без ожидания ответа)
      fetch(`${app.host}${app.prefix}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...app.headers }, body: JSON.stringify({ session_hash, fn_index, event_id }), credentials: 'omit' }).catch(() => {});
    }
  }
}
