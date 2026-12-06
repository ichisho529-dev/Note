import { useEffect, useRef, useState } from 'preact/hooks';
import { db, type Item, type Page } from '../db';
import { KIND_LABEL } from '../pipeline/extract';
import { parseQuery, search } from '../search';
import { Empty, PageCard, PageHead, Section } from './components';
import { useLive } from './hooks';
import { IconSearch } from './icons';

const EXAMPLES = ['先月の田中さん', '去年の夏 カフェ', '今週', 'ジム', '買い物'];

export function SearchPage() {
  const [q, setQ] = useState(() => sessionStorage.getItem('form.q') ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  useEffect(() => sessionStorage.setItem('form.q', q), [q]);

  const pages = useLive(() => db.pages.toArray(), [], [] as Page[]);
  const items = useLive(() => db.items.toArray(), [], [] as Item[]);
  const hits = q.trim() ? search(pages, items, q) : [];
  const parsed = q.trim() ? parseQuery(q) : null;

  return (
    <div class="page">
      <PageHead back={{ label: 'Journal', to: '' }} title="さがす" />
      <div class="search-box">
        <IconSearch size={18} />
        <input ref={ref} type="search" value={q} placeholder="ことばや時期で探す" onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      {parsed && (parsed.periodLabel || parsed.category) && (
        <div class="chips understood">
          {parsed.periodLabel && <span class="chip static">期間: {parsed.periodLabel}</span>}
          {parsed.category && parsed.category in KIND_LABEL && <span class="chip static">{KIND_LABEL[parsed.category as keyof typeof KIND_LABEL]}</span>}
          {parsed.terms.map((t) => (
            <span class="chip static">「{t}」</span>
          ))}
        </div>
      )}
      {!q.trim() ? (
        <Section title="たとえば">
          <div class="chips">
            {EXAMPLES.map((e) => (
              <button class="chip" onClick={() => setQ(e)}>
                {e}
              </button>
            ))}
          </div>
        </Section>
      ) : (
        <Section title="見つかったページ" count={hits.length}>
          {hits.length ? (
            <div class="day-list">
              {hits.map((h) => (
                <PageCard page={h.page} snippet={h.snippet} />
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
