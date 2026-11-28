'use strict';
const os = require('os');

const state = { httpPort: 3000, httpsPort: null };

function lanIPs() {
  const out = [];
  Object.values(os.networkInterfaces()).forEach((list) => (list || []).forEach((n) => {
    if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  }));
  // Сначала типичные домашние сети
  return out.sort((a, b) => (/^192\.168\./.test(b) - /^192\.168\./.test(a)));
}

/**
 * Базовый адрес, который увидит телефон после сканирования QR.
 * 1) PUBLIC_URL из .env (например, адрес туннеля https://xxx.trycloudflare.com)
 * 2) иначе — адрес из запроса; localhost заменяется на IP компьютера в локальной сети,
 *    и при наличии HTTPS-сервера выбирается https (камера на телефоне работает только по HTTPS).
 */
function publicBaseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const fwdProto = req.headers['x-forwarded-proto'];
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${state.httpPort}`;
  const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (fwdProto) return `${fwdProto}://${host}`;
  if (!local) {
    if (!req.socket.encrypted && state.httpsPort) return `https://${hostname}:${state.httpsPort}`;
    return `${req.socket.encrypted ? 'https' : 'http'}://${host}`;
  }
  const ip = lanIPs()[0] || 'localhost';
  return state.httpsPort ? `https://${ip}:${state.httpsPort}` : `http://${ip}:${state.httpPort}`;
}

module.exports = { state, lanIPs, publicBaseUrl };
