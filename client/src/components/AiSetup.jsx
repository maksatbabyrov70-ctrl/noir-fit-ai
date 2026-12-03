import React, { useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { GeminiKeyModal, HfTokenModal, useGeminiOn } from './AiProgress.jsx';
import { LiveSettings } from './LiveAI.jsx';
import { liveKey } from '../lib/live.js';
import { geminiKey, geminiModel, geminiCost } from '../lib/gemini.js';
import { hfToken } from '../lib/vton.js';
import { omniCost } from '../lib/video.js';
import { IconSpark, IconCamera } from './Icons.jsx';

/**
 * Какие нейросети сейчас работают в примерочной и как подключить более точные.
 * Одно место для всех ключей: Gemini (AI-фото), Decart (AI-видео), токен Hugging Face (бесплатный лимит).
 * Ключи вводит сам пользователь, они хранятся только в его браузере; в полной версии — в .env на сервере.
 */
export function AiSetupCards() {
  const { t, meta } = useApp();
  const gOn = useGeminiOn();
  const [open, setOpen] = useState(null); // 'gemini' | 'decart' | 'hf'
  const f = (meta && meta.features) || {};
  const dOn = !!liveKey.get();
  const m = geminiModel(geminiKey.model());
  const photo = f.ai ? { on: true, text: t('setup.photoServer', { p: f.aiProvider || 'AI' }) }
    : gOn ? { on: true, text: t('setup.photoGemini', { m: m.name, p: geminiCost() }) }
      : { on: false, text: t('setup.photoFree') };
  const video = f.live ? { on: true, text: t('setup.videoServer') }
    : dOn ? { on: true, text: t('setup.videoOn') }
      : geminiKey.get() ? { on: true, text: t('setup.videoGemini', { p: omniCost() }) }
        : { on: false, text: t('setup.videoFree') };
  return (
    <>
      <div className="card ai-setup" data-ai="photo">
        <span className="tag tag-ai"><IconSpark size={12} /> {t('setup.photoTag')}</span>
        <h3>{t('setup.photoTitle')}</h3>
        <p>{t('setup.photoText')}</p>
        <div className={`ai-state ${photo.on ? 'on' : ''}`}><span className={`status-dot ${photo.on ? 'on' : ''}`} /> {photo.text}</div>
        {!f.ai && (
          <div className="ai-setup-actions">
            <button type="button" className={`btn btn-sm ${gOn ? 'btn-outline' : ''}`} onClick={() => setOpen('gemini')}>{gOn ? t('gemini.on') : t('gemini.connectShort')}</button>
            <button type="button" className="link-muted small" onClick={() => setOpen('hf')}>{hfToken.get() ? t('hf.on') : t('hf.more')}</button>
          </div>
        )}
      </div>
      <div className="card ai-setup" data-ai="video">
        <span className="tag tag-ai"><IconCamera size={12} /> {t('setup.videoTag')}</span>
        <h3>{t('setup.videoTitle')}</h3>
        <p>{t('setup.videoText')}</p>
        <div className={`ai-state ${video.on ? 'on' : ''}`}><span className={`status-dot ${video.on ? 'on' : ''}`} /> {video.text}</div>
        {!f.live && (
          <div className="ai-setup-actions">
            <button type="button" className={`btn btn-sm ${dOn ? 'btn-outline' : ''}`} onClick={() => setOpen('decart')}>{dOn ? t('setup.changeDecart') : t('setup.connectDecart')}</button>
          </div>
        )}
      </div>
      <GeminiKeyModal open={open === 'gemini'} onClose={() => setOpen(null)} />
      <HfTokenModal open={open === 'hf'} onClose={() => setOpen(null)} />
      <LiveSettings ai={{ settings: open === 'decart', setSettings: (v) => setOpen(v ? 'decart' : null) }} />
    </>
  );
}
