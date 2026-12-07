// その日のページを「予定・やること／買い物／目標・習慣・アイデア／できごと・メモ」に分けて見せる。
// 表示だけで、文章や予定は変えない（候補の登録は確認画面で）。

import type { Candidate, GrowthKind } from './pipeline/extract';
import { growthOfText, splitSentences } from './pipeline/extract';

export type SectionKey = 'plan' | 'shopping' | 'growth' | 'note';
export const SECTION_LABEL: Record<SectionKey, string> = {
  plan: '予定・やること',
  shopping: '買い物',
  growth: '目標・習慣・アイデア',
  note: 'できごと・メモ',
};

export interface Line {
  text: string;
  candidate?: Candidate & { key: string };
}

export interface Organized {
  themes: GrowthKind[];
  sections: Array<{ key: SectionKey; lines: Line[] }>;
}

const sectionOf = (c: Candidate): SectionKey =>
  c.kind === 'event' || c.kind === 'task' ? 'plan' : c.kind === 'shopping' ? 'shopping' : 'growth';

export function organizeText(text: string, candidates: Array<Candidate & { key: string }>): Organized {
  const used = new Set(candidates.map((c) => c.sentence));
  const sections: Record<SectionKey, Line[]> = { plan: [], shopping: [], growth: [], note: [] };
  for (const c of candidates) sections[sectionOf(c)].push({ text: c.title, candidate: c });
  for (const s of splitSentences(text)) if (!used.has(s)) sections.note.push({ text: s });
  return {
    themes: growthOfText(text),
    sections: (Object.keys(SECTION_LABEL) as SectionKey[]).filter((k) => sections[k].length).map((k) => ({ key: k, lines: sections[k] })),
  };
}
