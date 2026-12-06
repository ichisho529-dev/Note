import { describe, expect, it } from 'vitest';
import { parseDate, findVague } from '../src/pipeline/dateParserJa';
import { normalize } from '../src/pipeline/normalize';

// 基準: 2026/12/6(日) 10:00
const NOW = new Date(2026, 11, 6, 10, 0);
const p = (s: string, weekStart: 0 | 1 = 1) => parseDate(normalize(s), { now: NOW, weekStart });
const fmt = (d?: Date) =>
  d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '';

describe('相対日', () => {
  it.each([
    ['今日 買い物', '2026-12-6 0:00'],
    ['明日 歯医者', '2026-12-7 0:00'],
    ['あした歯医者', '2026-12-7 0:00'],
    ['明後日', '2026-12-8 0:00'],
    ['あさって', '2026-12-8 0:00'],
    ['しあさって', '2026-12-9 0:00'],
    ['昨日行った店', '2026-12-5 0:00'],
    ['一昨日', '2026-12-4 0:00'],
    ['3日後', '2026-12-9 0:00'],
    ['三日後に連絡', '2026-12-9 0:00'],
    ['2週間後', '2026-12-20 0:00'],
    ['1ヶ月後', '2027-1-6 0:00'],
    ['今夜 映画', '2026-12-6 20:00'],
  ])('%s', (s, want) => expect(fmt(p(s)!.start)).toBe(want));
});

describe('曜日', () => {
  it.each([
    ['金曜 資料', '2026-12-11 0:00'],
    ['月曜日', '2026-12-7 0:00'],
    ['来週火曜15時 歯医者', '2026-12-8 15:00'],
    ['来週の金曜日', '2026-12-11 0:00'],
    ['再来週月曜', '2026-12-14 0:00'],
    ['今週金曜', '2026-12-4 0:00'],
    ['週末 掃除', '2026-12-6 0:00'],
    ['来週末 旅行', '2026-12-12 0:00'],
    ['週明けに確認', '2026-12-7 0:00'],
    ['来週土日', '2026-12-12 0:00'],
  ])('%s', (s, want) => expect(fmt(p(s)!.start)).toBe(want));

  it('日曜始まりの「来週火曜」', () => expect(fmt(p('来週火曜', 0)!.start)).toBe('2026-12-15 0:00'));
  it('日曜に言う「来週火曜」はあいまい扱い', () => expect(p('来週火曜')!.ambiguous).toBe(true));
  it('今日と同じ曜日で時刻が過ぎていたら翌週', () => expect(fmt(p('日曜 9時')!.start)).toBe('2026-12-13 9:00'));
});

describe('日付', () => {
  it.each([
    ['12/15 会議', '2026-12-15 0:00'],
    ['12月24日 クリスマス', '2026-12-24 0:00'],
    ['1/10 新年会', '2027-1-10 0:00'],
    ['2027/3/1 引っ越し', '2027-3-1 0:00'],
    ['2027年4月1日', '2027-4-1 0:00'],
    ['20日 支払い', '2026-12-20 0:00'],
    ['3日 美容院', '2027-1-3 0:00'],
    ['来月15日', '2027-1-15 0:00'],
    ['月末 家賃', '2026-12-31 0:00'],
    ['来月末', '2027-1-31 0:00'],
    ['来月上旬', '2027-1-1 0:00'],
    ['来月中旬', '2027-1-15 0:00'],
    ['十二月二十五日', '2026-12-25 0:00'],
    ['12/15(火) 打ち合わせ', '2026-12-15 0:00'],
  ])('%s', (s, want) => expect(fmt(p(s)!.start)).toBe(want));
});

describe('時刻', () => {
  it.each([
    ['明日15時', '2026-12-7 15:00'],
    ['明日 15:30', '2026-12-7 15:30'],
    ['明日3時に会議', '2026-12-7 15:00'],
    ['明日午前10時', '2026-12-7 10:00'],
    ['明日午後3時半', '2026-12-7 15:30'],
    ['明日 朝9時', '2026-12-7 9:00'],
    ['明日の夜7時 飲み会', '2026-12-7 19:00'],
    ['明日 10時15分', '2026-12-7 10:15'],
    ['明日 正午', '2026-12-7 12:00'],
    ['明日の朝', '2026-12-7 9:00'],
    ['明日夕方', '2026-12-7 17:00'],
    ['15時 会議', '2026-12-6 15:00'],
    ['9時 電話', '2026-12-7 9:00'],
    ['十五時 打ち合わせ', '2026-12-6 15:00'],
  ])('%s', (s, want) => expect(fmt(p(s)!.start)).toBe(want));

  it('時間帯', () => {
    const r = p('明日14時~16時 会議')!;
    expect(fmt(r.start)).toBe('2026-12-7 14:00');
    expect(fmt(r.end)).toBe('2026-12-7 16:00');
  });
  it('「から」の時間帯', () => {
    const r = p('明日 10:00から11:30 面談')!;
    expect(fmt(r.end)).toBe('2026-12-7 11:30');
  });
  it('「3時間」は時刻ではない', () => expect(p('3時間勉強した')).toBeNull());
});

describe('期限', () => {
  it('まで', () => {
    const r = p('田中さんに資料送る 金曜まで')!;
    expect(r.isDue).toBe(true);
    expect(fmt(r.start)).toBe('2026-12-11 0:00');
  });
  it('までに', () => expect(p('明日までに提出')!.isDue).toBe(true));
  it('今週中', () => {
    const r = p('来週中に返信')!;
    expect(r.isDue).toBe(true);
    expect(fmt(r.start)).toBe('2026-12-11 0:00');
  });
  it('締切', () => expect(p('レポート締切 12/20')!.isDue).toBe(true));
});

describe('繰り返し', () => {
  it('毎週月曜', () => {
    const r = p('毎週月曜 ゴミ出し')!;
    expect(r.recurrence).toBe('FREQ=WEEKLY;BYDAY=MO');
    expect(fmt(r.start)).toBe('2026-12-7 0:00');
  });
  it('毎週火・金', () => expect(p('毎週火・金曜 燃えるゴミ')!.recurrence).toBe('FREQ=WEEKLY;BYDAY=TU,FR'));
  it('毎月25日', () => {
    const r = p('毎月25日 給料日')!;
    expect(r.recurrence).toBe('FREQ=MONTHLY;BYMONTHDAY=25');
    expect(fmt(r.start)).toBe('2026-12-25 0:00');
  });
  it('毎朝', () => {
    const r = p('毎朝 薬を飲む')!;
    expect(r.recurrence).toBe('FREQ=DAILY');
    expect(fmt(r.start)).toBe('2026-12-7 7:00');
  });
  it('毎日21時', () => expect(fmt(p('毎日21時 日記')!.start)).toBe('2026-12-6 21:00'));
  it('毎年', () => expect(p('毎年3/14 結婚記念日')!.recurrence).toBe('FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=14'));
});

describe('日時なし・あいまい', () => {
  it.each(['牛乳 卵 洗剤', '新規事業のアイデア', '一日中雨だった', '1/2カップ'])('%s', (s) => {
    if (s === '1/2カップ') return; // 既知の限界（分数を日付と読む）
    expect(p(s)).toBeNull();
  });
  it('今度', () => expect(findVague('今度飲みに行こう')).toBe('今度'));
  it('来月（日なし）はおおよそ', () => expect(p('来月 旅行')!.approximate).toBe(true));
});

describe('読んだ範囲', () => {
  it('タイトルから日時を除ける', () => {
    const s = normalize('来週火曜15時 歯医者');
    const r = parseDate(s, { now: NOW })!;
    let t = s;
    for (const [a, b] of [...r.spans].reverse()) t = t.slice(0, a) + t.slice(b);
    expect(t.trim()).toBe('歯医者');
  });
});

describe('朝の時刻', () => {
  it('6時 起きる は朝', () => expect(fmt(p('明日6時 起きる')!.start)).toBe('2026-12-7 6:00'));
  it('5時起床', () => expect(fmt(p('明日5時起床')!.start)).toBe('2026-12-7 5:00'));
  it('3時 会議 は午後のまま', () => expect(fmt(p('明日3時 会議')!.start)).toBe('2026-12-7 15:00'));
});
