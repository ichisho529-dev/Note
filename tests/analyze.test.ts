import { describe, expect, it } from 'vitest';
import { analyze } from '../src/pipeline/analyze';

const NOW = new Date(2026, 11, 6, 10, 0);
const a = (s: string) => analyze(s, { now: NOW });

describe('分類', () => {
  it.each([
    ['来週火曜15時 歯医者', 'event'],
    ['明日 14時 打ち合わせ', 'event'],
    ['田中さんに資料送る 金曜まで', 'task'],
    ['牛乳 卵 洗剤', 'shopping'],
    ['トイレットペーパー買う', 'shopping'],
    ['新規事業のアイデア: 地域の空き家を使ったシェアオフィス', 'idea'],
    ['今日はカフェで本を読んだ。楽しかった', 'journal'],
    ['ランチ代 1,200円 立替', 'money'],
    ['カレーのレシピ https://example.com/curry', 'reference'],
    ['毎週月曜 ゴミ出し', 'event'],
    ['確定申告の書類を準備する', 'task'],
  ])('%s → %s', (s, want) => expect(a(s).category).toBe(want));
});

describe('抽出', () => {
  it('人物', () => expect(a('田中さんに資料送る 金曜まで').people).toEqual(['田中さん']));
  it('金額', () => expect(a('飲み会 3千円 と 1.5万円').amounts).toEqual([3000, 15000]));
  it('タグ', () => expect(a('来週火曜15時 歯医者').tags).toContain('健康'));
  it('タイトルから日時を除く', () => expect(a('来週火曜15時 歯医者').title).toBe('歯医者'));
  it('期限付きタスクのタイトル', () => expect(a('田中さんに資料送る 金曜まで').title).toBe('田中さんに資料送る'));
});

describe('やること', () => {
  it('予定 + 通知', () => {
    const it0 = a('来週火曜15時 歯医者').items[0];
    expect(it0.kind).toBe('event');
    expect(it0.start?.getDate()).toBe(8);
    // 前日20時(=19時間前) と 1時間前
    expect(it0.alarms).toEqual([19 * 60, 60]);
  });
  it('会議は15分前', () => expect(a('明日 14時 会議').items[0].alarms).toEqual([15]));
  it('期限付きタスク', () => {
    const t = a('田中さんに資料送る 金曜まで').items[0];
    expect(t.kind).toBe('task');
    expect(t.due?.getDate()).toBe(11);
  });
  it('買い物は品目ごと', () => expect(a('牛乳 卵 洗剤').items.map((i) => i.title)).toEqual(['牛乳', '卵', '洗剤']));
  it('アイデアは何も作らない', () => expect(a('新規事業のアイデア').items).toEqual([]));
  it('学習した単語', () => {
    const r = analyze('〇〇整骨院 18時', { now: NOW, learned: [{ word: '整骨院', category: 'event', tag: '健康' }] });
    expect(r.category).toBe('event');
    expect(r.tags).toContain('健康');
  });
});

describe('日記の中の予定', () => {
  it('文章の中から予定を拾う', () => {
    const r = a('来週火曜15時に歯医者、ちょっと憂うつ。');
    expect(r.items[0]?.kind).toBe('event');
    expect(r.items[0]?.title).toBe('歯医者');
  });
  it('日記 + 明日の会議', () => {
    const r = a('今日はカフェで本を読んだ。楽しかった。明日10時に会議があるから早く寝る');
    expect(r.category).toBe('journal');
    expect(r.items[0]?.kind).toBe('event');
    expect(r.items[0]?.title).toBe('会議');
    expect(r.items[0]?.start?.getHours()).toBe(10);
  });
  it('「今日は楽しかった」は予定にしない', () => expect(a('今日は楽しかった').items).toEqual([]));
  it('「明日は雨らしい」は予定にしない', () => expect(a('明日は雨らしい').items).toEqual([]));
  it('日記の中の期限', () => {
    const r = a('疲れたけど、レポートを金曜までに出さないと');
    expect(r.items[0]?.kind).toBe('task');
  });
  it('起きる', () => expect(a('明日6時 起きる').items[0]?.title).toBe('起きる'));
});
