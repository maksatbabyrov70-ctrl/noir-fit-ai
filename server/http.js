'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

class HttpError extends Error {
  constructor(status, code, details) { super(code); this.status = status; this.code = code; this.details = details; }
}
const fail = (status, code, details) => { throw new HttpError(status, code, details); };

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, name, value, { maxAge, httpOnly = true } = {}) {
  const secure = res.req && (res.req.socket.encrypted || res.req.headers['x-forwarded-proto'] === 'https');
  let c = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax`;
  if (httpOnly) c += '; HttpOnly';
  if (secure) c += '; Secure';
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
}

function readBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'PAYLOAD_TOO_LARGE')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new HttpError(400, 'BAD_JSON')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
  res.writeHead(status, { 'Content-Type': isBuf ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', ...headers });
  res.end(isBuf ? body : JSON.stringify(body));
}

/** Мини-роутер: router.get('/api/x/:id', handler) */
function createRouter() {
  const routes = [];
  const add = (method) => (pattern, ...handlers) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\/:([a-zA-Z_]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
    routes.push({ method, re, keys, handlers });
  };
  return {
    get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'),
    match(method, pathname) {
      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.re.exec(pathname);
        if (m) {
          const params = {};
          r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
          return { handlers: r.handlers, params };
        }
      }
      return null;
    },
  };
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

/** Простое ограничение частоты запросов в памяти */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, reset: now + windowMs };
  if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
  b.n++;
  buckets.set(key, b);
  if (b.n > max) fail(429, 'TOO_MANY_REQUESTS');
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); }, 60000).unref();

/** Сохранение изображения из data URL с проверкой сигнатуры файла */
const UPLOAD_ROOT = path.join(__dirname, '..', 'public', 'uploads');
function saveDataUrlImage(dataUrl, dir, maxBytes = 6 * 1024 * 1024) {
  const m = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  if (!m) fail(400, 'INVALID_IMAGE');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > maxBytes) fail(413, 'IMAGE_TOO_LARGE');
  let ext;
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') ext = 'png';
  else if (buf[0] === 0xff && buf[1] === 0xd8) ext = 'jpg';
  else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ext = 'webp';
  else if (m[1] === 'svg+xml') {
    const txt = buf.toString('utf8');
    if (!/<svg[\s>]/i.test(txt) || /<script|on\w+\s*=|javascript:|<foreignObject/i.test(txt)) fail(400, 'INVALID_IMAGE');
    ext = 'svg';
  } else fail(400, 'INVALID_IMAGE');
  const folder = path.join(UPLOAD_ROOT, dir);
  fs.mkdirSync(folder, { recursive: true });
  const name = `${Date.now().toString(36)}-${randomToken(6)}.${ext}`;
  fs.writeFileSync(path.join(folder, name), buf);
  return `/uploads/${dir}/${name}`;
}
function removeUpload(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const p = path.join(UPLOAD_ROOT, url.slice('/uploads/'.length));
  if (p.startsWith(UPLOAD_ROOT)) fs.rm(p, { force: true }, () => {});
}

module.exports = { HttpError, fail, parseCookies, setCookie, readBody, send, createRouter, sha256, randomToken, rateLimit, saveDataUrlImage, removeUpload };
