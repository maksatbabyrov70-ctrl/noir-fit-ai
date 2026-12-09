import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Modal } from './Ui.jsx';
import { freeTryOn, checkModels, hfToken, vtonModelsFor } from '../lib/vton.js';
import { geminiKey, geminiModel, geminiCost, GEMINI_MODELS, GEMINI_SIZES, checkGeminiKey } from '../lib/gemini.js';
import { useKeepAwake } from '../lib/awake.js';

/** Подключён ли свой ключ Gemini (обновляется сразу после сохранения или удаления ключа) */
export function useGeminiOn() {
  const [on, setOn] = useState(() => !!geminiKey.get());
  useEffect(() => {
    const f = () => setOn(!!geminiKey.get());
    window.addEventListener('noir:gemini', f);
    window.addEventListener('storage', f);
    return () => { window.removeEventListener('noir:gemini', f); window.removeEventListener('storage', f); };
  }, []);
  return on;
}

/** Сравнение «до / после» для AI-примерки */
export function Compare({ before, after }) {
  const { t } = useApp();
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [k, setK] = useState(still ? 50 : 100);
  const raf = useRef(0);
  const stop = () => { cancelAnimationFrame(raf.current); raf.current = 0; };
  // готовый результат открывается шторкой: от вашего фото к примерке и обратно на середину — видно, что её можно двигать
  useEffect(() => {
    if (still) return undefined;
    const ease = (x) => 1 - Math.pow(1 - x, 3);
    const legs = [[100, 6, 1300], [6, 50, 700]];
    let t0 = 0;
    let leg = 0;
    const step = (now) => {
      if (!t0) t0 = now + 350;
      const [a, b, ms] = legs[leg];
      const x = Math.min(1, Math.max(0, (now - t0) / ms));
      setK(Math.round(a + (b - a) * ease(x)));
      if (x >= 1) { leg += 1; t0 = now; if (leg >= legs.length) { raf.current = 0; return; } }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return stop;
  }, [after]);
  return (
    <div className="compare" onPointerDown={stop}>
      <img src={after} alt="" />
      <div className="compare-before" style={{ clipPath: `inset(0 ${100 - k}% 0 0)` }}><img src={before} alt="" /></div>
      <span className="compare-line" style={{ left: `${k}%` }}><i /></span>
      <span className="compare-lbl l">{t('m.before')}</span><span className="compare-lbl r">{t('m.after')}</span>
      <input type="range" min="0" max="100" value={k} onChange={(e) => { stop(); setK(Number(e.target.value)); }} aria-label={t('m.before')} />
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
    : st.stage === 'prep' ? t('vton.prep')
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
  else if (st.stage === 'connect' || st.stage === 'check' || st.stage === 'prep') pct = 2;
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
        {st.model && st.stage !== 'fit' && st.stage !== 'next' && <small className="ai-progress-note">{st.provider === 'gemini' ? t('gemini.sentTo') : t('vton.sentTo', { m: st.model })}</small>}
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
  useKeepAwake(state.busy); // пока нейросеть рисует фото, экран телефона не гаснет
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
export const reasonKey = (code) => ({
  VTON_QUOTA: 'vton.why.quota', VTON_RATE: 'vton.why.rate', VTON_DOWN: 'vton.why.down', VTON_NETWORK_FAIL: 'vton.why.net',
  VTON_TIMEOUT: 'vton.why.timeout', VTON_TOKEN: 'vton.why.token', VTON_PROTOCOL: 'vton.why.down',
  GEMINI_KEY: 'vton.why.gKey', GEMINI_BILLING: 'vton.why.gBilling', GEMINI_REGION: 'vton.why.gRegion', GEMINI_REFERRER: 'vton.why.gReferrer',
  GEMINI_RATE: 'vton.why.gRate', GEMINI_MODEL: 'vton.why.gModel', GEMINI_NOIMAGE: 'vton.why.gNoImage', GEMINI_NOVIDEO: 'vton.why.gNoVideo',
  VIDEO_SOURCE: 'vton.why.source',
}[code] || 'vton.why.failed');

// ошибки Gemini, которые исправляются в настройках ключа (а не повтором)
const G_SETUP = ['GEMINI_KEY', 'GEMINI_BILLING', 'GEMINI_REFERRER', 'GEMINI_REGION', 'GEMINI_MODEL'];
const G_TIP = { GEMINI_BILLING: 'vton.tip.gBilling', GEMINI_KEY: 'vton.tip.gKey', GEMINI_REFERRER: 'vton.tip.gReferrer', GEMINI_REGION: 'vton.tip.gRegion', GEMINI_NOIMAGE: 'vton.tip.gPhoto', GEMINI_MODEL: 'vton.tip.gModel' };

/**
 * Панель ошибки AI-генерации: что случилось, причина по каждой модели (с техническими деталями),
 * что делать дальше. onRetry(result) получает результат повторной генерации.
 */
export function AiError({ gen, onRetry }) {
  const { t, errText } = useApp();
  const [tokenOpen, setTokenOpen] = useState(false);
  const [gemOpen, setGemOpen] = useState(false);
  const [more, setMore] = useState(false);
  const gOn = useGeminiOn();
  const e = gen.error;
  useEffect(() => { setMore(false); }, [e]); // у новой ошибки подробности снова свёрнуты
  if (!e && !tokenOpen && !gemOpen) return null;
  const retry = async () => {
    const p = gen.lastParams();
    gen.clearError();
    if (!p) return;
    const r = await gen.run(p);
    if (r && onRetry) onRetry(r);
  };
  const onlyGemini = !!e && /^GEMINI_/.test(e.code || '');
  const g = e && Array.isArray(e.tried) ? e.tried.find((x) => x.model === 'Gemini') : null;
  const gCode = onlyGemini ? e.code : g ? g.code : null;
  let tips = !e ? [] : onlyGemini ? ['vton.tip.later', 'vton.tip.live']
    : e.code === 'VTON_RATE' || e.code === 'VTON_QUOTA' ? ['vton.tip.token', 'vton.tip.wifi', 'vton.tip.live']
      : e.code === 'VTON_NETWORK_FAIL' ? ['vton.tip.net', 'vton.tip.live'] : e.code === 'VTON_TOKEN' ? ['vton.tip.tokenFix'] : ['vton.tip.later', 'vton.tip.live'];
  if (gCode && G_TIP[gCode]) tips = [G_TIP[gCode], ...tips.filter((k) => k !== 'vton.tip.later')].slice(0, 3);
  else if (!gOn && e && (e.code === 'VTON_RATE' || e.code === 'VTON_QUOTA')) tips = [...tips.slice(0, 2), 'vton.tip.gemini', ...tips.slice(2)];
  const tipText = (k) => (k === 'vton.tip.gReferrer' ? t(k, { site: `${window.location.origin}/*` }) : t(k));
  const showGemini = !gOn || G_SETUP.includes(gCode);
  return (
    <>
      {e && (
        <div className="ai-progress ai-error" role="alertdialog" aria-label={t('vton.errTitle')}>
          <div className="ai-progress-card">
            <strong>{t('vton.errTitle')}</strong>
            <p className="ai-error-main">{errText(e)}{e.quota && e.quota.retryIn ? ` ${e.code === 'GEMINI_RATE' ? t('gemini.retryIn', { time: e.quota.retryIn }) : t('vton.retryIn', { time: e.quota.retryIn })}` : ''}</p>
            {Array.isArray(e.tried) && e.tried.length > 0 && (
              <ul className="ai-error-list">
                {e.tried.map((x, i) => <li key={i}><b>{x.model}</b> — {t(reasonKey(x.code))}{more && x.detail ? <small>{x.detail}</small> : null}</li>)}
              </ul>
            )}
            {Array.isArray(e.tried) && e.tried.some((x) => x.detail) && <button type="button" className="ai-recheck" onClick={() => setMore(!more)}>{more ? t('vton.lessInfo') : t('vton.moreInfo')}</button>}
            <ul className="ai-error-tips">{tips.map((k) => <li key={k}>{tipText(k)}</li>)}</ul>
            <div className="ai-error-actions">
              <button type="button" className="btn btn-light btn-sm" onClick={retry}>{t('common.retry')}</button>
              {showGemini && <button type="button" className="btn btn-glass btn-sm btn-gemini" onClick={() => setGemOpen(true)}>{gOn ? t('gemini.keyBtn') : t('gemini.connectShort')}</button>}
              {!onlyGemini && (e.code === 'VTON_RATE' || e.code === 'VTON_QUOTA' || e.code === 'VTON_TOKEN' || !hfToken.get()) && <button type="button" className="btn btn-glass btn-sm" onClick={() => setTokenOpen(true)}>{hfToken.get() ? t('hf.on') : t('hf.more')}</button>}
              <button type="button" className="ai-cancel" onClick={gen.clearError}>{t('common.close')}</button>
            </div>
          </div>
        </div>
      )}
      <HfTokenModal open={tokenOpen} onClose={() => setTokenOpen(false)} />
      <GeminiKeyModal open={gemOpen} onClose={() => setGemOpen(false)} />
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
  const gOn = useGeminiOn();
  const names = vtonModelsFor(type);
  const gem = gOn && <span className="ai-chip ok gem" title="Google Gemini"><i aria-hidden="true" />Gemini: {t('gemini.chipOn')}</span>;
  if (!names.length) return gOn ? <div className="ai-status">{gem}</div> : <p className="ai-status-line muted small">{t('vton.onlyTops')}</p>;
  return (
    <div className="ai-status">
      {gem}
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

const MODEL_NOTE = { 'gemini-nano-banana-2.1': 'gemini.m.nb21', 'gemini-3-pro-image': 'gemini.m.pro', 'gemini-3.1-flash-image': 'gemini.m.flash2' };

/**
 * Свой ключ Google Gemini: мощнее бесплатных моделей и без дневного лимита, но платно (≈ $0.05–0.06 за фото у Nano Banana 2.1).
 * Ключ проверяется бесплатным запросом и хранится только в этом браузере.
 */
export function GeminiKeyModal({ open, onClose }) {
  const { t, toast, errText } = useApp();
  const [v, setV] = useState('');
  const [model, setModel] = useState(geminiKey.model());
  const [size, setSize] = useState(geminiKey.size());
  const [state, setState] = useState(null); // null | 'checking' | { error, detail }
  useEffect(() => { if (open) { setV(geminiKey.get()); setModel(geminiKey.model()); setSize(geminiKey.size()); setState(null); } }, [open]);
  const save = async (e) => {
    e.preventDefault();
    const key = geminiKey.clean(v); // пробелы, переносы строк и кавычки по краям убираем сами
    if (key !== v) setV(key);
    if (!geminiKey.valid(key)) { setState({ error: t(`gemini.bad.${geminiKey.why(key)}`) }); return; }
    setState('checking');
    let note = 'gemini.saved';
    try { const r = await checkGeminiKey(key, model); if (!r.listed) note = 'gemini.savedNoModel'; } catch (x) {
      // неверный ключ, страна или ограничение по сайтам — сразу говорим; сбой сети — сохраняем, проверится при генерации
      if (['GEMINI_KEY', 'GEMINI_REGION', 'GEMINI_REFERRER'].includes(x.code)) { setState({ error: errText(x), detail: x.detail }); return; }
      note = 'gemini.savedUnchecked';
    }
    geminiKey.set(key);
    geminiKey.setModel(model);
    geminiKey.setSize(size);
    toast(t(note), 'ok');
    onClose();
  };
  const busy = state === 'checking';
  return (
    <Modal open={open} onClose={onClose} title={t('gemini.title')}>
      <div className="live-settings gemini-settings">
        <p>{t('gemini.about')}</p>
        <ol>
          <li>{t('gemini.step1')} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio → API keys</a></li>
          <li>{t('gemini.step2')} <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noreferrer">{t('gemini.billingLink')}</a></li>
          <li>{t('gemini.step3')}</li>
        </ol>
        <form onSubmit={save}>
          <label className="field">
            <span className="field-label">{t('gemini.label')}</span>
            <input className="input" type="password" value={v} onChange={(x) => { setV(x.target.value); setState(null); }} placeholder="••••••••" autoComplete="off" spellCheck="false" />
          </label>
          <fieldset className="gemini-models">
            <legend className="field-label">{t('gemini.model')}</legend>
            {GEMINI_MODELS.filter((m) => !m.legacy).map((m) => (
              <label key={m.id} className={`gemini-model${model === m.id ? ' on' : ''}`}>
                <input type="radio" name="gemini-model" value={m.id} checked={model === m.id} onChange={() => setModel(m.id)} />
                <span><b>{m.name}</b><small>{t(MODEL_NOTE[m.id])}</small></span>
                <em>≈ ${geminiCost(m.id, size)}</em>
              </label>
            ))}
          </fieldset>
          <fieldset className="gemini-models gemini-sizes">
            <legend className="field-label">{t('gemini.size')}</legend>
            {GEMINI_SIZES.map((z) => (
              <label key={z} className={`gemini-model${size === z ? ' on' : ''}`}>
                <input type="radio" name="gemini-size" value={z} checked={size === z} onChange={() => setSize(z)} />
                <span><b>{z}</b><small>{t(`gemini.size.${z}`)}</small></span>
              </label>
            ))}
          </fieldset>
          {state && state.error && <p className="field-error">{state.error}{state.detail ? <small className="gemini-detail">{state.detail}</small> : null}</p>}
          <p className="muted small">{t('gemini.note')}</p>
          <div className="row-gap">
            <button className="btn" type="submit" disabled={busy}>{busy ? t('gemini.checking') : t('live.save')}</button>
            {geminiKey.get() && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => { geminiKey.set(''); setV(''); toast(t('gemini.removed')); onClose(); }}>{t('live.forget')}</button>}
          </div>
        </form>
      </div>
    </Modal>
  );
}

/** Подпись под кнопкой генерации: какая нейросеть будет работать */
export function geminiNote(t) {
  const m = geminiModel(geminiKey.model());
  return t('gemini.genNote', { m: m.name, p: geminiCost(), z: geminiKey.size() });
}
