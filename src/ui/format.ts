import { formatDate, describeRecurrence, startOfDay } from '../pipeline/dateParserJa';
import { nextOccurrence } from '../pipeline/recurrence';
import type { Item } from '../db';

export function itemDate(item: Item, now = new Date()): Date | null {
  const t = item.start ?? item.due;
  if (t === undefined) return null;
  const d = new Date(t);
  return item.recurrence ? nextOccurrence(d, item.recurrence, now) : d;
}

export function itemWhen(item: Item, now = new Date()): string {
  const d = itemDate(item, now);
  if (!d) return '';
  const parts: string[] = [];
  if (item.recurrence) parts.push(describeRecurrence(item.recurrence));
  const label = relativeDay(d, now) ?? formatDate(d, false, now);
  const time = item.allDay ? '' : ` ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  let s = label + time;
  if (item.end && !item.allDay && !item.recurrence) {
    const e = new Date(item.end);
    s += `〜${e.getHours()}:${String(e.getMinutes()).padStart(2, '0')}`;
  }
  parts.push(item.kind === 'task' ? `${s} まで` : s);
  if (item.note) parts.push(item.note);
  return parts.join(' ・ ');
}

export const WD = ['日', '月', '火', '水', '木', '金', '土'];
export const WD_LONG = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
export function relativeDay(d: Date, now = new Date()): string | null {
  const diff = Math.round((+startOfDay(d) - +startOfDay(now)) / 86400000);
  const md = `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
  if (diff === 0) return `今日 ${md}`;
  if (diff === 1) return `明日 ${md}`;
  if (diff === 2) return `明後日 ${md}`;
  if (diff === -1) return `昨日 ${md}`;
  return null;
}

export function ago(t: number, now = Date.now()): string {
  const s = Math.floor((now - t) / 1000);
  if (s < 60) return 'たった今';
  if (s < 3600) return `${Math.floor(s / 60)}分前`;
  if (s < 86400) return `${Math.floor(s / 3600)}時間前`;
  const d = new Date(t);
  const days = Math.floor(s / 86400);
  if (days < 7) return `${days}日前`;
  return d.getFullYear() === new Date(now).getFullYear()
    ? `${d.getMonth() + 1}/${d.getDate()}`
    : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
