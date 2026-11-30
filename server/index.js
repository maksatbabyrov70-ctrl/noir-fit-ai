'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

// --- .env (без зависимостей) ---
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
}

const { db, DB_PATH } = require('./db');
const { HttpError, parseCookies, setCookie, readBody, send, createRouter, sha256 } = require('./http');
const net = require('./lib/net');
require('./photos').importPhotos();

const router = createRouter();
require('./routes/public')(router);
require('./routes/account')(router);
require('./routes/shop')(router);
require('./routes/tryon')(router);
require('./routes/admin')(router);

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' https://cdn.jsdelivr.net https://esm.sh 'wasm-unsafe-eval'",
    // бесплатная AI-примерка: нейросети на Hugging Face Spaces (ZeroGPU)
    "connect-src 'self' https://cdn.jsdelivr.net https://esm.sh https://storage.googleapis.com https://huggingface.co https://*.hf.space wss://*.hf.space https://*.decart.ai wss://*.decart.ai https://*.livekit.cloud wss:",
    "img-src 'self' data: blob: https://images.pexels.com https://*.hf.space",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "frame-ancestors 'self'",
  ].join('; '),
};

function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC_DIR)) return false;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) return false;
  if (!fs.existsSync(file)) return false;
  const ext = path.extname(file).toLowerCase();
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', ...SECURITY_HEADERS };
  headers['Cache-Control'] = pathname.startsWith('/uploads/') ? 'public, max-age=604800' : pathname.startsWith('/assets/') ? 'public, max-age=300' : 'no-cache';
  if (pathname.startsWith('/uploads/') && ext === '.svg') headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
  return true;
}

function sendIndex(res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
  fs.createReadStream(path.join(PUBLIC_DIR, 'index.html')).pipe(res);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const pathname = url.pathname;
  const isApi = pathname.startsWith('/api/') || pathname.startsWith('/media/');
  try {
    if (!isApi) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
      if (serveStatic(req, res, pathname)) return;
      if (pathname.startsWith('/uploads/') || pathname.startsWith('/assets/')) return send(res, 404, 'Not found');
      return sendIndex(res);
    }
    const match = router.match(req.method, pathname);
    if (!match) return send(res, 404, { error: 'NOT_FOUND' }, SECURITY_HEADERS);

    // Защита от CSRF: изменяющие запросы принимаются только от нашего фронтенда
    if (req.method !== 'GET' && req.headers['x-noir-client'] !== '1') return send(res, 403, { error: 'CSRF_CHECK_FAILED' });

    const cookies = parseCookies(req);
    let user = null;
    if (cookies.nsid) {
      user = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').get(sha256(cookies.nsid), Date.now()) || null;
    }
    const ctx = {
      req, res, cookies, user, params: match.params,
      query: Object.fromEntries(url.searchParams),
      ip: (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress,
      body: req.method === 'GET' ? {} : await readBody(req),
      setCartCookie: (id) => { cookies.ncart = id; setCookie(res, 'ncart', id, { maxAge: 60 * 86400 }); },
    };
    let out;
    for (const h of match.handlers) out = await h(ctx);
    if (!res.headersSent) send(res, 200, out === undefined ? { ok: true } : out, { 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e.status || 500;
    if (status >= 500) console.error('[error]', req.method, pathname, e);
    send(res, status, { error: e.code || (status >= 500 ? 'SERVER_ERROR' : 'ERROR'), details: e.details || null }, { 'Cache-Control': 'no-store' });
  }
}

const PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
net.state.httpPort = PORT;

http.createServer(handle).listen(PORT, '0.0.0.0', () => {
  console.log(`\n  NOIR FIT AI запущен`);
  console.log(`  ▸ Компьютер:   http://localhost:${PORT}`);
  net.lanIPs().forEach((ip) => console.log(`  ▸ Локальная сеть: http://${ip}:${PORT}`));
  console.log(`  ▸ База данных: ${DB_PATH}`);
  console.log(`  ▸ FASHN AI:    ${process.env.FASHN_API_KEY ? 'ключ подключён' : 'не подключён'}`);
  console.log(`  ▸ Gemini:      ${process.env.GEMINI_API_KEY ? `ключ подключён (${require('./lib/gemini').label()})` : 'не подключён'}${process.env.FASHN_API_KEY || process.env.GEMINI_API_KEY ? '' : ' — AI-генерация идёт через бесплатные нейросети Hugging Face в браузере'}`);
});

const certDir = path.join(__dirname, '..', 'certs');
const keyFile = process.env.SSL_KEY || path.join(certDir, 'key.pem');
const certFile = process.env.SSL_CERT || path.join(certDir, 'cert.pem');
if (fs.existsSync(keyFile) && fs.existsSync(certFile)) {
  https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, handle).listen(HTTPS_PORT, '0.0.0.0', () => {
    net.state.httpsPort = HTTPS_PORT;
    console.log(`  ▸ HTTPS (камера на телефоне): https://localhost:${HTTPS_PORT}`);
    net.lanIPs().forEach((ip) => console.log(`  ▸ HTTPS в сети: https://${ip}:${HTTPS_PORT}`));
  });
} else {
  console.log('  ▸ HTTPS не настроен: камера на телефоне требует HTTPS — выполните `npm run cert` или задайте PUBLIC_URL туннеля (см. README).');
}

// Очистка просроченных сессий
setInterval(() => {
  db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());
  db.prepare('DELETE FROM tryon_sessions WHERE expires_at<? AND id NOT IN (SELECT DISTINCT session_id FROM tryon_results WHERE session_id IS NOT NULL)').run(Date.now() - 864e5);
}, 3600000).unref();
