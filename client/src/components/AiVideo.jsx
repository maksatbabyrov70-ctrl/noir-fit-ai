import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { makeVideo, videoPlan, videoRes, omniCost, VIDEO_RES, OMNI, WAN } from '../lib/video.js';
import { hfToken } from '../lib/vton.js';
import { GeminiKeyModal, HfTokenModal, useGeminiOn, reasonKey } from './AiProgress.jsx';
import { IconDownload, IconSpark } from './Icons.jsx';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const canShareVideo = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'video/mp4' })], 'x.mp4', { type: 'video/mp4' })] })); } catch { return false; } };

/**
 * AI-видео из готовой примерки: кнопка под результатом AI-фото → нейросеть снимает короткий ролик,
 * где человек в примеренной вещи двигается (lib/video.js). Показывает, кто снимает и сколько это стоит,
 * ход генерации с отменой, готовый ролик (скачать, поделиться) и понятную причину, если не получилось.
 */
export function AiVideo({ image }) {
  const { t, toast } = useApp();
  useGeminiOn(); // перерисовка, когда ключ Gemini подключили или убрали
  const [st, setSt] = useState({ busy: false, stage: null, video: null, error: null });
  const [res, setRes] = useState(videoRes.get());
  const [open, setOpen] = useState(null); // 'gemini' | 'hf'
  const [now, setNow] = useState(Date.now());
  const ctl = useRef(null);
  const t0 = useRef(0);
  const urlRef = useRef(null);
  const plan = videoPlan();

  const drop = useCallback(() => { if (urlRef.current) { try { URL.revokeObjectURL(urlRef.current); } catch { /* уже освобождён */ } urlRef.current = null; } }, []);
  // другое фото — прежний ролик к нему не относится; уход со страницы — отмена и память обратно
  useEffect(() => { if (ctl.current) ctl.current.abort(); drop(); setSt({ busy: false, stage: null, video: null, error: null }); }, [image, drop]);
  useEffect(() => () => { if (ctl.current) ctl.current.abort(); drop(); }, [drop]);
  useEffect(() => {
    if (!st.busy) return undefined;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [st.busy]);

  const run = async () => {
    if (ctl.current) ctl.current.abort();
    const ac = new AbortController();
    ctl.current = ac;
    t0.current = Date.now();
    setNow(t0.current);
    drop();
    setSt({ busy: true, stage: { stage: 'prep' }, video: null, error: null });
    try {
      const v = await makeVideo({ image, signal: ac.signal, onStatus: (s) => { if (ctl.current === ac) setSt((x) => (x.busy ? { ...x, stage: s } : x)); } });
      if (ac.signal.aborted) { try { URL.revokeObjectURL(v.url); } catch { /* ok */ } return; }
      urlRef.current = v.url;
      setSt({ busy: false, stage: null, video: v, error: null });
    } catch (e) {
      if (ctl.current !== ac) return;
      if (e && e.code === 'VTON_CANCELLED') { toast(t('video.cancelled')); setSt({ busy: false, stage: null, video: null, error: null }); } else setSt({ busy: false, stage: null, video: null, error: e || new Error('VTON_FAILED') });
    } finally {
      if (ctl.current === ac) ctl.current = null;
    }
  };
  const cancel = () => { if (ctl.current) ctl.current.abort(); };
  const pickRes = (v) => { videoRes.set(v); setRes(v); };
  const share = async () => {
    try { await navigator.share({ files: [new File([st.video.blob], 'noir-fit-ai-video.mp4', { type: 'video/mp4' })], title: 'NOIR FIT AI' }); } catch { /* закрыли окно «Поделиться» */ }
  };

  const modals = (
    <>
      <GeminiKeyModal open={open === 'gemini'} onClose={() => setOpen(null)} />
      <HfTokenModal open={open === 'hf'} onClose={() => setOpen(null)} />
    </>
  );

  if (st.video) {
    const v = st.video;
    return (
      <div className="ai-video" data-video="done">
        <video className="ai-video-player" src={v.url} poster={v.poster} autoPlay loop muted playsInline controls />
        <p className="small ai-video-note">{t('video.meta', { m: v.model, d: v.duration, s: v.seconds })} {t('video.honest')}</p>
        {v.notice && <p className="small ai-video-notice">{t('video.fellBack', { why: t(reasonKey(v.notice.code)) })}</p>}
        <div className="row-gap">
          <a className="btn btn-light" href={v.url} download="noir-fit-ai-video.mp4"><IconDownload size={16} /> {t('video.download')}</a>
          {canShareVideo() && <button type="button" className="btn btn-glass" onClick={share}>{t('res.share')}</button>}
          <button type="button" className="btn btn-glass" onClick={run}>{t('video.again')}</button>
        </div>
        {modals}
      </div>
    );
  }

  if (st.busy) {
    const s = st.stage || {};
    const status = s.stage === 'prep' ? t('video.stage.prep')
      : s.stage === 'queue' ? t('vton.queue', { n: s.position != null ? s.position + 1 : '…' })
        : s.stage === 'generating' ? t('video.stage.generating')
          : s.stage === 'download' ? t('video.stage.download')
            : s.stage === 'retry' ? t('vton.retry')
              : s.stage === 'next' ? t('video.stage.next', { m: s.model || WAN.name }) : t('vton.connect');
    const elapsed = Math.max(0, (now - t0.current) / 1000);
    let pct = 2, exact = false;
    if (s.stage === 'download') pct = 100;
    else if (typeof s.progress === 'number') { pct = Math.round(s.progress * 100); exact = true; } else if (s.stage === 'generating' && s.expected) pct = Math.round(Math.min(92, 8 + (((now - (s.genAt || now)) / 1000) / s.expected) * 84));
    else if (s.stage === 'queue') pct = 5;
    return (
      <div className="ai-video ai-video-wait" data-video="busy" role="status" aria-live="polite">
        <span className="ai-spinner" aria-hidden="true" />
        <strong>{status}{s.model ? ` · ${s.model}` : ''}</strong>
        <div className="ai-bar" aria-label={t('vton.progress')}>
          <i style={{ width: `${pct}%` }} />
          <small>{exact ? `${pct}%` : `≈ ${pct}%`} · {fmt(elapsed)}</small>
        </div>
        {s.model && s.stage !== 'next' && <small className="ai-progress-note">{s.provider === 'gemini' ? t('gemini.sentTo') : t('vton.sentTo', { m: s.model })}</small>}
        <button type="button" className="ai-cancel" onClick={cancel}>{t('vton.cancel')}</button>
      </div>
    );
  }

  const e = st.error;
  const quota = e && e.code === 'VTON_QUOTA';
  return (
    <div className="ai-video" data-video={e ? 'error' : 'idle'}>
      {e && (
        <div className="ai-video-error" role="alert">
          <strong>{t('video.err.title')}</strong>
          <p className="small">
            {quota ? t('video.err.quota') : t('video.err.other', { why: t(reasonKey(e.code)) })}
            {e.gemini ? ` ${t('video.err.gemini', { why: t(reasonKey(e.gemini.code)) })}` : ''}
          </p>
          {(e.detail || (e.gemini && e.gemini.detail)) && <details className="small"><summary>{t('video.details')}</summary><code>{[e.gemini && e.gemini.detail, e.detail].filter(Boolean).join(' · ').slice(0, 600)}</code></details>}
        </div>
      )}
      <button type="button" className="btn btn-ai btn-block" data-video-make onClick={run}><IconSpark size={16} /> {e ? t('video.retry') : t('video.make')}</button>
      {plan.provider === 'gemini' ? (
        <>
          <p className="small ai-video-note">{t('video.note.gemini', { m: OMNI.name, d: OMNI.seconds, r: res, p: omniCost(res) })}</p>
          <div className="ai-video-res" role="radiogroup" aria-label={t('video.res')}>
            {VIDEO_RES.map((v) => (
              <label key={v} className={`chip ${res === v ? 'on' : ''}`}>
                <input type="radio" name="video-res" value={v} checked={res === v} onChange={() => pickRes(v)} /> {t(`video.res.${v}`, { p: omniCost(v) })}
              </label>
            ))}
          </div>
        </>
      ) : (
        <p className="small ai-video-note">
          {t('video.note.free', { m: WAN.name, d: WAN.seconds })}{' '}
          <button type="button" className="ai-video-link" data-video-gemini onClick={() => setOpen('gemini')}>{t('video.note.gemini.cta', { p: omniCost('720p') })}</button>
          {quota && !hfToken.get() ? <>{' '}<button type="button" className="ai-video-link" onClick={() => setOpen('hf')}>{t('hf.more')}</button></> : null}
        </p>
      )}
      {modals}
    </div>
  );
}
