import { useEffect, useState } from 'preact/hooks';
import { addManualItem, db, deleteNote, restoreNote, setCategory, setTags, togglePin, updateNoteText, type Item, type Note } from '../db';
import { CATEGORY_ICON, CATEGORY_LABEL, type Category } from '../pipeline/dictionary';
import { Empty, ItemRow, Section } from './components';
import { go, toast, useLive } from './hooks';

const back = () => (history.length > 1 ? history.back() : go(''));

const ORDER: Category[] = ['event', 'task', 'shopping', 'idea', 'journal', 'money', 'reference', 'other'];

export function NoteDetail({ id }: { id: string }) {
  const note = useLive(() => db.notes.get(id), [id], undefined as Note | undefined);
  const items = useLive(() => db.items.where('noteId').equals(id).toArray(), [id], [] as Item[]);
  const [text, setText] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');

  useEffect(() => setText(null), [id]);
  if (!note) return <div class="page"><Empty>メモが見つかりません</Empty></div>;

  const current = text ?? note.rawText;
  const saveText = async () => {
    if (text === null || text === note.rawText) return;
    await updateNoteText(id, text.trim() || note.rawText);
    setText(null);
    toast('保存して整理し直しました');
  };
  const changeCategory = async (c: Category) => {
    if (c === note.category) return;
    await saveText();
    await setCategory(id, c);
    const after = await db.items.where('noteId').equals(id).toArray();
    const has = after.some((i) => i.kind === c && i.status !== 'dismissed');
    toast(
      (c === 'event' || c === 'task') && !has
        ? `「${CATEGORY_LABEL[c]}」にしました。日時を書き足すと${CATEGORY_LABEL[c]}として登録します`
        : `「${CATEGORY_LABEL[c]}」にしました。次から似たメモはこう分類します`,
    );
  };
  const addTag = async () => {
    const t = newTag.trim().replace(/^#/, '');
    if (!t || note.tags.includes(t)) return;
    await setTags(id, [...note.tags, t]);
    setNewTag('');
  };
  const remove = async () => {
    const deleted = await deleteNote(id);
    back();
    if (deleted) toast('メモを削除しました', { label: '元に戻す', run: () => restoreNote(deleted) }, 8000);
  };

  const visibleItems = items.filter((i) => i.status !== 'dismissed');

  return (
    <div class="page">
      <div class="detail-top">
        <button class="back" onClick={() => back()}>‹ 戻る</button>
        <div class="detail-actions">
          <button class="btn small ghost" onClick={() => togglePin(id)}>{note.pinned ? '📌 外す' : '📌 ピン'}</button>
          <button class="btn small danger" onClick={remove}>削除</button>
        </div>
      </div>

      <textarea
        class="detail-text"
        value={current}
        onInput={(e) => setText(e.currentTarget.value)}
        onBlur={saveText}
        rows={Math.min(14, Math.max(4, current.split('\n').length + 1))}
      />
      {text !== null && text !== note.rawText && (
        <button class="btn primary" onClick={saveText}>保存して整理し直す</button>
      )}
      <div class="detail-created">
        {new Date(note.createdAt).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })} に記録
      </div>

      <Section title="分類（タップで直すと学習します）">
        <div class="chips">
          {ORDER.map((c) => (
            <button class={`chip ${note.category === c ? 'active' : ''}`} onClick={() => changeCategory(c)}>
              {CATEGORY_ICON[c]} {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      </Section>

      <Section title="タグ">
        <div class="chips">
          {note.tags.map((t) => (
            <button class="chip active" onClick={() => setTags(id, note.tags.filter((x) => x !== t))}>
              #{t} ×
            </button>
          ))}
          <span class="tag-add">
            <input value={newTag} placeholder="タグを追加" onInput={(e) => setNewTag(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()} />
            {newTag && <button class="btn small" onClick={addTag}>追加</button>}
          </span>
        </div>
        {note.people.length > 0 && (
          <div class="chips" style="margin-top:8px">
            {note.people.map((p) => (
              <a class="chip" href={`#/browse/person/${encodeURIComponent(p)}`}>👤 {p}</a>
            ))}
          </div>
        )}
      </Section>

      <Section title="このメモから生まれたもの">
        {visibleItems.length ? visibleItems.map((i) => <ItemRow item={i} showNoteLink={false} />) : <Empty>まだありません</Empty>}
        <div class="chips" style="margin-top:8px">
          <button class="chip ghost" onClick={() => addManualItem(id, 'task', note.title).then(() => toast('タスクに追加しました'))}>
            ＋ タスクにする
          </button>
          <button class="chip ghost" onClick={() => addManualItem(id, 'shopping', note.title).then(() => toast('買い物リストに追加しました'))}>
            ＋ 買い物リストへ
          </button>
        </div>
      </Section>

      {note.urls.length > 0 && (
        <Section title="リンク">
          {note.urls.map((u) => (
            <a class="url" href={u} target="_blank" rel="noopener noreferrer">{u}</a>
          ))}
        </Section>
      )}
    </div>
  );
}
