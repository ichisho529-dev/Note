import { describe, expect, it } from 'vitest';
import { parseQuery, search, snippetOf } from '../src/search';
import type { Item, Page } from '../src/db';

const NOW = new Date(2026, 11, 6, 10, 0);
const page = (id: string, text: string): Page => ({ id, text, createdAt: 0, updatedAt: 0 });
const pages = [
  page('2026-11-12', '午後は田中さんと新規事業の打ち合わせ。手応えあり。'),
  page('2025-07-20', '駅前のカフェ、コーヒーが美味しかった'),
  page('2026-12-05', '帰りに牛乳と卵を買う'),
  page('2026-12-01', '田中さんに資料送る'),
];
const items = [{ id: 'a', noteId: '2026-12-05', kind: 'shopping', title: '牛乳を買う', status: 'active' } as Item];

describe('検索', () => {
  it('条件の読み取り', () => {
    const q = parseQuery('先月の田中さん', NOW);
    expect(q.periodLabel).toBe('先月');
    expect(q.terms).toEqual(['田中さん']);
  });
  it('先月の田中さん', () => expect(search(pages, [], '先月の田中さん', NOW).map((h) => h.page.id)).toEqual(['2026-11-12']));
  it('田中さん（期間なし）', () => expect(search(pages, [], '田中さん', NOW).map((h) => h.page.id).sort()).toEqual(['2026-11-12', '2026-12-01']));
  it('去年の夏のカフェ', () => expect(search(pages, [], '去年の夏 カフェ', NOW).map((h) => h.page.id)).toEqual(['2025-07-20']));
  it('カタカナ・ひらがなの違いを吸収', () => expect(search(pages, [], 'かふぇ', NOW).map((h) => h.page.id)).toEqual(['2025-07-20']));
  it('種類で絞り込み（承認した買い物があるページ）', () => expect(search(pages, items, '買い物', NOW).map((h) => h.page.id)).toEqual(['2026-12-05']));
  it('抜き出し', () => expect(snippetOf('あいうえお'.repeat(10) + '田中さん', ['田中さん'], 20)).toContain('田中さん'));
});
