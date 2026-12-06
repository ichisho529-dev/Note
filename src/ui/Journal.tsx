import { useEffect, useRef, useState } from 'preact/hooks';
import { createNote, db, scheduleVague, type Item, type Note } from '../db';
import { startOfDay, addDays } from '../pipeline/dateParserJa';
import { getSettings } from '../settings';
import { defaultTarget, isReady, sendTo } from '../integrations/shortcuts';
import { CATEGORY_ICON } from '../pipeline/dictionary';
import { Empty, ItemRow, Section } from './components';
import { go, toast, useLive } from './hooks';
import { itemDate, itemWhen } from './format';

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const PLACEHOLDERS = [
  '今日のこと、思ったこと、予定も。なんでも。',
  '例: 来週火曜15時に歯医者。ちょっと憂うつ',
  '例: カフェで新しい企画を思いついた',
  '例: 田中さんに資料送る 金曜まで',
];

const dayLabel = (d: Date, now = new Date()) => {
  const diff = Math.round((+startOfDay(now) - +startOfDay(d)) / 86400000);
  const base = `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
  const y = d.getFullYear() !== now.getFullYear() ? `${d.getFullYear()}年` : '';
  return { text: y + base, sub: diff === 0 ? '今日' : diff === 1 ? '昨日' : '' };
};
const hm = (t: number) => {
  const d = new Date(t);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function Journal({ focus }: { focus?: boolean }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState(14);
  const [fresh, setFresh] = useState<string | null>(null);
  const [ph] = useState(() => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);

  const since = +addDays(startOfDay(new Date()), -days + 1);
  const notes = useLive(() => db.notes.where('createdAt').aboveOrEqual(since).reverse().sortBy('createdAt'), [since], [] as Note[]);
  const total = useLive(() => db.notes.count(), [], 0);
  const items = useLive(() => db.items.toArray(), [], [] as Item[]);
  const itemsByNote = new Map<string, Item[]>();
  for (const i of items) itemsByNote.set(i.noteId, [...(itemsByNote.get(i.noteId) ?? []), i]);

  const now = new Date();
  const today = startOfDay(now);
  const todays = items.filter((i) => {
    if (i.status !== 'active' || i.kind === 'shopping') return false;
    const d = itemDate(i, now);
    return !!d && d >= today && d < addDays(today, 1);
  });
  const suggested = items.filter((i) => i.status === 'suggested' && i.kind !== 'shopping').length;

  const settings = getSettings();
  const needsBackup = total >= 5 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000);

  const save = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const r = await createNote(value);
      setText('');
      setFresh(r.note.id);
      if (ref.current) ref.current.style.height = '';
      const plan = r.items.find((i) => i.status === 'active' && i.kind !== 'shopping' && i.date !== undefined);
      const t = plan && defaultTarget(plan, value);
      if (plan && t && getSettings().autoSend && isReady(t)) {
        await sendTo(plan, t);
      } else if (plan) {
        toast(`${CATEGORY_ICON[plan.kind === 'task' ? 'task' : 'event']} 「${plan.title}」${itemWhen(plan)} を見つけました`);
      } else if (r.items.some((i) => i.kind === 'shopping')) {
        toast(`🛒 買い物リストに ${r.items.filter((i) => i.kind === 'shopping').length} 件入れました`);
      }
    } finally {
      setBusy(false);
    }
  };

  // 日ごとにまとめる（新しい日が上、日の中も新しい順）
  const groups: Array<{ key: number; notes: Note[] }> = [];
  for (const n of notes) {
    const key = +startOfDay(new Date(n.createdAt));
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.notes.push(n);
    else groups.push({ key, notes: [n] });
  }
  const todayHead = dayLabel(now);

  return (
    <div class="page journal">
      <div class="today-head">
        <div class="today-date">
          {now.getMonth() + 1}月{now.getDate()}日<span>{WD[now.getDay()]}曜日</span>
        </div>
        <button class="today-sum" onClick={() => go('today')}>
          {todays.length ? `今日の予定 ${todays.length}件` : '今日の予定なし'}
          {suggested > 0 && <b> ・確認 {suggested}</b>} ›
        </button>
      </div>

      <div class="composer">
        <textarea
          ref={ref}
          value={text}
          rows={3}
          placeholder={ph}
          onInput={(e) => {
            setText(e.currentTarget.value);
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 320) + 'px';
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
          }}
        />
        <div class="composer-foot">
          <span class="composer-hint">予定は自動で見つけます</span>
          <button class="btn primary save" disabled={!text.trim() || busy} onClick={save}>
            綴る
          </button>
        </div>
      </div>

      {needsBackup && (
        <div class="banner" onClick={() => go('settings')}>
          💾 しばらくバックアップしていません。設定から書き出しておきましょう →
        </div>
      )}

      {groups.length === 0 ? (
        <Section title={todayHead.text}>
          <Empty>
            今日のこと、思ったこと、これからの予定。
            <br />
            ひとことでも長くても、思うままに綴ってください。予定が混ざっていたら iPhone に入れておきます。
          </Empty>
        </Section>
      ) : (
        groups.map((g) => {
          const head = dayLabel(new Date(g.key), now);
          return (
            <section class="day">
              <h2 class="day-head">
                {head.text}
                {head.sub && <span>{head.sub}</span>}
              </h2>
              {g.notes.map((n) => (
                <Entry note={n} items={itemsByNote.get(n.id) ?? []} fresh={n.id === fresh} />
              ))}
            </section>
          );
        })
      )}

      {total > notes.length && (
        <button class="btn ghost more-days" onClick={() => setDays(days + 30)}>
          もっと前を読む
        </button>
      )}
    </div>
  );
}

function Entry({ note, items, fresh }: { note: Note; items: Item[]; fresh: boolean }) {
  const visible = items.filter((i) => i.status !== 'dismissed' && i.kind !== 'shopping');
  const shopping = items.filter((i) => i.kind === 'shopping' && i.status !== 'dismissed');
  const showVague = note.vague && !visible.some((i) => i.date) && Date.now() - note.createdAt < 7 * 86400000;
  return (
    <article class={`entry ${fresh ? 'fresh' : ''}`}>
      <time>{hm(note.createdAt)}</time>
      <div class="entry-body">
        <p class="entry-text" onClick={() => go(`note/${note.id}`)}>
          {note.pinned && '📌 '}
          {note.rawText}
        </p>
        {visible.map((i) => (
          <ItemRow item={i} showNoteLink={false} compact />
        ))}
        {shopping.length > 0 && (
          <div class="entry-shop" onClick={() => go('today')}>
            🛒 買い物リストへ: {shopping.map((i) => i.title).join('、')}
          </div>
        )}
        {showVague && <VagueChooser note={note} />}
        {(note.tags.length > 0 || note.people.length > 0) && (
          <div class="entry-meta">
            {note.people.map((p) => (
              <a class="tag person" href={`#/browse/person/${encodeURIComponent(p)}`}>
                👤{p}
              </a>
            ))}
            {note.tags.map((t) => (
              <a class="tag" href={`#/browse/tag/${encodeURIComponent(t)}`}>
                #{t}
              </a>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

/** 「今度」「近いうち」など日にちが決まらない予定に、候補を出す */
function VagueChooser({ note }: { note: Note }) {
  const pick = async (when: string | null) => {
    if (when === null) {
      await db.notes.update(note.id, { vague: null });
      return;
    }
    const it = await scheduleVague(note.id, when);
    if (it) toast(`「${it.title}」を ${itemWhen(it)} の予定にしました`);
  };
  return (
    <div class="vague">
      <span class="item-hint">「{note.vague}」っていつ頃？</span>
      <div class="chips">
        {['明日', '週末', '来週月曜', '来月'].map((w) => (
          <button class="chip small" onClick={() => pick(w)}>
            {w}
          </button>
        ))}
        <button class="chip small ghost" onClick={() => pick(null)}>
          決めない
        </button>
      </div>
    </div>
  );
}
