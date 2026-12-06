import { useEffect, useRef, useState } from 'preact/hooks';
import { db, type Item, type Note } from '../db';
import { CATEGORY_LABEL } from '../pipeline/dictionary';
import { parseQuery, search } from '../search';
import { Empty, NoteCard, Section } from './components';
import { useLive } from './hooks';
import { Browse } from './Browse';

const EXAMPLES = ['先月の田中さん', '去年の夏 カフェ', '今週の予定', '日記', 'アイデア'];

export function Search() {
  const [q, setQ] = useState(() => sessionStorage.getItem('magicnote.q') ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  useEffect(() => sessionStorage.setItem('magicnote.q', q), [q]);

  const notes = useLive(() => db.notes.toArray(), [], [] as Note[]);
  const items = useLive(() => db.items.toArray(), [], [] as Item[]);
  const hits = q.trim() ? search(notes, items, q) : [];
  const parsed = q.trim() ? parseQuery(q) : null;
  const itemsByNote = new Map<string, Item[]>();
  for (const i of items) itemsByNote.set(i.noteId, [...(itemsByNote.get(i.noteId) ?? []), i]);

  return (
    <div class="page">
      <div class="search-box">
        <span>🔍</span>
        <input
          ref={ref}
          type="search"
          value={q}
          placeholder="ことばで探す（例: 先月の田中さん）"
          onInput={(e) => setQ(e.currentTarget.value)}
        />
      </div>
      {parsed && (parsed.periodLabel || parsed.category) && (
        <div class="chips understood">
          <span class="understood-label">読み取った条件:</span>
          {parsed.periodLabel && <span class="chip static">🗓 {parsed.periodLabel}</span>}
          {parsed.category && <span class="chip static">{CATEGORY_LABEL[parsed.category]}</span>}
          {parsed.terms.map((t) => (
            <span class="chip static">「{t}」</span>
          ))}
        </div>
      )}
      {!q.trim() ? (
        <>
          <Section title="こんな探し方ができます">
            <div class="chips">
              {EXAMPLES.map((e) => (
                <button class="chip" onClick={() => setQ(e)}>
                  {e}
                </button>
              ))}
            </div>
          </Section>
          <Browse route={[]} embedded />
        </>
      ) : (
        <Section title="見つかったメモ" count={hits.length}>
          {hits.length ? (
            <div class="note-list">
              {hits.map((h) => (
                <NoteCard note={h.note} items={itemsByNote.get(h.note.id)} />
              ))}
            </div>
          ) : (
            <Empty>見つかりませんでした。言葉を短くしてみてください</Empty>
          )}
        </Section>
      )}
    </div>
  );
}
