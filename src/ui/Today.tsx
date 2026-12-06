import { useState } from 'preact/hooks';
import { addShoppingItem, db, type Item } from '../db';
import { addDays, startOfDay } from '../pipeline/dateParserJa';
import { Empty, ItemRow, Section } from './components';
import { useLive } from './hooks';
import { itemDate } from './format';

export function Today() {
  const items = useLive(() => db.items.where('status').anyOf('active', 'done', 'suggested').toArray(), [], [] as Item[]);
  const [newItem, setNewItem] = useState('');
  const now = new Date();
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const week = addDays(today, 8);

  const dated = items
    .filter((i) => i.kind !== 'shopping' && i.status !== 'suggested')
    .map((i) => ({ i, d: itemDate(i, now) }))
    .filter((x): x is { i: Item; d: Date } => !!x.d)
    .sort((a, b) => +a.d - +b.d);

  const overdue = dated.filter((x) => x.i.kind === 'task' && x.i.status === 'active' && x.d < today);
  const todays = dated.filter((x) => x.d >= today && x.d < tomorrow && !(x.i.status === 'done' && x.i.kind === 'event'));
  const upcoming = dated.filter((x) => x.d >= tomorrow && x.d < week && x.i.status !== 'done');
  const later = dated.filter((x) => x.d >= week && x.i.status !== 'done');
  const undatedTasks = items.filter((i) => i.kind === 'task' && i.status === 'active' && i.date === undefined);
  const shopping = items.filter((i) => i.kind === 'shopping' && i.status !== 'suggested').sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.createdAt - a.createdAt);
  const shoppingDone = shopping.filter((i) => i.status === 'done');

  const [showLater, setShowLater] = useState(false);

  const events = todays.filter((x) => x.i.kind === 'event').length;
  const tasks = todays.filter((x) => x.i.kind === 'task' && x.i.status !== 'done').length;
  const hour = now.getHours();
  const greet = hour < 11 ? 'おはようございます' : hour < 18 ? 'こんにちは' : 'こんばんは';

  const addShop = async () => {
    const v = newItem.trim();
    if (!v) return;
    for (const w of v.split(/[\s、,]+/).filter(Boolean)) await addShoppingItem(w);
    setNewItem('');
  };

  return (
    <div class="page">
      <div class="brief">
        <div class="brief-greet">{greet} ☀️</div>
        <div class="brief-text">
          今日は 予定 <b>{events}</b> 件・やること <b>{tasks}</b> 件
          {overdue.length > 0 && <> ・<span class="warn">期限切れ {overdue.length} 件</span></>}
        </div>
      </div>

      {overdue.length > 0 && (
        <Section title="⚠️ 期限切れ" count={overdue.length}>
          {overdue.map((x) => (
            <ItemRow item={x.i} />
          ))}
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
        <Section title="いつかやること" count={undatedTasks.length}>
          {undatedTasks.map((i) => (
            <ItemRow item={i} />
          ))}
        </Section>
      )}

      <Section
        title="🛒 買い物リスト"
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
          <input
            value={newItem}
            placeholder="追加（例: 牛乳 卵）"
            onInput={(e) => setNewItem(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && addShop()}
          />
          <button class="btn small primary" onClick={addShop} disabled={!newItem.trim()}>
            追加
          </button>
        </div>
        {shopping.length ? shopping.map((i) => <ItemRow item={i} />) : <Empty>買うものはありません</Empty>}
      </Section>
    </div>
  );
}
