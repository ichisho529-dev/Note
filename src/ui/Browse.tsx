import { db, type Item, type Note } from '../db';
import { CATEGORY_ICON, CATEGORY_LABEL, type Category } from '../pipeline/dictionary';
import { Empty, NoteCard, Section } from './components';
import { go, useLive } from './hooks';

const ORDER: Category[] = ['event', 'task', 'shopping', 'idea', 'journal', 'money', 'reference', 'other'];

export function Browse({ route, embedded = false }: { route: string[]; embedded?: boolean }) {
  const notes = useLive(() => db.notes.orderBy('createdAt').reverse().toArray(), [], [] as Note[]);
  const items = useLive(() => db.items.toArray(), [], [] as Item[]);
  const itemsByNote = new Map<string, Item[]>();
  for (const i of items) itemsByNote.set(i.noteId, [...(itemsByNote.get(i.noteId) ?? []), i]);

  const [kind, value] = [route[1], route[2]];
  if (kind && value) {
    const filtered = notes.filter((n) =>
      kind === 'category' ? n.category === value : kind === 'tag' ? n.tags.includes(value) : kind === 'person' ? n.people.includes(value) : n.pinned,
    );
    const title =
      kind === 'category' ? `${CATEGORY_ICON[value as Category]} ${CATEGORY_LABEL[value as Category]}` : kind === 'tag' ? `#${value}` : kind === 'person' ? `👤 ${value}` : '📌 ピン留め';
    return (
      <div class="page">
        <button class="back" onClick={() => go('search')}>‹ さがす</button>
        <Section title={title} count={filtered.length}>
          {filtered.length ? (
            <div class="note-list">
              {filtered.map((n) => (
                <NoteCard note={n} items={itemsByNote.get(n.id)} />
              ))}
            </div>
          ) : (
            <Empty>メモはありません</Empty>
          )}
        </Section>
      </div>
    );
  }

  const count = (c: Category) => notes.filter((n) => n.category === c).length;
  const tagCounts = new Map<string, number>();
  const personCounts = new Map<string, number>();
  for (const n of notes) {
    n.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1));
    n.people.forEach((p) => personCounts.set(p, (personCounts.get(p) ?? 0) + 1));
  }
  const pinned = notes.filter((n) => n.pinned).length;

  return (
    <div class={embedded ? '' : 'page'}>
      <Section title="種類">
        <div class="cat-grid">
          {ORDER.map((c) => (
            <button class="cat-tile" onClick={() => go(`browse/category/${c}`)}>
              <span class="cat-icon">{CATEGORY_ICON[c]}</span>
              <span class="cat-label">{CATEGORY_LABEL[c]}</span>
              <span class="cat-count">{count(c)}</span>
            </button>
          ))}
          {pinned > 0 && (
            <button class="cat-tile" onClick={() => go('browse/pinned/all')}>
              <span class="cat-icon">📌</span>
              <span class="cat-label">ピン留め</span>
              <span class="cat-count">{pinned}</span>
            </button>
          )}
        </div>
      </Section>

      <Section title="タグ">
        {tagCounts.size ? (
          <div class="chips">
            {[...tagCounts].sort((a, b) => b[1] - a[1]).map(([t, c]) => (
              <button class="chip" onClick={() => go(`browse/tag/${encodeURIComponent(t)}`)}>
                #{t} <span class="chip-count">{c}</span>
              </button>
            ))}
          </div>
        ) : (
          <Empty>タグは自動で付きます</Empty>
        )}
      </Section>

      <Section title="人">
        {personCounts.size ? (
          <div class="chips">
            {[...personCounts].sort((a, b) => b[1] - a[1]).map(([p, c]) => (
              <button class="chip" onClick={() => go(`browse/person/${encodeURIComponent(p)}`)}>
                👤 {p} <span class="chip-count">{c}</span>
              </button>
            ))}
          </div>
        ) : (
          <Empty>「〇〇さん」と書くと自動でまとまります</Empty>
        )}
      </Section>
    </div>
  );
}
