import { describe, expect, it } from 'vitest';
import { notesToPages, type Note } from '../src/db';
import { streakOf } from '../src/ui/Profile';

const note = (id: string, rawText: string, t: Date): Note => ({ id, rawText, title: rawText, category: 'other', createdAt: +t, updatedAt: +t });

describe('旧メモ → 1日1ページ', () => {
  it('同じ日のメモを時刻順にまとめる', () => {
    const pages = notesToPages([
      note('b', '夜のメモ', new Date(2026, 11, 5, 21)),
      note('a', '朝のメモ', new Date(2026, 11, 5, 8)),
      note('c', '別の日', new Date(2026, 11, 6, 9)),
      note('d', '   ', new Date(2026, 11, 6, 10)),
    ]);
    expect(pages.map((p) => [p.id, p.text])).toEqual([
      ['2026-12-05', '朝のメモ\n\n夜のメモ'],
      ['2026-12-06', '別の日'],
    ]);
    expect(pages[0].createdAt).toBe(+new Date(2026, 11, 5, 8));
    expect(pages[0].updatedAt).toBe(+new Date(2026, 11, 5, 21));
  });
});

describe('連続日数', () => {
  const now = new Date(2026, 11, 6, 10);
  it('今日まで続いている', () => expect(streakOf(new Set(['2026-12-04', '2026-12-05', '2026-12-06']), now)).toBe(3));
  it('今日まだ書いていなくても昨日までを数える', () => expect(streakOf(new Set(['2026-12-04', '2026-12-05']), now)).toBe(2));
  it('途切れている', () => expect(streakOf(new Set(['2026-12-03']), now)).toBe(0));
});
