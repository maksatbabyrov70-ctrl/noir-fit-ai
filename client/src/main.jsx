import './styles.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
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

createRoot(document.getElementById('root')).render(<App />);
