// Growth（最小版）: 最近30日のジャーナルに何について書いたか と、承認した目標・習慣・アイデア。
// 習慣の記録やグラフは Phase 2 で追加する。

import { db, dayFromId, dayId, type Item, type Page } from '../db';
import { addDays, startOfDay } from '../pipeline/dateParserJa';
import { GROWTH_LABEL, growthOfText, type GrowthKind } from '../pipeline/extract';
import { Empty, ItemRow, PageHead, Section } from './components';
import { useLive, useToday } from './hooks';

const G: GrowthKind[] = ['fitness', 'learning', 'finance', 'lifestyle'];
const G_JA: Record<GrowthKind, string> = { fitness: '運動・からだ', learning: '学び', finance: 'お金', lifestyle: '生活・睡眠' };

export function Growth() {
  const now = useToday();
  const from = dayId(addDays(startOfDay(now), -29));
  const pages = useLive(() => db.pages.where('id').aboveOrEqual(from).toArray(), [from], [] as Page[]);
  const items = useLive(() => db.items.where('kind').anyOf('goal', 'habit', 'idea').toArray(), [], [] as Item[]);
  const written = pages.filter((p) => p.text.trim());
  const counts = Object.fromEntries(G.map((g) => [g, 0])) as Record<GrowthKind, number>;
  for (const p of written) for (const g of growthOfText(p.text)) counts[g]++;
  const max = Math.max(1, ...Object.values(counts));
  const live = items.filter((i) => i.status !== 'dismissed');
  const of = (k: Item['kind']) => live.filter((i) => i.kind === k).sort((a, b) => b.createdAt - a.createdAt);

  // 最近14日の記録（書いた日に●）
  const days = [...Array(14)].map((_, i) => dayId(addDays(startOfDay(now), i - 13)));
  const wrote = new Set(written.map((p) => p.id));

  return (
    <div class="page">
      <PageHead eyebrow="最近30日" title="Growth" />

      <Section title="書いた日">
        <div class="dots" aria-label={`最近14日で ${days.filter((d) => wrote.has(d)).length} 日書きました`}>
          {days.map((d) => (
            <span class={`dot ${wrote.has(d) ? 'on' : ''}`} title={d}>
              <span class="dot-day">{dayFromId(d).getDate()}</span>
            </span>
          ))}
        </div>
        <p class="help">30日のうち {written.length} 日書きました</p>
      </Section>

      <Section title="書いたテーマ">
        <div class="bars">
          {G.map((g) => (
            <div class="bar-row">
              <span class="bar-label">
                {GROWTH_LABEL[g]}
                <small>{G_JA[g]}</small>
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
