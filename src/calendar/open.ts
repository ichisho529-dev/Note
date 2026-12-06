import { buildIcs } from './ics';
import { db, type Item } from '../db';

function itemToIcs(item: Item, description: string): string {
  const start = new Date(item.start ?? item.due ?? Date.now());
  const isTask = item.kind === 'task';
  return buildIcs({
    uid: item.id,
    title: isTask ? `☑️ ${item.title}（期限）` : item.title,
    description,
    start,
    end: item.end ? new Date(item.end) : isTask && !item.allDay ? new Date(start.getTime() + 30 * 60000) : undefined,
    allDay: item.allDay,
    recurrence: item.recurrence,
    alarms: item.alarms,
  });
}

/**
 * iPhone のカレンダーに追加する。
 * Service Worker が動いていれば、アプリ内のURL（…/ics/xxx.ics）として配信して開く
 * → iPhone が「カレンダーに追加」画面を出す。動いていなければファイルとして保存する。
 */
export async function openInCalendar(item: Item): Promise<void> {
  const note = await db.notes.get(item.noteId);
  const ics = itemToIcs(item, note ? `魔法のノートより:\n${note.rawText}` : '魔法のノートより');
  const url = `${import.meta.env.BASE_URL}ics/${item.id}.ics`;
  if ('caches' in window && navigator.serviceWorker?.controller) {
    const cache = await caches.open('magicnote-ics');
    await cache.put(url, new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } }));
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    downloadIcs(item, ics);
  }
  await db.items.update(item.id, { addedToCalendar: true, acknowledged: true });
}

export async function saveIcsFile(item: Item): Promise<void> {
  const note = await db.notes.get(item.noteId);
  downloadIcs(item, itemToIcs(item, note?.rawText ?? ''));
  await db.items.update(item.id, { addedToCalendar: true, acknowledged: true });
}

function downloadIcs(item: Item, ics: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${item.title.slice(0, 20) || 'event'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
