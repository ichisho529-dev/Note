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
 * 予備の方法: 通知つきの .ics ファイルを共有シートで渡す
 * （Googleカレンダーなど他のアプリに取り込みたい場合・ショートカット未設定の場合）
 */
export async function shareIcs(item: Item): Promise<void> {
  const note = await db.notes.get(item.noteId);
  const ics = itemToIcs(item, note ? `魔法のノートより:\n${note.rawText}` : '魔法のノートより');
  const name = `${item.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 20) || 'event'}.ics`;
  const file = new File([ics], name, { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: item.title });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  await db.items.update(item.id, { addedToCalendar: true, acknowledged: true, sentTo: [...new Set([...(item.sentTo ?? []), 'ics' as const])] });
}
