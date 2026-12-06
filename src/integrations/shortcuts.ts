// iPhone 標準の「ショートカット」アプリ経由で、カレンダー・リマインダー・時計（アラーム）に登録する。
// Web アプリからはこれらのアプリを直接操作できないため、
// shortcuts://run-shortcut?name=…&input=text&text={JSON} で、ユーザーが作ったショートカットを呼び出す。
//
// FORM 方式: ショートカット「FORM」1つに、登録先ごとの一覧をまとめて渡す
//   {"calendar":[{title,start,end,remind,notes}…],"reminder":[…],"alarm":[…]}
// ショートカット側は「もし」を使わず、登録先ごとに「各項目を繰り返す」だけで作れる。

import { db, type Item } from '../db';
import { getSettings } from '../settings';
import { addDays, describeRecurrence, startOfDay } from '../pipeline/dateParserJa';
import { nextOccurrence } from '../pipeline/recurrence';

export type Target = 'calendar' | 'reminder' | 'alarm';

const SUFFIX: Record<Target, string> = { calendar: '予定', reminder: 'リマインダー', alarm: 'アラーム' };
/** 例: 「FORM予定」 */
export const shortcutName = (target: Target, prefix = getSettings().shortcutPrefix) => `${prefix}${SUFFIX[target]}`;

export const TARGET_LABEL: Record<Target, string> = {
  calendar: 'カレンダー',
  reminder: 'リマインダー',
  alarm: 'アラーム',
};

const pad = (n: number) => String(n).padStart(2, '0');
/** ショートカットが日付として読める形（端末の時刻のまま） */
export const fmt = (d: Date) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

const ALARM_WORDS = /アラーム|目覚まし|起きる|起床|起こして|タイマー/;

export function itemTime(item: Item, now = new Date()): Date | null {
  const t = item.start ?? item.due;
  if (t === undefined) return null;
  const d = new Date(t);
  return item.recurrence ? nextOccurrence(d, item.recurrence, now) : d;
}

/** その予定・タスクに使える送り先 */
export function targetsFor(item: Item): Target[] {
  if (item.kind === 'shopping') return ['reminder'];
  const t = item.start ?? item.due;
  if (t === undefined) return ['reminder'];
  if (item.allDay) return ['reminder', 'calendar'];
  return ['calendar', 'reminder', 'alarm'];
}

/** おすすめの送り先: 時刻つきの予定→カレンダー、タスク・終日→リマインダー、「起きる」など→アラーム */
export function defaultTarget(item: Item, rawText = ''): Target {
  const ts = targetsFor(item);
  if (ts.includes('alarm') && ALARM_WORDS.test(rawText + item.title)) return 'alarm';
  if (item.kind === 'event' && !item.allDay) return 'calendar';
  return 'reminder';
}

/** リマインダーの通知時刻: 時刻つき→設定した通知のうち一番近いもの、終日→当日9時 */
export function reminderTime(item: Item, now = new Date()): Date | null {
  const t = itemTime(item, now);
  if (!t) return null;
  if (item.allDay) {
    const d = startOfDay(t);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  const before = item.alarms.filter((m) => m > 0);
  const min = before.length ? Math.min(...before) : 0;
  const r = new Date(t.getTime() - min * 60000);
  return r < now ? t : r;
}

export interface Payload {
  title: string;
  start: string;
  end: string;
  remind: string;
  notes: string;
}

export function buildPayload(item: Item, rawText: string, now = new Date()): Payload {
  const t = itemTime(item, now) ?? now;
  let start = t;
  let end = item.end ? new Date(item.end - (item.start ?? 0) + t.getTime()) : new Date(t.getTime() + 60 * 60000);
  if (item.allDay) {
    start = startOfDay(t);
    end = addDays(start, 1);
  }
  const remind = reminderTime(item, now) ?? t;
  const notes = [
    item.recurrence ? `繰り返し: ${describeRecurrence(item.recurrence)}` : '',
    rawText && rawText !== item.title ? rawText : '',
    '（FORM より）',
  ]
    .filter(Boolean)
    .join('\n');
  return { title: item.title, start: fmt(start), end: fmt(end), remind: fmt(remind), notes };
}

export function shortcutUrl(target: Target, payload: Payload): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutName(target))}&input=text&text=${encodeURIComponent(JSON.stringify(payload))}`;
}

export const isReady = (target: Target) => getSettings().shortcuts[target];

export const FORM_SHORTCUT = 'FORM';
export type Batch = Record<Target, Payload[]>;

export function batchOf(entries: Array<{ item: Item; target: Target }>, now = new Date()): Batch {
  const b: Batch = { calendar: [], reminder: [], alarm: [] };
  for (const { item, target } of entries) b[target].push(buildPayload(item, item.sentence ?? '', now));
  return b;
}

export const formUrl = (batch: Batch) =>
  `shortcuts://run-shortcut?name=${encodeURIComponent(FORM_SHORTCUT)}&input=text&text=${encodeURIComponent(JSON.stringify(batch))}`;

/** ショートカットを呼び出して iPhone のアプリに登録する（複数をまとめて） */
export async function sendMany(entries: Array<{ item: Item; target: Target }>): Promise<void> {
  if (!entries.length) return;
  const legacy = getSettings().shortcutMode === 'legacy';
  // 以前の方式は1回に1件しか送れない
  const send = legacy ? entries.slice(0, 1) : entries;
  const url = legacy ? shortcutUrl(send[0].target, buildPayload(send[0].item, send[0].item.sentence ?? '')) : formUrl(batchOf(send));
  for (const { item, target } of send) {
    await db.items.update(item.id, {
      addedToCalendar: true,
      acknowledged: true,
      sentTo: [...new Set([...(item.sentTo ?? []), target])],
    });
  }
  window.location.href = url;
}

export const sendTo = (item: Item, target: Target) => sendMany([{ item, target }]);

/** テスト用: 連携ショートカットが動くか確かめる（その登録先だけに1件） */
export function testUrl(target: Target): string {
  const now = new Date();
  const start = new Date(now.getTime() + 2 * 60 * 60000);
  start.setMinutes(0, 0, 0);
  const p: Payload = {
    title: 'FORM テスト',
    start: fmt(start),
    end: fmt(new Date(start.getTime() + 30 * 60000)),
    remind: fmt(start),
    notes: '連携のテストです。確認したら消してください。',
  };
  if (getSettings().shortcutMode === 'legacy') return shortcutUrl(target, p);
  const b: Batch = { calendar: [], reminder: [], alarm: [] };
  b[target].push(p);
  return formUrl(b);
}
