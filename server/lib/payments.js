'use strict';
/**
 * Онлайн-оплата. Реальные платежи НЕ имитируются.
 * Чтобы включить онлайн-оплату, добавьте адаптер провайдера (например, Stripe, PayBox, Элсом, MBANK)
 * в объект PROVIDERS и укажите PAYMENT_PROVIDER=<имя> и ключи в .env (только на сервере).
 *
 * Адаптер обязан реализовать:
 *   async createPayment(order) -> { redirectUrl }   // ссылка на платёжную страницу провайдера
 *   async handleWebhook(req, body) -> { orderNumber, paid: boolean } // подтверждение от провайдера
 */
const PROVIDERS = {
  // пример: stripe: require('./payments-stripe'),
};

const providerName = () => (PROVIDERS[process.env.PAYMENT_PROVIDER] ? process.env.PAYMENT_PROVIDER : null);
const isOnlineAvailable = () => !!providerName();
function getProvider() {
  const p = PROVIDERS[process.env.PAYMENT_PROVIDER];
  if (!p) { const e = new Error('PAYMENT_NOT_CONFIGURED'); e.status = 400; e.code = 'PAYMENT_NOT_CONFIGURED'; throw e; }
  return p;
}
module.exports = { isOnlineAvailable, providerName, getProvider };
