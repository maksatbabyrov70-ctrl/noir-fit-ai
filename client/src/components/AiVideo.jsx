import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { makeVideo, videoPlan, videoRes, videoLen, omniCost, VIDEO_RES, VIDEO_LEN, OMNI, WAN } from '../lib/video.js';
import { useKeepAwake } from '../lib/awake.js';
import { hfToken } from '../lib/vton.js';
import { GeminiKeyModal, HfTokenModal, useGeminiOn, reasonKey } from './AiProgress.jsx';
import { IconDownload, IconSpark } from './Icons.jsx';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const canShareVideo = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'video/mp4' })], 'x.mp4', { type: 'video/mp4' })] })); } catch { return false; } };

/**
 * AI-видео из готовой примерки: кнопка под результатом AI-фото → нейросеть снимает короткий ролик,
 * где человек в примеренной вещи двигается (lib/video.js). Показывает, кто снимает и сколько это стоит
 * (с ключом Gemini — выбор чёткости и длины), ход генерации с отменой, готовый ролик с настоящим размером
 * кадра (скачать, поделиться) и понятную причину, если не получилось. Пока идёт генерация, экран не гаснет.
 */
export function AiVideo({ image }) {
  const { t, toast } = useApp();
  useGeminiOn(); // перерисовка, когда ключ Gemini подключили или убрали
  const [st, setSt] = useState({ busy: false, stage: null, video: null, error: null });
  const [res, setRes] = useState(videoRes.get());
  const [len, setLen] = useState(videoLen.get());
  const [dim, setDim] = useState(null); // настоящий размер кадра готового ролика
  const [open, setOpen] = useState(null); // 'gemini' | 'hf'
  const [now, setNow] = useState(Date.now());
  const ctl = useRef(null);
  const t0 = useRef(0);
  const urlRef = useRef(null);
  const plan = videoPlan();
  useKeepAwake(st.busy);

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
    setDim(null);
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
  const pickLen = (v) => { videoLen.set(v); setLen(v); };
  const share = async () => {
    try { await navigator.share({ files: [new File([st.video.blob], 'noir-fit-ai-video.mp4', { type: 'video/mp4' })], title: 'NOIR FIT AI' }); } catch { /* закрыли окно «Поделиться» */ }
  };

  const modals = (
    <>
      <GeminiKeyModal open={open === 'gemini'} onClose={() => setOpen(null)} />
      <HfTokenModal open={open === 'hf'} onClose={() => setOpen(null)} />
    </>
  );

  // с ключом Gemini: какой ролик снять и сколько он стоит — видно и до съёмки, и под готовым роликом
  const opts = plan.provider === 'gemini' ? (
    <>
      <p className="small ai-video-note">{t('video.note.gemini', { m: OMNI.name, d: t(`video.len.${len}`), r: res, p: omniCost(res, len) })}</p>
      <div className="ai-video-opts ai-video-res" role="radiogroup" aria-labelledby="ai-video-res-cap">
        <span className="ai-video-cap" id="ai-video-res-cap">{t('video.res')}</span>
        {VIDEO_RES.map((v) => (
          <label key={v} className={`chip ${res === v ? 'on' : ''}`}>
            <input type="radio" name="video-res" value={v} checked={res === v} onChange={() => pickRes(v)} /> {t(`video.res.${v}`, { p: omniCost(v, len) })}
          </label>
        ))}
      </div>
      <div className="ai-video-opts ai-video-len" role="radiogroup" aria-labelledby="ai-video-len-cap">
        <span className="ai-video-cap" id="ai-video-len-cap">{t('video.len')}</span>
        {VIDEO_LEN.map((v) => (
          <label key={v} className={`chip ${len === v ? 'on' : ''}`}>
            <input type="radio" name="video-len" value={v} checked={len === v} onChange={() => pickLen(v)} /> {t(`video.len.${v}`)}
          </label>
        ))}
      </div>
      {res === '1080p' && <p className="small ai-video-note ai-video-big">{t('video.note.1080p')}</p>}
    </>
  ) : null;
  const cta = <button type="button" className="ai-video-link" data-video-gemini onClick={() => setOpen('gemini')}>{t('video.note.gemini.cta', { p: omniCost('720p', OMNI.seconds) })}</button>;

  if (st.video) {
    const v = st.video;
    return (
      <div className="ai-video" data-video="done">
        <video className="ai-video-player" src={v.url} poster={v.poster} autoPlay loop muted playsInline controls
          onLoadedMetadata={(ev) => { const el = ev.currentTarget; if (el.videoWidth && el.videoHeight) setDim({ w: el.videoWidth, h: el.videoHeight }); }} />
        <p className="small ai-video-note">{t('video.meta', { m: v.model, d: v.duration, s: v.seconds })}{dim ? ` ${t('video.size', dim)}` : ''} {t('video.honest')}</p>
        {v.notice && <p className="small ai-video-notice">{t('video.fellBack', { why: t(reasonKey(v.notice.code)) })}</p>}
        <div className="row-gap">
          <a className="btn btn-light" href={v.url} download="noir-fit-ai-video.mp4"><IconDownload size={16} /> {t('video.download')}</a>
          {canShareVideo() && <button type="button" className="btn btn-glass" onClick={share}>{t('res.share')}</button>}
          <button type="button" className="btn btn-glass" onClick={run}>{t('video.again')}</button>
        </div>
        {opts || <p className="small ai-video-note">{cta}</p>}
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
        <small className="ai-progress-note ai-video-keep">{t('video.keep')}</small>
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
      {opts || (
        <p className="small ai-video-note">
          {t('video.note.free', { m: WAN.name, d: WAN.seconds })}{' '}
          {cta}
          {quota && !hfToken.get() ? <>{' '}<button type="button" className="ai-video-link" onClick={() => setOpen('hf')}>{t('hf.more')}</button></> : null}
        </p>
      )}
      {modals}
    </div>
  );
}
