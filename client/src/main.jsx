import './styles.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { installImageFallback } from './lib/format.js';

// Если внешнее фото (Pexels) не загрузилось: уменьшенная копия → исходное фото → демо-изображение из #fb=
installImageFallback();

createRoot(document.getElementById('root')).render(<App />);
