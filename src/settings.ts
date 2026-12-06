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
  /** 連携ショートカットの名前の頭（以前作った人は「魔法のノート」のまま使える） */
  shortcutPrefix: 'つづり' | '魔法のノート';
}

const KEY = 'magicnote.settings';
const DEFAULTS: Settings = {
  automation: 'auto',
  weekStart: 1,
  lastBackupAt: null,
  shortcuts: { calendar: false, reminder: false, alarm: false },
  autoSend: true,
  shortcutPrefix: 'つづり',
};

export function getSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    // 名前変更前にショートカットを作っていた人は、旧名のまま動くようにする
    if (!saved.shortcutPrefix && saved.shortcuts && Object.values(saved.shortcuts).some(Boolean)) saved.shortcutPrefix = '魔法のノート';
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
