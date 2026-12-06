import type { WeekStart } from './pipeline/dateParserJa';

export type Theme = 'auto' | 'light' | 'dark';

export interface Settings {
  /** ジャーナルを解析して候補を出す（端末内のみ） */
  analysis: boolean;
  theme: Theme;
  weekStart: WeekStart;
  lastBackupAt: number | null;
  /** iPhone の「ショートカット」アプリに作った連携ショートカット */
  shortcuts: { calendar: boolean; reminder: boolean; alarm: boolean };
  /** 連携ショートカットの名前の頭（以前作った人は「魔法のノート」のまま使える） */
  shortcutPrefix: 'FORM' | 'つづり' | '魔法のノート';
}

const KEY = 'magicnote.settings';
const DEFAULTS: Settings = {
  analysis: true,
  theme: 'auto',
  weekStart: 1,
  lastBackupAt: null,
  shortcuts: { calendar: false, reminder: false, alarm: false },
  shortcutPrefix: 'FORM',
};

export function getSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    // 名前変更前にショートカットを作っていた人は、旧名のまま動くようにする
    if (!saved.shortcutPrefix && saved.shortcuts && Object.values(saved.shortcuts).some(Boolean)) saved.shortcutPrefix = '魔法のノート';
    // ショートカットをまだ作っていなければ、新しい名前（FORM）にそろえる
    if (saved.shortcutPrefix === 'つづり' && !(saved.shortcuts && Object.values(saved.shortcuts).some(Boolean))) saved.shortcutPrefix = 'FORM';
    return { ...DEFAULTS, ...saved };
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
