/**
 * Экран не гаснет, пока идёт генерация. Нейросеть рисует фото до минуты, ролик — одну-две минуты; за это время
 * телефон сам блокирует экран, браузер усыпляет страницу, и ответ нейросети теряется (а платная генерация
 * уже оплачена). Screen Wake Lock держит экран включённым только на время ожидания и сам отпускается.
 * Там, где браузер его не поддерживает или запрещает (режим энергосбережения), ничего не ломается.
 * Свернуть страницу или переключиться в другое приложение это не мешает — об этом предупреждает подпись.
 */
import { useEffect } from 'react';

export function useKeepAwake(active) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock) return undefined;
    let lock = null, off = false;
    const ask = async () => {
      if (off || lock || document.visibilityState !== 'visible') return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (off) { l.release().catch(() => {}); return; }
        lock = l;
        // система сама снимает блокировку, когда страницу сворачивают; после возврата просим заново
        if (l.addEventListener) l.addEventListener('release', () => { if (lock === l) lock = null; });
      } catch { /* запрещено или не поддерживается — работаем как раньше */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') ask(); };
    ask();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock) { const l = lock; lock = null; l.release().catch(() => {}); }
    };
  }, [active]);
}
