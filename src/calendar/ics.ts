// iPhone のカレンダーに追加するための .ics（iCalendar）を作る。アラーム（VALARM）付き。

export interface IcsEvent {
  uid: string;
  title: string;
  description?: string;
  start: Date;
  end?: Date;
  allDay: boolean;
  recurrence?: string;
  alarms: number[]; // 開始の何分前か（負 = 開始より後）
}

const pad = (n: number) => String(n).padStart(2, '0');
const utc = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const dateOnly = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

export const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** 1行75バイトを超えたら折り返す（RFC 5545） */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // 続きの行は先頭に空白が入る
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function buildIcs(ev: IcsEvent, now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MagicNote//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${ev.uid}@magicnote`,
    `DTSTAMP:${utc(now)}`,
  ];
  if (ev.allDay) {
    const end = ev.end && ev.end > ev.start ? ev.end : new Date(ev.start.getFullYear(), ev.start.getMonth(), ev.start.getDate() + 1);
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(ev.start)}`, `DTEND;VALUE=DATE:${dateOnly(end)}`);
  } else {
    const end = ev.end ?? new Date(ev.start.getTime() + 60 * 60000);
    lines.push(`DTSTART:${utc(ev.start)}`, `DTEND:${utc(end)}`);
  }
  if (ev.recurrence) lines.push(`RRULE:${ev.recurrence}`);
  lines.push(`SUMMARY:${escapeText(ev.title)}`);
  if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
  for (const min of ev.alarms) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(ev.title)}`,
      min >= 0 ? `TRIGGER:-PT${min}M` : `TRIGGER:PT${-min}M`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
