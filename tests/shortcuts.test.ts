import { describe, expect, it } from 'vitest';
import { batchOf, buildPayload, defaultTarget, formUrl, reminderTime, shortcutUrl, targetsFor } from '../src/integrations/shortcuts';
import type { Item } from '../src/db';

const NOW = new Date(2026, 11, 6, 10, 0);
const item = (p: Partial<Item>): Item => ({
  id: 'i', noteId: 'n', kind: 'event', title: '歯医者', allDay: false, alarms: [60], status: 'active', auto: true,
  acknowledged: false, addedToCalendar: false, confidence: 0.9, createdAt: +NOW, ...p,
});

describe('ショートカット連携', () => {
  it('時刻つき予定はカレンダー', () => {
    const it0 = item({ start: +new Date(2026, 11, 8, 15), end: +new Date(2026, 11, 8, 16), alarms: [1140, 60] });
    expect(defaultTarget(it0)).toBe('calendar');
    const p = buildPayload(it0, '来週火曜15時 歯医者', NOW);
    expect(p).toMatchObject({ title: '歯医者', start: '2026/12/08 15:00', end: '2026/12/08 16:00', remind: '2026/12/08 14:00' });
  });
  it('期限つきタスクはリマインダー（当日9時に通知）', () => {
    const t = item({ kind: 'task', title: '資料送る', due: +new Date(2026, 11, 11), allDay: true, alarms: [360, -540] });
    expect(defaultTarget(t)).toBe('reminder');
    expect(targetsFor(t)).not.toContain('alarm');
    expect(buildPayload(t, '', NOW).remind).toBe('2026/12/11 09:00');
  });
  it('起きる はアラーム', () => {
    expect(defaultTarget(item({ title: '起きる', start: +new Date(2026, 11, 7, 6) }), '明日6時 起きる')).toBe('alarm');
  });
  it('過去になる通知は予定の時刻に', () => {
    expect(reminderTime(item({ start: +new Date(2026, 11, 6, 10, 30), alarms: [60] }), NOW)?.getHours()).toBe(10);
  });
  it('URL', () => {
    const u = shortcutUrl('calendar', { title: 'a', start: 's', end: 'e', remind: 'r', notes: '' });
    expect(u.startsWith('shortcuts://run-shortcut?name=' + encodeURIComponent('FORM予定') + '&input=text&text=')).toBe(true);
    expect(JSON.parse(decodeURIComponent(u.split('text=')[1])).title).toBe('a');
  });
});

describe('ショートカット「FORM」へまとめて送る', () => {
  it('登録先ごとの一覧にまとめる', () => {
    const ev = item({ id: 'a', start: +new Date(2026, 11, 8, 15), end: +new Date(2026, 11, 8, 16) });
    const tk = item({ id: 'b', kind: 'task', title: '資料送る', due: +new Date(2026, 11, 11), allDay: true, alarms: [] });
    const b = batchOf([{ item: ev, target: 'calendar' }, { item: tk, target: 'reminder' }], NOW);
    expect(b.calendar.map((x) => x.title)).toEqual(['歯医者']);
    expect(b.reminder.map((x) => x.title)).toEqual(['資料送る']);
    expect(b.alarm).toEqual([]);
    const u = formUrl(b);
    expect(u.startsWith('shortcuts://run-shortcut?name=FORM&input=text&text=')).toBe(true);
    expect(JSON.parse(decodeURIComponent(u.split('text=')[1])).reminder[0].remind).toBe('2026/12/11 09:00');
  });
});
