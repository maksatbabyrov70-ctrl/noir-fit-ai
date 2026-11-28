import React, { useEffect, useState, useSyncExternalStore } from 'react';

const listeners = new Set();
const notify = () => listeners.forEach((l) => l());
window.addEventListener('popstate', notify);

// Демо-режим (страница-артефакт без сервера): адрес хранится в памяти
const demo = () => typeof window !== 'undefined' && !!window.__NOIR_DEMO;
let memLoc = '/';
const memStack = [];
export function goBack() { if (memStack.length) { memLoc = memStack.pop(); notify(); } }

export function navigate(to, { replace = false, keepScroll = false } = {}) {
  if (demo()) {
    if (to === memLoc) return;
    if (!replace) memStack.push(memLoc);
    memLoc = to; notify();
    // адрес дублируется в #, чтобы перезагрузка/открытие ссылки не уводили на несуществующую страницу (404)
    try { window.history.replaceState(null, '', '#' + to); } catch { /* песочница */ }
    if (!keepScroll) window.scrollTo(0, 0);
    return;
  }
  if (to === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
  notify();
  if (!keepScroll && !to.includes('#')) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

const snapshot = () => (demo() ? memLoc : window.location.pathname + window.location.search);
export function useLocation() {
  const loc = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, snapshot);
  const url = new URL(loc, 'http://local');
  return { path: url.pathname, search: url.search, query: Object.fromEntries(url.searchParams) };
}

export function matchRoute(routes, path) {
  for (const [pattern, Comp] of routes) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    const m = re.exec(path);
    if (m) return { Comp, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function Link({ to, children, className, onClick, ...rest }) {
  return (
    <a href={demo() ? '#' + to : to} className={className} {...rest}
      onClick={(e) => {
        onClick && onClick(e);
        if (e.defaultPrevented) return;
        if (!demo() && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || rest.target)) return;
        e.preventDefault();
        navigate(to);
      }}>{children}</a>
  );
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
