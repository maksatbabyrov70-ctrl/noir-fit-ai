import './styles.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { installDemo } from './demo/backend.js';
import { navigate } from './lib/router.jsx';
import App from './App.jsx';
import { media } from './lib/format.js';

// Если внешнее фото (Pexels) не загрузилось — подставляем демо-изображение из #fb=
document.addEventListener('error', (e) => {
  const el = e.target;
  if (!el || el.tagName !== 'IMG' || el.dataset.fbDone) return;
  const m = /#fb=([^#]+)$/.exec(el.getAttribute('src') || '');
  if (!m) return;
  el.dataset.fbDone = '1';
  el.src = media(decodeURIComponent(m[1]));
}, true);

installDemo();
// Ссылки из QR-кодов демо-версии: #product-<slug>, #tryon-<token>, а также #/путь.
// Адрес в # меняется и снаружи (вставили ссылку в эту же вкладку, «назад» в браузере) — сайт идёт за ним.
const followHash = () => {
  const h = (window.location.hash || '').slice(1);
  if (h.startsWith('product-')) navigate(`/product/${h.slice(8)}`, { replace: true });
  else if (h.startsWith('tryon-')) navigate(`/m/${h.slice(6)}`, { replace: true });
  else if (h.startsWith('/')) navigate(h, { replace: true });
};
followHash();
window.addEventListener('hashchange', followHash);
createRoot(document.getElementById('root')).render(<App />);
