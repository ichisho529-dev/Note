import { useState } from 'preact/hooks';
import { db, uid, type Item } from '../db';
import { addDays, startOfDay } from '../pipeline/dateParserJa';
import { Empty, ItemRow, PageHead, Section } from './components';
import { itemDate, WD_LONG } from './format';
import { useLive, useToday } from './hooks';

export function Schedule() {
  const now = useToday();
  const items = useLive(() => db.items.where('status').anyOf('active', 'done').toArray(), [], [] as Item[]);
  const [newItem, setNewItem] = useState('');
  const [showLater, setShowLater] = useState(false);
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const week = addDays(today, 8);

  const dated = items
    .filter((i) => i.kind === 'event' || i.kind === 'task')
    .map((i) => ({ i, d: itemDate(i, now) }))
    .filter((x): x is { i: Item; d: Date } => !!x.d)
    .sort((a, b) => +a.d - +b.d);

  const overdue = dated.filter((x) => x.i.kind === 'task' && x.i.status === 'active' && x.d < today);
  const todays = dated.filter((x) => x.d >= today && x.d < tomorrow && !(x.i.status === 'done' && x.i.kind === 'event'));
  const upcoming = dated.filter((x) => x.d >= tomorrow && x.d < week && x.i.status !== 'done');
  const later = dated.filter((x) => x.d >= week && x.i.status !== 'done');
  const undatedTasks = items.filter((i) => i.kind === 'task' && i.status === 'active' && i.date === undefined);
  const shopping = items.filter((i) => i.kind === 'shopping').sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.createdAt - a.createdAt);
  const shoppingDone = shopping.filter((i) => i.status === 'done');

  // 買い物リストへの手入力（ユーザー自身が追加するもの）
  const addShop = async () => {
    const words = newItem.split(/[\s、,]+/).filter(Boolean);
    if (!words.length) return;
    await db.items.bulkAdd(
      words.map((w) => ({
        id: uid(), noteId: '', kind: 'shopping' as const, title: w, allDay: true, alarms: [], status: 'active' as const,
        auto: false, acknowledged: true, addedToCalendar: false, confidence: 1, createdAt: Date.now(),
      })),
    );
    setNewItem('');
  };

  return (
    <div class="page">
      <PageHead eyebrow={`${now.getMonth() + 1}月${now.getDate()}日 ${WD_LONG[now.getDay()]}`} title="Schedule" />

      {overdue.length > 0 && (
        <Section title="期限を過ぎたタスク" count={overdue.length}>
          {overdue.map((x) => <ItemRow item={x.i} />)}
        </Section>
      )}

      <Section title="今日" count={todays.length}>
        {todays.length ? todays.map((x) => <ItemRow item={x.i} />) : <Empty>今日の予定はありません</Empty>}
      </Section>

      <Section title="これから1週間" count={upcoming.length}>
        {upcoming.length ? upcoming.map((x) => <ItemRow item={x.i} />) : <Empty>予定はありません</Empty>}
      </Section>

      {later.length > 0 && (
        <Section
          title="それ以降"
          count={later.length}
          action={
            <button class="btn small ghost" onClick={() => setShowLater(!showLater)}>
              {showLater ? '閉じる' : '表示'}
            </button>
          }
        >
          {showLater && later.map((x) => <ItemRow item={x.i} />)}
        </Section>
      )}

      {undatedTasks.length > 0 && (
        <Section title="日付のないタスク" count={undatedTasks.length}>
          {undatedTasks.map((i) => <ItemRow item={i} />)}
        </Section>
      )}

      <Section
        title="買い物リスト"
        count={shopping.length - shoppingDone.length}
        action={
          shoppingDone.length > 0 && (
            <button class="btn small ghost" onClick={() => db.items.bulkUpdate(shoppingDone.map((i) => ({ key: i.id, changes: { status: 'dismissed' as const } })))}>
              買ったものを消す
            </button>
          )
        }
      >
        <div class="inline-add">
          <input value={newItem} placeholder="追加（例: 牛乳 卵）" onInput={(e) => setNewItem(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && addShop()} />
          <button class="btn small primary" onClick={addShop} disabled={!newItem.trim()}>
            追加
          </button>
        </div>
        {shopping.length ? shopping.map((i) => <ItemRow item={i} showSource={!!i.noteId} />) : <Empty>買うものはありません</Empty>}
      </Section>
    </div>
  );
}
