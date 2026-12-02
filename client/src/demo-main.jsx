import './styles.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { installDemo } from './demo/backend.js';
import { navigate } from './lib/router.jsx';
import App from './App.jsx';
import { installImageFallback } from './lib/format.js';

// Если внешнее фото (Pexels) не загрузилось: уменьшенная копия → исходное фото → демо-изображение из #fb=
installImageFallback();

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
