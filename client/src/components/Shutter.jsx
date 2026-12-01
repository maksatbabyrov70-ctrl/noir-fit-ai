import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';

const STEP_MS = 750; // одна цифра отсчёта
const POSE_WAIT_MS = 6000; // сколько ждём удобную позу, прежде чем снять как есть
const STEADY_MS = 350; // поза должна продержаться

/**
 * Спуск для AI-фото с камеры.
 * Снимать в момент нажатия нельзя: рука тянется к экрану, человек стоит вплотную — нейросеть получает
 * неудачный кадр, и вещь «не садится». Поэтому:
 *  1) ждём, пока в кадре голова, плечи и талия и человек стоит ровно (подсказываем, что поправить);
 *  2) отсчёт 3-2-1 — время опустить руки и отойти;
 *  3) снимок.
 * arm() → Promise<boolean>: true — пора снимать, false — отменено. now() — снять сразу, cancel() — отмена.
 */
export function useShutter(engineRef) {
  const [st, setSt] = useState(null); // { phase: 'pose', issue } | { phase: 'count', n } | { phase: 'flash' }
  const run = useRef({ id: 0, done: null, timers: [], poll: 0 });

  const settle = useCallback((ok) => {
    const r = run.current;
    r.timers.forEach(clearTimeout); r.timers = [];
    clearInterval(r.poll); r.poll = 0;
    r.id++;
    const done = r.done; r.done = null;
    if (ok) {
      setSt({ phase: 'flash' });
      const id = r.id;
      r.timers.push(setTimeout(() => { if (run.current.id === id) setSt(null); }, 240));
    } else setSt(null);
    if (done) done(ok);
  }, []);

  const arm = useCallback(() => new Promise((resolve) => {
    settle(false); // прежний отсчёт, если был
    const r = run.current;
    const id = r.id;
    r.done = resolve;
    const eng = engineRef.current;
    const check = () => (eng && typeof eng.shotCheck === 'function' ? eng.shotCheck() : { ready: true, unknown: true });
    const countdown = () => {
      clearInterval(r.poll); r.poll = 0;
      let n = 3;
      setSt({ phase: 'count', n });
      const tick = () => {
        if (r.id !== id) return;
        n -= 1;
        if (n > 0) { setSt({ phase: 'count', n }); r.timers.push(setTimeout(tick, STEP_MS)); } else settle(true);
      };
      r.timers.push(setTimeout(tick, STEP_MS));
    };
    const first = check();
    if (first.ready) { countdown(); return; }
    const t0 = Date.now();
    let goodSince = 0;
    setSt({ phase: 'pose', issue: first.issue });
    r.poll = setInterval(() => {
      if (r.id !== id) return;
      const c = check();
      if (c.ready) {
        if (!goodSince) goodSince = Date.now();
        if (Date.now() - goodSince >= STEADY_MS) { countdown(); return; }
      } else {
        goodSince = 0;
        setSt((s) => (s && s.phase === 'pose' && s.issue !== c.issue ? { phase: 'pose', issue: c.issue } : s));
      }
      if (Date.now() - t0 > POSE_WAIT_MS) countdown(); // не получилось встать как надо — снимаем как есть
    }, 120);
  }), [engineRef, settle]);

  const now = useCallback(() => { if (run.current.done) settle(true); }, [settle]);
  const cancel = useCallback(() => settle(false), [settle]);
  useEffect(() => () => {
    const r = run.current;
    r.timers.forEach(clearTimeout); clearInterval(r.poll);
    const done = r.done; r.done = null; r.id++;
    if (done) done(false);
  }, []);
  return { st, busy: !!(st && st.phase !== 'flash'), arm, now, cancel };
}

/** Слой поверх камеры: подсказка по позе, цифры отсчёта, вспышка */
export function ShutterLayer({ shutter }) {
  const { t } = useApp();
  const s = shutter.st;
  if (!s) return null;
  if (s.phase === 'flash') return <div className="shutter-flash" aria-hidden="true" />;
  return (
    <div className="shutter" role="status" aria-live="polite">
      {s.phase === 'count' ? <strong className="shutter-n" key={s.n}>{s.n}</strong> : <span className="shutter-wait" aria-hidden="true" />}
      <p className="shutter-text">{s.phase === 'count' ? t('shot.count') : t(`shot.${s.issue || 'NO_BODY'}`)}</p>
      <div className="shutter-actions">
        <button type="button" className="btn btn-light btn-sm" onClick={shutter.now}>{t('shot.now')}</button>
        <button type="button" className="btn btn-glass btn-sm" onClick={shutter.cancel}>{t('vton.cancel')}</button>
      </div>
    </div>
  );
}
