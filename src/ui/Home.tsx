import { useEffect, useRef, useState } from 'preact/hooks';
import { createNote, db, updateItem, updateNoteText, type Item, type Note } from '../db';
import { CATEGORY_ICON, CATEGORY_LABEL } from '../pipeline/dictionary';
import { getSettings } from '../settings';
import { defaultTarget, isReady, sendTo } from '../integrations/shortcuts';
import { Empty, ItemRow, NoteCard, Section } from './components';
import { go, toast, useLive } from './hooks';
import { itemWhen } from './format';

const PLACEHOLDERS = [
  '例: 来週火曜15時 歯医者',
  '例: 牛乳 卵 洗剤',
  '例: 田中さんに資料送る 金曜まで',
  '例: 毎週月曜 ゴミ出し',
  '例: 新しい企画のアイデア…',
];

export function Home({ focus }: { focus?: boolean }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ note: Note; items: Item[] } | null>(null);
  const [ph] = useState(() => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);

  const notes = useLive(() => db.notes.orderBy('createdAt').reverse().limit(60).toArray(), [], [] as Note[]);
  const items = useLive(() => db.items.toArray(), [], [] as Item[]);
  const suggested = items.filter((i) => i.status === 'suggested' && i.noteId !== last?.note.id).sort((a, b) => b.createdAt - a.createdAt);
  const autoDone = items
    .filter((i) => i.auto && !i.acknowledged && i.status === 'active' && i.noteId !== last?.note.id)
    .sort((a, b) => b.createdAt - a.createdAt);
  const itemsByNote = new Map<string, Item[]>();
  for (const i of items) itemsByNote.set(i.noteId, [...(itemsByNote.get(i.noteId) ?? []), i]);
  const vagueNotes = notes.filter(
    (n) => n.vague && !(itemsByNote.get(n.id) ?? []).some((i) => i.status !== 'dismissed' && i.date) && Date.now() - n.createdAt < 7 * 86400000,
  );

  const settings = getSettings();
  const needsBackup =
    notes.length >= 5 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000);

  const save = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const r = await createNote(value);
      setText('');
      setLast({ note: r.note, items: r.items });
      if (ref.current) ref.current.style.height = '';
      // 自動で iPhone のカレンダー/リマインダー/アラームへ
      const s = getSettings();
      const target = r.items.find((i) => i.status === 'active' && i.kind !== 'shopping' && i.date !== undefined);
      if (s.autoSend && target) {
        const t = defaultTarget(target, value);
        if (isReady(t)) await sendTo(target, t);
      }
    } finally {
      setBusy(false);
    }
  };

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 240) + 'px';
  };

  const lastLive = last ? items.filter((i) => i.noteId === last.note.id && i.status !== 'dismissed') : [];
  const lastNote = last ? notes.find((n) => n.id === last.note.id) ?? last.note : null;

  return (
    <div class="page">
      <div class="composer">
        <textarea
          ref={ref}
          value={text}
          rows={2}
          placeholder={ph}
          enterkeyhint="enter"
          onInput={(e) => {
            setText(e.currentTarget.value);
            resize(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
          }}
        />
        <button class="btn primary save" disabled={!text.trim() || busy} onClick={save}>
          ✨ 記録
        </button>
      </div>

      {lastNote && (
        <div class="result-card">
          <div class="result-head">
            <span>
              {CATEGORY_ICON[lastNote.category]} <b>{CATEGORY_LABEL[lastNote.category]}</b> として整理しました
            </span>
            <button class="x" onClick={() => setLast(null)} aria-label="閉じる">×</button>
          </div>
          <div class="result-meta">
            {lastNote.tags.map((t) => <span class="tag">#{t}</span>)}
            {lastNote.people.map((p) => <span class="tag person">👤{p}</span>)}
            <a href={`#/note/${lastNote.id}`} class="link">違う？直す</a>
          </div>
          {lastLive.map((i) => (
            <ItemRow item={i} showNoteLink={false} />
          ))}
          {lastLive.some((i) => i.auto && !i.acknowledged) && (
            <button
              class="btn small ghost ok"
              onClick={() => lastLive.forEach((i) => updateItem(i.id, { acknowledged: true }))}
            >
              OK
            </button>
          )}
        </div>
      )}

      {needsBackup && (
        <div class="banner" onClick={() => go('settings')}>
          💾 しばらくバックアップしていません。設定から書き出しておきましょう →
        </div>
      )}

      {(suggested.length > 0 || vagueNotes.length > 0) && (
        <Section title="確認待ち" count={suggested.length + vagueNotes.length}>
          {suggested.map((i) => (
            <ItemRow item={i} />
          ))}
          {vagueNotes.map((n) => (
            <VagueCard note={n} />
          ))}
        </Section>
      )}

      {autoDone.length > 0 && (
        <Section
          title="自動でやったこと"
          count={autoDone.length}
          action={
            <button class="btn small ghost" onClick={() => autoDone.forEach((i) => updateItem(i.id, { acknowledged: true }))}>
              すべてOK
            </button>
          }
        >
          {autoDone.map((i) => (
            <ItemRow item={i} />
          ))}
        </Section>
      )}

      <Section title="最近のメモ">
        {notes.length === 0 ? (
          <Empty>
            思いついたことを一行書くだけ。
            <br />
            日時があれば予定に、「買う」なら買い物リストに、自動で整理します。
          </Empty>
        ) : (
          <div class="note-list">
            {notes.map((n) => (
              <NoteCard note={n} items={itemsByNote.get(n.id)} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/** 「今度」「近いうち」などで日付が決まらないメモに、候補を出す */
function VagueCard({ note }: { note: Note }) {
  const pick = async (when: string | null) => {
    if (when === null) {
      await db.notes.update(note.id, { vague: null });
      return;
    }
    await updateNoteText(note.id, `${note.rawText} ${when}`);
    const items = await db.items.where('noteId').equals(note.id).toArray();
    const it = items.find((i) => i.date);
    if (it) {
      if (it.status === 'suggested') await updateItem(it.id, { status: 'active', acknowledged: true });
      toast(`「${it.title}」を ${itemWhen({ ...it, status: 'active' })} に設定しました`);
    } else {
      toast('日時を設定しました');
    }
  };
  return (
    <div class="vague-card">
      <div class="item-title" onClick={() => go(`note/${note.id}`)}>
        {note.title}
      </div>
      <div class="item-hint">「{note.vague}」っていつ頃？</div>
      <div class="chips">
        {['明日', '週末', '来週月曜', '来月'].map((w) => (
          <button class="chip" onClick={() => pick(w)}>
            {w}
          </button>
        ))}
        <button class="chip ghost" onClick={() => pick(null)}>
          決めない
        </button>
      </div>
    </div>
  );
}
