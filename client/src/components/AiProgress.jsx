import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';

/** Сравнение «до / после» для AI-примерки */
export function Compare({ before, after }) {
  const { t } = useApp();
  const [k, setK] = useState(50);
  return (
    <div className="compare">
      <img src={after} alt="" />
      <div className="compare-before" style={{ clipPath: `inset(0 ${100 - k}% 0 0)` }}><img src={before} alt="" /></div>
      <span className="compare-line" style={{ left: `${k}%` }} />
      <span className="compare-lbl l">{t('m.before')}</span><span className="compare-lbl r">{t('m.after')}</span>
      <input type="range" min="0" max="100" value={k} onChange={(e) => setK(Number(e.target.value))} aria-label={t('m.before')} />
    </div>
  );
}

/** Экран ожидания генерации: замороженный кадр, шаги «ателье» и честный статус очереди */
export default function AiProgress({ image, stage, note = null }) {
  const { t } = useApp();
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % 5), 2600);
    return () => clearInterval(id);
  }, []);
  const status = !stage ? t('vton.connect')
    : stage.stage === 'queue' ? t('vton.queue', { n: stage.position ?? '…' })
      : stage.stage === 'generating' ? t('vton.generating')
        : stage.stage === 'fit' ? t('look.fitting') : t('vton.connect');
  return (
    <div className="ai-progress" role="status" aria-live="polite">
      {image && <img src={image} alt="" className="ai-progress-bg" />}
      <div className="ai-progress-card">
        <span className="ai-spinner" aria-hidden="true" />
        <strong key={i}>{t(`ai.msg${i + 1}`)}</strong>
        <span>{status}{stage && stage.model ? ` · ${stage.model}` : ''}</span>
        {note && <small className="ai-progress-note">{note}</small>}
      </div>
    </div>
  );
}
