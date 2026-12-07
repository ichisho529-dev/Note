// Growth（最小版）: 最近4週間のジャーナルに何について書いたか と、承認した目標・習慣・アイデア。
// 習慣の記録やグラフは Phase 2 で追加する。

import { db, dayFromId, dayId, type Item, type Page } from '../db';
import { addDays, startOfDay } from '../pipeline/dateParserJa';
import { GROWTH_LABEL, growthOfText, type GrowthKind } from '../pipeline/extract';
import { Empty, ItemRow, PageHead, Section } from './components';
import { WD } from './format';
import { useLive, useSettings, useToday } from './hooks';

const G: GrowthKind[] = ['fitness', 'learning', 'finance', 'lifestyle'];
const G_SUB: Record<GrowthKind, string> = { fitness: 'トレーニング・からだ', learning: '研究・勉強・読書', finance: '支出・貯金', lifestyle: '睡眠・食事・家事' };

export function Growth() {
  const now = useToday();
  const { weekStart } = useSettings();
  // カレンダーと同じ並び: 今週を最後の行にして4週間（週の始まりは設定に合わせる）
  const today = startOfDay(now);
  const first = addDays(today, -((today.getDay() - weekStart + 7) % 7) - 21);
  const from = dayId(first);
  const pages = useLive(() => db.pages.where('id').aboveOrEqual(from).toArray(), [from], [] as Page[]);
  const items = useLive(() => db.items.where('kind').anyOf('goal', 'habit', 'idea').toArray(), [], [] as Item[]);
  const written = pages.filter((p) => p.text.trim());
  const counts = Object.fromEntries(G.map((g) => [g, 0])) as Record<GrowthKind, number>;
  for (const p of written) for (const g of growthOfText(p.text)) counts[g]++;
  const max = Math.max(1, ...Object.values(counts));
  const live = items.filter((i) => i.status !== 'dismissed');
  const of = (k: Item['kind']) => live.filter((i) => i.kind === k).sort((a, b) => b.createdAt - a.createdAt);

  const days = [...Array(28)].map((_, i) => addDays(first, i));
  const wrote = new Set(written.map((p) => p.id));
  const todayId = dayId(today);

  return (
    <div class="page">
      <PageHead eyebrow="最近4週間" title="成長" />

      <Section title="書いた日">
        <div class="cal">
          {[...Array(7)].map((_, i) => (
            <span class="cal-wd">{WD[(weekStart + i) % 7]}</span>
          ))}
          {days.map((d) => {
            const id = dayId(d);
            const future = id > todayId;
            return (
              <span class={`dot ${wrote.has(id) ? 'on' : ''} ${id === todayId ? 'today' : ''} ${future ? 'future' : ''}`} aria-label={`${d.getMonth() + 1}月${d.getDate()}日${wrote.has(id) ? ' 書いた' : ''}`}>
                {!future && <span class="dot-day">{d.getDate() === 1 || id === from ? `${d.getMonth() + 1}/${d.getDate()}` : d.getDate()}</span>}
              </span>
            );
          })}
        </div>
        <p class="help">この4週間で {written.length} 日書きました</p>
      </Section>

      <Section title="書いたテーマ">
        <div class="bars">
          {G.map((g) => (
            <div class="bar-row">
              <span class="bar-label">
                {GROWTH_LABEL[g]}
                <small>{G_SUB[g]}</small>
              </span>
              <span class="bar">
                <span class="bar-fill" style={{ width: `${(counts[g] / max) * 100}%` }} />
              </span>
              <span class="bar-num">{counts[g]}日</span>
            </div>
          ))}
        </div>
      </Section>

      {(['goal', 'habit', 'idea'] as const).map((k) => (
        <Section title={{ goal: '目標', habit: '習慣', idea: 'アイデア' }[k]} count={of(k).length}>
          {of(k).length ? of(k).map((i) => <ItemRow item={i} />) : <Empty>{{ goal: 'ジャーナルの確認画面で「目標」として承認するとここに並びます', habit: '「毎朝ストレッチする」などを習慣として承認するとここに並びます', idea: '「いつか〜したい」はアイデアとしてここに残せます' }[k]}</Empty>}
        </Section>
      ))}
    </div>
  );
}
