// Проверка полноты переводов: одинаковые ключи во всех языках + все ключи из кода существуют
import fs from 'fs';
import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const load = async (l) => (await import(path.join(root, 'client/src/i18n', `${l}.js`))).default;
const [ru, ky, en] = await Promise.all(['ru', 'ky', 'en'].map(load));
let errors = 0;
const all = new Set([...Object.keys(ru), ...Object.keys(ky), ...Object.keys(en)]);
for (const k of all) for (const [n, d] of Object.entries({ ru, ky, en })) if (!(k in d)) { console.log(`missing ${n}: ${k}`); errors++; }
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const used = new Set();
for (const f of walk(path.join(root, 'client/src')).filter((f) => f.endsWith('.jsx') || f.endsWith('.js'))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
}
const dyn = {
  'account.': ['profile', 'orders', 'favorites', 'addresses', 'tryons'],
  'admin.': ['dashboard', 'products', 'inventory', 'brands', 'categories', 'orders', 'promos', 'photos'],
  'match.': ['exact', 'brand', 'similar', 'rejected', 'generated', 'none', 'exact.text', 'brand.text', 'similar.text', 'rejected.text', 'generated.text', 'none.text'],
  'photo.check.': ['brand', 'model', 'color', 'type', 'noForeignLogo'], 'photo.short.': ['brand', 'model', 'color', 'type', 'noForeignLogo'],
  'admin.stat.': ['revenue', 'orders', 'newOrders', 'products', 'brands', 'users', 'qrSessions', 'tryons'],
  'cam.': ['INSECURE', 'NO_CAMERA_API', 'DENIED', 'NOT_FOUND', 'BUSY', 'CAMERA_FAILED', 'MODEL_NETWORK', 'MODEL_FAILED', 'INSECURE.help', 'NO_CAMERA_API.help', 'DENIED.help', 'NOT_FOUND.help', 'BUSY.help', 'CAMERA_FAILED.help'],
  'hint.': ['NO_BODY', 'SHOULDERS', 'STEP_BACK', 'FULL_BODY', 'FEET', 'FACE'],
  'gender.': ['men', 'women', 'unisex'], 'lang.': ['ru', 'ky', 'en'], 'photo.match.': ['exact', 'brand', 'similar'],
  'pay.': ['cash', 'card_courier', 'online'], 'paystatus.': ['pay_on_delivery', 'paid', 'awaiting_payment'],
  'promo.': ['percent', 'fixed', 'shipping'], 'status.': ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'],
  'qr.ev.': ['connected', 'camera_on', 'camera_error', 'tracking', 'product', 'color', 'size', 'added_to_cart', 'ai_started', 'ai_done', 'checkout'],
  'tryon.s': ['1', '2', '3', '4'],
  'type.': ['tshirt', 'longsleeve', 'shirt', 'hoodie', 'jacket', 'puffer', 'pants', 'jeans', 'shorts', 'dress', 'skirt', 'sneakers', 'boots', 'cap', 'bag', 'backpack'],
};
Object.entries(dyn).forEach(([p, ks]) => ks.forEach((k) => used.add(p + k)));
// серверные коды ошибок
const serverCodes = new Set();
for (const f of walk(path.join(root, 'server'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/fail\(\d+, '([A-Z_]+)'|\b([A-Z_]{4,})'(?=[,}])/g)) if (m[1]) serverCodes.add(m[1]);
for (const f of walk(path.join(root, 'server'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/:\s*'([A-Z][A-Z_]{3,})'/g)) serverCodes.add(m[1]);
['AI_NOT_CONFIGURED', 'AI_PROVIDER_ERROR', 'AI_GENERATION_FAILED', 'AI_TIMEOUT', 'NETWORK_ERROR', 'CSRF_CHECK_FAILED', 'PAYLOAD_TOO_LARGE', 'BAD_JSON'].forEach((c) => serverCodes.add(c));
const ignore = new Set(['ERROR', 'SAMEORIGIN', 'NULL', 'POST', 'PUMA', 'UNIQLO', 'FREESHIP']);
serverCodes.forEach((c) => { if (!ignore.has(c)) used.add(`err.${c}`); });
for (const k of used) if (!(k in ru)) { console.log(`unknown key used: ${k}`); errors++; }
console.log(`keys: ${all.size}, used: ${used.size}, errors: ${errors}`);
process.exit(errors ? 1 : 0);
