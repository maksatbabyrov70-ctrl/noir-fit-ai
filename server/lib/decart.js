'use strict';
/**
 * Живая AI-примерка в видео (как Anywear): модель Decart Lucy V-TON (https://docs.platform.decart.ai).
 * Постоянный ключ DECART_API_KEY хранится ТОЛЬКО на сервере. Браузер получает
 * короткоживущий клиентский токен и сам подключается к Decart по WebRTC.
 * Цена у Decart: примерно 2 кредита ($0.02) за секунду генерации; новым аккаунтам дают бесплатные кредиты.
 */
const API = process.env.DECART_API_URL || 'https://api.decart.ai';

const isConfigured = () => !!process.env.DECART_API_KEY;

async function clientToken() {
  const key = process.env.DECART_API_KEY;
  // POST /v1/client/tokens с заголовком x-api-key → { apiKey: "ek_…", expiresAt } (документация Decart: Create Client Token)
  const res = await fetch(`${API}/v1/client/tokens`, {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 600 }), // токен живёт 10 минут — его хватает, чтобы подключиться
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.apiKey) {
    const e = new Error(data?.message || data?.error || `Decart HTTP ${res.status}`);
    e.status = 502; e.code = 'LIVE_PROVIDER_ERROR'; e.details = { http: res.status };
    throw e;
  }
  return { apiKey: data.apiKey, expiresAt: data.expiresAt || null };
}

module.exports = { isConfigured, clientToken };
