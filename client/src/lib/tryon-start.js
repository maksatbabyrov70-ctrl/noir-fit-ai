import { post } from './api.js';
import { navigate } from './router.jsx';

/** Примерка прямо на этом устройстве (телефон или ноутбук) — без QR-кода */
export async function startTryOnHere(productId, colorId) {
  const s = await post('/api/tryon/sessions', { productId, colorId });
  navigate(`/m/${s.token}/tryon?color=${colorId}`);
}

/** Телефон/узкий экран: там удобнее полноэкранная камера, чем плавающее окно */
export const isPhoneScreen = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)').matches;
