import type { WeekStart } from './pipeline/dateParserJa';

export type Automation = 'auto' | 'suggest' | 'off';

export interface Settings {
  automation: Automation; // 全部おまかせ / 提案だけ / 分類だけ
  weekStart: WeekStart;
  lastBackupAt: number | null;
  /** iPhone の「ショートカット」アプリに作った連携ショートカット */
  shortcuts: { calendar: boolean; reminder: boolean; alarm: boolean };
  /** 記録したら、そのまま iPhone のカレンダー/リマインダー/アラームに登録する */
  autoSend: boolean;
}

const KEY = 'magicnote.settings';
const DEFAULTS: Settings = {
  automation: 'auto',
  weekStart: 1,
  lastBackupAt: null,
  shortcuts: { calendar: false, reminder: false, alarm: false },
  autoSend: true,
};

export function getSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('magicnote:settings'));
  return next;
}
