'use strict';
/**
 * Оплата переводом по QR (MBANK, ELQR и другие банки Кыргызстана).
 *
 * Это НЕ онлайн-оплата и не её имитация: сайт деньги не принимает и не списывает. Покупатель сам переводит
 * сумму в приложении своего банка — по QR-коду или номеру телефона продавца. Заказ ждёт со статусом
 * «ждёт перевода», пока администратор не увидит поступление в банке и не нажмёт «Подтвердить оплату».
 *
 * Реквизиты (банк, получатель, номер, ссылка из QR) задаёт администратор в разделе «Оплата».
 * Ссылка — то, что зашито в QR «Получить перевод» (у ELQR это https://pay.payqr.kg/qr/#…): сайт рисует из неё
 * свой QR и кнопку «Открыть в приложении банка». Сам QR не меняется: сумму покупатель вводит в банке.
 *
 * Файл общий для сервера и демо-версии в браузере (как qr.js).
 */
const qr = require('./qr');

const PHONE_RE = /^\+?[0-9\s()-]{9,20}$/;
// только https: ссылка попадает в href кнопки, поэтому никаких javascript: и data:
const LINK_RE = /^https:\/\/[a-z0-9.-]+(:\d+)?\/[^\s<>"'`\\]*$/i;
const KEY = 'pay_transfer';

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

/** Проверка того, что ввёл администратор: { value, errors } */
function clean(b) {
  const src = b || {};
  const value = { enabled: !!src.enabled, bank: str(src.bank, 40), name: str(src.name, 60), phone: str(src.phone, 25), link: str(src.link, 600) };
  const errors = {};
  if (value.enabled) {
    if (value.bank.length < 2) errors.bank = 'REQUIRED';
    if (value.name.length < 2) errors.name = 'REQUIRED';
    if (!value.phone) errors.phone = 'REQUIRED';
  }
  if (value.phone && !PHONE_RE.test(value.phone)) errors.phone = 'INVALID_PHONE';
  if (value.link && !LINK_RE.test(value.link)) errors.link = 'INVALID_LINK';
  return { value, errors };
}

/** Сохранённые настройки → объект настроек; испорченное значение считается выключенной оплатой */
function parse(raw, fallback = null) {
  if (raw == null) return fallback ? clean(fallback).value : clean({}).value;
  try {
    const { value, errors } = clean(typeof raw === 'string' ? JSON.parse(raw) : raw);
    return Object.keys(errors).length ? { ...value, enabled: false } : value;
  } catch { return clean({}).value; }
}

const qrSvg = (link) => { if (!link) return null; try { return qr.toSvg(link); } catch { return null; } };

/** То, что видит покупатель; null — оплата переводом выключена */
function publicView(v) {
  if (!v || !v.enabled) return null;
  return { bank: v.bank, name: v.name, phone: v.phone, link: v.link || null, qrSvg: qrSvg(v.link) };
}

/** То, что видит администратор: настройки и готовый QR для предпросмотра */
const adminView = (v) => ({ ...v, qrSvg: qrSvg(v.link) });

module.exports = { KEY, clean, parse, publicView, adminView };
