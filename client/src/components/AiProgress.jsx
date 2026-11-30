import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Modal } from './Ui.jsx';
import { freeTryOn, checkModels, hfToken, vtonModelsFor } from '../lib/vton.js';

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

const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Экран ожидания генерации: замороженный кадр, честный статус (подключение, очередь, генерация),
 * полоса прогресса (точная — если Space сообщает шаги, иначе примерная по обычному времени модели),
 * время ожидания и кнопка «Отменить».
 */
export default function AiProgress({ image, stage, note = null, onCancel = null }) {
  const { t } = useApp();
  const [i, setI] = useState(0);
  const [now, setNow] = useState(Date.now());
  const t0 = useRef(Date.now());
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % 5), 2600);
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => { clearInterval(id); clearInterval(tick); };
  }, []);
  const st = stage || {};
  const status = st.stage === 'check' ? t('vton.check')
    : st.stage === 'queue' ? t('vton.queue', { n: st.position != null ? st.position + 1 : '…' })
      : st.stage === 'generating' ? t('vton.generating')
        : st.stage === 'download' ? t('vton.download')
          : st.stage === 'retry' ? t('vton.retry')
            : st.stage === 'next' ? t('vton.next', { m: st.model || '' })
              : st.stage === 'fit' ? t('look.fitting') : t('vton.connect');
  const elapsed = (now - t0.current) / 1000;
  // полоса: шаги генерации от Space, иначе оценка по обычному времени модели (до 92%, пока нет результата)
  let pct = null, exact = false;
  if (st.stage === 'download') pct = 100;
  else if (typeof st.progress === 'number') { pct = Math.round(st.progress * 100); exact = true; }
  else if (st.stage === 'generating' && st.expected) {
    const run = (now - (st.genAt || now)) / 1000;
    pct = Math.round(Math.min(92, 8 + (run / st.expected) * 84));
  } else if (st.stage === 'queue') pct = 5;
  else if (st.stage === 'connect' || st.stage === 'check') pct = 2;
  return (
    <div className="ai-progress" role="status" aria-live="polite">
      {image && <img src={image} alt="" className="ai-progress-bg" />}
      <div className="ai-progress-card">
        <span className="ai-spinner" aria-hidden="true" />
        <strong key={i}>{t(`ai.msg${i + 1}`)}</strong>
        <span className="ai-progress-status">{status}{st.model ? ` · ${st.model}` : ''}</span>
        {pct != null && (
          <div className="ai-bar" aria-label={t('vton.progress')}>
            <i style={{ width: `${pct}%` }} />
            <small>{exact ? `${pct}%` : `≈ ${pct}%`} · {fmtSec(elapsed)}{st.eta && st.stage === 'queue' ? ` · ${t('vton.eta', { s: Math.round(st.eta) })}` : ''}</small>
          </div>
        )}
        {st.model && st.stage !== 'fit' && <small className="ai-progress-note">{t('vton.sentTo', { m: st.model })}</small>}
        {note && <small className="ai-progress-note">{note}</small>}
        {onCancel && <button type="button" className="ai-cancel" onClick={onCancel}>{t('vton.cancel')}</button>}
      </div>
    </div>
  );
}

/** Текст ошибки AI-генерации с подробностями: сколько ждать лимит, какие модели пробовали */
export function useVtonError() {
  const { t, errText } = useApp();
  return useCallback((e) => {
    let s = errText(e);
    if (e && e.code === 'VTON_QUOTA' && e.quota) {
      if (e.quota.retryIn) s += ' ' + t('vton.retryIn', { time: e.quota.retryIn });
      if (!hfToken.get()) s += ' ' + t('vton.tokenTip');
    }
    if (e && Array.isArray(e.tried) && e.tried.length > 1) s += ' ' + t('vton.tried', { list: e.tried.map((x) => x.model).join(', ') });
    return s;
  }, [t, errText]);
}

/**
 * Генерация с отменой: run(params) → результат или null.
 * Ошибка не прячется в короткий тост: gen.error показывается панелью <AiError gen={gen} />
 * с причинами по каждой модели и кнопками «Повторить» / «Свой токен».
 * state: { busy, stage, shot, error }
 */
export function useAiGenerate() {
  const { t, toast } = useApp();
  const [state, setState] = useState({ busy: false, stage: null, shot: null, error: null });
  const ctl = useRef(null);
  const last = useRef(null);
  const run = useCallback(async (params) => {
    if (ctl.current) ctl.current.abort();
    const ac = new AbortController();
    ctl.current = ac;
    last.current = params;
    setState({ busy: true, stage: { stage: 'check' }, shot: params.shot || params.personSrc, error: null });
    let error = null;
    try {
      const r = await freeTryOn({ ...params, signal: ac.signal, onStatus: (st) => { if (ctl.current === ac) setState((s) => (s.busy ? { ...s, stage: st } : s)); } });
      return ac.signal.aborted ? null : r;
    } catch (e) {
      if (e && e.code === 'VTON_CANCELLED') toast(t('vton.cancelled'));
      else if (!ac.signal.aborted) error = e;
      return null;
    } finally {
      if (ctl.current === ac) { ctl.current = null; setState({ busy: false, stage: null, shot: null, error }); }
    }
  }, [t, toast]);
  const cancel = useCallback(() => { if (ctl.current) ctl.current.abort(); }, []);
  const clearError = useCallback(() => setState((s) => ({ ...s, error: null })), []);
  useEffect(() => () => { if (ctl.current) ctl.current.abort(); }, []);
  return { ...state, run, cancel, clearError, lastParams: () => last.current };
}

/** Короткая причина по одной модели */
const reasonKey = (code) => ({
  VTON_QUOTA: 'vton.why.quota', VTON_RATE: 'vton.why.rate', VTON_DOWN: 'vton.why.down', VTON_NETWORK_FAIL: 'vton.why.net',
  VTON_TIMEOUT: 'vton.why.timeout', VTON_TOKEN: 'vton.why.token', VTON_PROTOCOL: 'vton.why.down',
}[code] || 'vton.why.failed');

/**
 * Панель ошибки AI-генерации: что случилось, причина по каждой модели (с техническими деталями),
 * что делать дальше. onRetry(result) получает результат повторной генерации.
 */
export function AiError({ gen, onRetry }) {
  const { t, errText } = useApp();
  const [tokenOpen, setTokenOpen] = useState(false);
  const [more, setMore] = useState(false);
  const e = gen.error;
  if (!e && !tokenOpen) return null;
  const retry = async () => {
    const p = gen.lastParams();
    gen.clearError();
    if (!p) return;
    const r = await gen.run(p);
    if (r && onRetry) onRetry(r);
  };
  const tips = !e ? [] : e.code === 'VTON_RATE' || e.code === 'VTON_QUOTA' ? ['vton.tip.token', 'vton.tip.wifi', 'vton.tip.live']
    : e.code === 'VTON_NETWORK_FAIL' ? ['vton.tip.net', 'vton.tip.live'] : e.code === 'VTON_TOKEN' ? ['vton.tip.tokenFix'] : ['vton.tip.later', 'vton.tip.live'];
  return (
    <>
      {e && (
        <div className="ai-progress ai-error" role="alertdialog" aria-label={t('vton.errTitle')}>
          <div className="ai-progress-card">
            <strong>{t('vton.errTitle')}</strong>
            <p className="ai-error-main">{errText(e)}{e.quota && e.quota.retryIn ? ` ${t('vton.retryIn', { time: e.quota.retryIn })}` : ''}</p>
            {Array.isArray(e.tried) && e.tried.length > 0 && (
              <ul className="ai-error-list">
                {e.tried.map((x, i) => <li key={i}><b>{x.model}</b> — {t(reasonKey(x.code))}{more && x.detail ? <small>{x.detail}</small> : null}</li>)}
              </ul>
            )}
            {Array.isArray(e.tried) && e.tried.some((x) => x.detail) && <button type="button" className="ai-recheck" onClick={() => setMore(!more)}>{more ? t('vton.lessInfo') : t('vton.moreInfo')}</button>}
            <ul className="ai-error-tips">{tips.map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <div className="ai-error-actions">
              <button type="button" className="btn btn-light btn-sm" onClick={retry}>{t('common.retry')}</button>
              {(e.code === 'VTON_RATE' || e.code === 'VTON_QUOTA' || e.code === 'VTON_TOKEN' || !hfToken.get()) && <button type="button" className="btn btn-glass btn-sm" onClick={() => setTokenOpen(true)}>{hfToken.get() ? t('hf.on') : t('hf.more')}</button>}
              <button type="button" className="ai-cancel" onClick={gen.clearError}>{t('common.close')}</button>
            </div>
          </div>
        </div>
      )}
      <HfTokenModal open={tokenOpen} onClose={() => setTokenOpen(false)} />
    </>
  );
}

/** Живой статус нейросетей Hugging Face (проверяется на самом сайте Hugging Face) */
export function AiStatus({ type }) {
  const { t } = useApp();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    setBusy(true);
    try { setList(await checkModels(type)); } catch { setList([]); } finally { setBusy(false); }
  }, [type]);
  useEffect(() => { check(); }, [check]);
  const names = vtonModelsFor(type);
  if (!names.length) return <p className="ai-status-line muted small">{t('vton.onlyTops')}</p>;
  return (
    <div className="ai-status">
      {(list || names.map((name) => ({ name, stage: busy ? 'CHECK' : 'UNKNOWN' }))).map((m) => {
        const cls = m.stage === 'RUNNING' ? 'ok' : m.stage === 'SLEEPING' || m.stage === 'BUILDING' || m.stage === 'APP_STARTING' ? 'wait' : m.stage === 'UNKNOWN' || m.stage === 'CHECK' ? 'unk' : 'bad';
        return (
          <span key={m.name} className={`ai-chip ${cls}`} title={m.space || ''}>
            <i aria-hidden="true" />{m.name}: {t(`vton.stage.${cls}`)}
          </span>
        );
      })}
      <button type="button" className="ai-recheck" onClick={check} disabled={busy}>{busy ? '…' : t('vton.recheck')}</button>
    </div>
  );
}

/** Свой токен Hugging Face: больше бесплатных генераций (хранится только в этом браузере) */
export function HfTokenModal({ open, onClose }) {
  const { t } = useApp();
  const [v, setV] = useState(hfToken.get());
  const [bad, setBad] = useState(false);
  useEffect(() => { if (open) { setV(hfToken.get()); setBad(false); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={t('hf.title')}>
      <div className="live-settings">
        <p>{t('hf.about')}</p>
        <ol>
          <li>{t('hf.step1')} <a href="https://huggingface.co/join" target="_blank" rel="noreferrer">huggingface.co</a></li>
          <li>{t('hf.step2')} <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noreferrer">Settings → Access Tokens</a></li>
          <li>{t('hf.step3')}</li>
        </ol>
        <form onSubmit={(e) => { e.preventDefault(); if (v.trim() && !hfToken.valid(v)) { setBad(true); return; } hfToken.set(v); onClose(); }}>
          <label className="field">
            <span className="field-label">{t('hf.label')}</span>
            <input className="input" value={v} onChange={(e) => { setV(e.target.value); setBad(false); }} placeholder="hf_…" autoComplete="off" spellCheck="false" />
          </label>
          {bad && <p className="field-error">{t('hf.bad')}</p>}
          <p className="muted small">{t('hf.note')}</p>
          <div className="row-gap">
            <button className="btn" type="submit">{t('live.save')}</button>
            {hfToken.get() && <button className="btn btn-outline" type="button" onClick={() => { hfToken.set(''); setV(''); onClose(); }}>{t('live.forget')}</button>}
          </div>
        </form>
      </div>
    </Modal>
  );
}
