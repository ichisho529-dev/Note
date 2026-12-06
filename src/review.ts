// 解析した候補 → ユーザーが承認したら予定・タスクなどとして保存する（勝手には保存しない）

import { db, uid, type Item } from './db';
import { alarmsFor } from './pipeline/analyze';
import { candidateKey, extract, type Candidate, type CandidateKind } from './pipeline/extract';
import { dayFromId, dayId } from './db';
import { getSettings } from './settings';

/** ページの候補（その日を基準に「明日」などを読む。過去の予定は出さない） */
export function candidatesFor(pageId: string, text: string, now = new Date()): Array<Candidate & { key: string }> {
  const isToday = pageId === dayId(now);
  const base = isToday ? now : new Date(dayFromId(pageId).setHours(21, 0, 0, 0));
  return extract(text, { now: base, today: now, weekStart: getSettings().weekStart }).map((c) => ({ ...c, key: candidateKey(pageId, c) }));
}

export interface Edits {
  kind: CandidateKind;
  title: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:MM（空なら時刻なし）
  durationMin?: number;
}

export function defaultEdits(c: Candidate): Edits {
  const d = c.date?.start;
  return {
    kind: c.kind,
    title: c.title,
    date: d ? dayId(d) : undefined,
    time: d && c.date?.hasTime ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '',
    durationMin: c.durationMin,
  };
}

export function buildItem(pageId: string, c: Candidate & { key: string }, e: Edits): Item {
  const day = e.date ? dayFromId(e.date) : undefined;
  const hasTime = !!(day && e.time);
  const start = day && hasTime ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), +e.time!.slice(0, 2), +e.time!.slice(3, 5)) : day;
  const scheduled = e.kind === 'event' || e.kind === 'task' || e.kind === 'shopping';
  const item: Item = {
    id: uid(),
    noteId: pageId,
    kind: e.kind,
    title: e.title.trim() || c.title,
    allDay: !hasTime,
    recurrence: c.date?.recurrence,
    alarms: [],
    status: 'active',
    auto: false,
    acknowledged: true,
    addedToCalendar: false,
    confidence: 1,
    createdAt: Date.now(),
    note: c.date?.partOfDay && !hasTime ? c.date.partOfDay : undefined,
    sentence: c.sentence,
    growth: c.growth,
    candidateKey: c.key,
  };
  if (scheduled && start) {
    if (e.kind === 'event') {
      item.start = +start;
      if (hasTime) item.end = +start + (e.durationMin ?? 60) * 60000;
    } else {
      item.due = +start;
    }
    item.date = +start;
    item.alarms = alarmsFor(e.kind === 'event' ? 'event' : 'task', item.title, start, hasTime);
  }
  return item;
}

export async function approve(pageId: string, c: Candidate & { key: string }, e: Edits): Promise<Item> {
  const item = buildItem(pageId, c, e);
  await db.transaction('rw', db.items, db.decisions, async () => {
    await db.items.add(item);
    await db.decisions.put({ key: c.key, pageId, status: 'approved', itemId: item.id, at: Date.now() });
  });
  return item;
}

export async function ignore(pageId: string, key: string): Promise<void> {
  await db.decisions.put({ key, pageId, status: 'ignored', at: Date.now() });
}

/** 判断を取り消して、候補に戻す（承認していた場合は作ったものも消す） */
export async function undoDecision(key: string): Promise<void> {
  const d = await db.decisions.get(key);
  if (!d) return;
  await db.transaction('rw', db.items, db.decisions, async () => {
    if (d.itemId) await db.items.delete(d.itemId);
    await db.decisions.delete(key);
  });
}
