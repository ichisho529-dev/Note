import { describe, expect, it } from 'vitest';
import { buildIcs, fold } from '../src/calendar/ics';

describe('ics', () => {
  it('アラーム付きの予定', () => {
    const s = buildIcs({ uid: 'x', title: '歯医者', start: new Date(2026, 11, 8, 15), allDay: false, alarms: [1140, 60] });
    expect(s).toContain('BEGIN:VEVENT');
    expect(s).toContain('SUMMARY:歯医者');
    expect(s).toContain('TRIGGER:-PT1140M');
    expect(s).toContain('TRIGGER:-PT60M');
    expect(s.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
  it('終日予定と当日9時の通知', () => {
    const s = buildIcs({ uid: 'y', title: '締切', start: new Date(2026, 11, 11), allDay: true, alarms: [-540], recurrence: 'FREQ=WEEKLY;BYDAY=MO' });
    expect(s).toContain('DTSTART;VALUE=DATE:20261211');
    expect(s).toContain('DTEND;VALUE=DATE:20261212');
    expect(s).toContain('TRIGGER:PT540M');
    expect(s).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
  });
  it('長い日本語を折り返す', () => {
    const f = fold('SUMMARY:' + 'あ'.repeat(60));
    expect(f.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(f.replace(/\r\n /g, '')).toBe('SUMMARY:' + 'あ'.repeat(60));
  });
  it('特殊文字のエスケープ', () => {
    expect(buildIcs({ uid: 'z', title: 'A, B; C', start: new Date(), allDay: true, alarms: [] })).toContain(String.raw`SUMMARY:A\, B\; C`);
  });
});
