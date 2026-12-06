import { describe, expect, it } from 'vitest';
import { parseQuery, search } from '../src/search';
import type { Note } from '../src/db';

const NOW = new Date(2026, 11, 6, 10, 0);
const note = (id: string, rawText: string, createdAt: Date, extra: Partial<Note> = {}): Note => ({
  id, rawText, title: rawText, category: 'other', confidence: 0.5, tags: [], people: [], amounts: [], urls: [],
  vague: null, createdAt: +createdAt, updatedAt: +createdAt, pinned: false, userEdited: false, ...extra,
});

const notes = [
  note('1', '田中さんと新規事業の打ち合わせ', new Date(2026, 10, 12), { people: ['田中さん'], tags: ['仕事'], category: 'event' }),
  note('2', '駅前のカフェ、コーヒーが美味しかった', new Date(2025, 6, 20), { tags: ['食'], category: 'journal' }),
  note('3', '牛乳 卵', new Date(2026, 11, 5), { category: 'shopping' }),
  note('4', '田中さんに資料送る', new Date(2026, 11, 1), { people: ['田中さん'], category: 'task' }),
];

describe('検索', () => {
  it('条件の読み取り', () => {
    const q = parseQuery('先月の田中さん', NOW);
    expect(q.periodLabel).toBe('先月');
    expect(q.terms).toEqual(['田中さん']);
  });
  it('先月の田中さん', () => expect(search(notes, [], '先月の田中さん', NOW).map((h) => h.note.id)).toEqual(['1']));
  it('田中さん（期間なし）', () => expect(search(notes, [], '田中さん', NOW).map((h) => h.note.id).sort()).toEqual(['1', '4']));
  it('去年の夏のカフェ', () => expect(search(notes, [], '去年の夏 カフェ', NOW).map((h) => h.note.id)).toEqual(['2']));
  it('カタカナ・ひらがなの違いを吸収', () => expect(search(notes, [], 'かふぇ', NOW).map((h) => h.note.id)).toEqual(['2']));
  it('分類で絞り込み', () => expect(search(notes, [], '買い物', NOW).map((h) => h.note.id)).toEqual(['3']));
  it('タグ', () => expect(search(notes, [], '仕事', NOW).map((h) => h.note.id)).toEqual(['1']));
});
