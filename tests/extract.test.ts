import { describe, expect, it } from 'vitest';
import { extract } from '../src/pipeline/extract';

// 基準: 2026/12/6(日) 10:00
const NOW = new Date(2026, 11, 6, 10, 0);
const x = (s: string) => extract(s, { now: NOW });
const day = (d?: Date) => (d ? `${d.getMonth() + 1}/${d.getDate()}` : '');

describe('マスタープロンプトの例文（受け入れテスト）', () => {
  const text = '今日は研究があまり進まなかった。明日は午前中に研究を2時間進めたい。夕方はジムに行って胸トレをする。帰りに牛乳を買うのを忘れないようにしたい。';
  const r = x(text);
  it('3件取り出す（振り返りの文は候補にしない）', () => expect(r.map((c) => c.title)).toEqual(['研究', '胸トレ（ジム）', '牛乳を買う']));
  it('研究: 明日・午前中・2時間・時刻は未定', () => {
    expect(r[0]).toMatchObject({ kind: 'event', durationMin: 120, growth: 'learning' });
    expect(day(r[0].date?.start)).toBe('12/7');
    expect(r[0].date?.hasTime).toBe(false);
    expect(r[0].date?.partOfDay).toBe('午前中');
    expect(r[0].issues.join()).toContain('開始時刻が決まっていません');
  });
  it('胸トレ: 明日・夕方（前の文から推定）', () => {
    expect(r[1]).toMatchObject({ kind: 'event', growth: 'fitness' });
    expect(day(r[1].date?.start)).toBe('12/7');
    expect(r[1].date?.partOfDay).toBe('夕方');
    expect(r[1].date?.inferred).toBe(true);
    expect(r[1].issues).toContain('日付は前の文から推定しました');
  });
  it('牛乳: 買い物・明日・帰り', () => {
    expect(r[2].kind).toBe('shopping');
    expect(day(r[2].date?.start)).toBe('12/7');
    expect(r[2].date?.partOfDay).toBe('帰り');
  });
});

describe('予定にしないもの', () => {
  it('いつか旅行に行きたい → アイデア', () => {
    const r = x('いつか旅行に行きたい');
    expect(r[0]?.kind).toBe('idea');
    expect(r[0]?.date).toBeUndefined();
  });
  it('来週金曜日に旅行に行く → 予定', () => {
    const r = x('来週金曜日に旅行に行く');
    expect(r[0]).toMatchObject({ kind: 'event', title: '旅行に行く' });
    expect(day(r[0].date?.start)).toBe('12/11');
  });
  it.each(['今日は楽しかった', '明日は雨らしい', '研究が全然進まなかった', 'なんだか疲れている'])('%s → なし', (s) => expect(x(s)).toEqual([]));
  it('時間帯を勝手に時刻にしない', () => expect(x('明日の夕方に買い物')[0]?.date?.hasTime).toBe(false));
});

describe('いろいろな書き方', () => {
  it('時刻つきの予定', () => {
    const r = x('12/8 15時に歯医者、ちょっと憂うつ');
    expect(r[0]).toMatchObject({ kind: 'event' });
    expect(r[0].date?.start.getHours()).toBe(15);
    expect(r[0].issues).toEqual([]);
  });
  it('期限つきタスク', () => {
    const r = x('田中さんに資料を送る 金曜まで');
    expect(r[0]).toMatchObject({ kind: 'task', title: '田中さんに資料を送る' });
  });
  it('習慣', () => expect(x('毎朝ストレッチを続けたい')[0]?.kind).toBe('habit'));
  it('目標', () => expect(x('3月までに5kg痩せたい')[0]?.kind).toBe('goal'));
  it('アイデア', () => expect(x('新しいアプリのアイデアを思いついた')[0]?.kind).toBe('idea'));
  it('繰り返しの予定', () => expect(x('毎週月曜 ゴミ出し')[0]?.date?.recurrence).toBe('FREQ=WEEKLY;BYDAY=MO'));
  it('「〜したい」の予定は確認をお願いする', () => {
    const r = x('明日15時に散歩したい');
    expect(r[0]?.issues.join()).toContain('予定にするか確認');
  });
  it('過去のページの予定は今日以降だけ', () => expect(x('昨日歯医者に行った')).toEqual([]));
});

describe('実際の書き方（e2e で見つけたもの）', () => {
  const now = new Date(2026, 11, 6, 21, 0);
  const text = '今日は研究室で一日作業。少し疲れた。\n明日は午前中に研究を2時間進める。夕方はジムに行って胸トレ。帰りに牛乳を買う。\nいつか京都に旅行に行きたい。';
  const cs = extract(text, { now });
  it('今日の出来事（体言止め）は候補にしない', () => expect(cs.some((c) => c.title.includes('研究室'))).toBe(false));
  it('「ジムに行って胸トレ」', () => expect(cs.find((c) => c.title.startsWith('胸トレ'))?.title).toBe('胸トレ（ジム）'));
  it('「いつか京都に旅行に行きたい」はアイデア', () => {
    const c = cs.find((x) => x.title.includes('京都'));
    expect(c?.kind).toBe('idea');
    expect(c?.title).toBe('京都に旅行');
    expect(c?.date).toBeUndefined();
  });
  it('今日でも「〜する」なら候補にする', () => expect(extract('今日は15時に歯医者に行く', { now: new Date(2026, 11, 6, 9) }).length).toBe(1));
  it('今日でも時刻なしで「行く」なら候補にする', () => expect(extract('今日は郵便局に行く', { now: new Date(2026, 11, 6, 9) })[0]?.title).toBe('郵便局に行く'));
});
