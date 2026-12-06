import { addDays, startOfDay } from './dateParserJa';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** 繰り返し予定の「次の回」。過ぎた回は表示しないため。 */
export function nextOccurrence(start: Date, rrule: string, now = new Date()): Date {
  const today = startOfDay(now);
  if (start >= today) return start;
  const withTime = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), start.getHours(), start.getMinutes());
  const ok = (d: Date): boolean => {
    if (rrule === 'FREQ=DAILY') return true;
    const w = /FREQ=WEEKLY;BYDAY=([A-Z,]+)/.exec(rrule);
    if (w) return w[1].split(',').includes(DAYS[d.getDay()]);
    if (rrule === 'FREQ=MONTHLY;BYMONTHDAY=-1') return addDays(d, 1).getDate() === 1;
    const m = /FREQ=MONTHLY;BYMONTHDAY=(\d+)/.exec(rrule);
    if (m) return d.getDate() === +m[1];
    const y = /FREQ=YEARLY;BYMONTH=(\d+);BYMONTHDAY=(\d+)/.exec(rrule);
    if (y) return d.getMonth() + 1 === +y[1] && d.getDate() === +y[2];
    return false;
  };
  for (let i = 0; i < 370; i++) {
    const d = addDays(today, i);
    if (ok(d)) return withTime(d);
  }
  return start;
}
