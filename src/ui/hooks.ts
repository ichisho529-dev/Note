import { useEffect, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';
import { getSettings, type Settings } from '../settings';

/** DB の内容が変わると自動で再描画される */
export function useLive<T>(query: () => Promise<T> | T, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
  }, deps);
  return value;
}

export function useRoute(): string[] {
  const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/** 日付が変わったら（アプリに戻ってきたときなど）再描画するための「今日」 */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const on = () => {
      const n = new Date();
      if (n.toDateString() !== now.toDateString()) setNow(n);
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    const t = setInterval(on, 60000);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('focus', on);
      clearInterval(t);
    };
  }, [now]);
  return now;
}

export const go = (path: string) => {
  location.hash = '#/' + path;
};

export function useSettings(): Settings {
  const [s, setS] = useState(getSettings);
  useEffect(() => {
    const on = () => setS(getSettings());
    window.addEventListener('magicnote:settings', on);
    return () => window.removeEventListener('magicnote:settings', on);
  }, []);
  return s;
}

// ---------- お知らせ（トースト） ----------
export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}
let toasts: Toast[] = [];
const listeners = new Set<(t: Toast[]) => void>();
let seq = 0;

export function toast(message: string, action?: Toast['action'], ms = 4500) {
  const t = { id: ++seq, message, action };
  toasts = [...toasts, t].slice(-2);
  listeners.forEach((l) => l(toasts));
  setTimeout(() => dismissToast(t.id), ms);
}
export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  listeners.forEach((l) => l(toasts));
}
export function useToasts(): Toast[] {
  const [t, setT] = useState(toasts);
  useEffect(() => {
    listeners.add(setT);
    return () => void listeners.delete(setT);
  }, []);
  return t;
}

// ---------- 確認ダイアログ（iPhone の標準 confirm() は「アラートを抑制」で常にキャンセルになるため使わない） ----------
export interface Ask {
  message: string;
  ok: string;
  danger: boolean;
  resolve: (v: boolean) => void;
}
let current: Ask | null = null;
const askListeners = new Set<(a: Ask | null) => void>();
const setAsk = (a: Ask | null) => {
  current = a;
  askListeners.forEach((l) => l(a));
};

export function ask(message: string, ok = 'OK', danger = false): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) =>
    setAsk({
      message,
      ok,
      danger,
      resolve: (v) => {
        setAsk(null);
        resolve(v);
      },
    }),
  );
}

export function useAsk(): Ask | null {
  const [a, setA] = useState(current);
  useEffect(() => {
    askListeners.add(setA);
    return () => void askListeners.delete(setA);
  }, []);
  return a;
}
