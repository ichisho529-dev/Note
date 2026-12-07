import { describe, expect, it } from 'vitest';
import { organizeText } from '../src/organize';
import { candidateKey, extract } from '../src/pipeline/extract';

describe('ページを分けて見せる', () => {
  it('候補と、それ以外の文に分ける', () => {
    const text = '今日は研究室で一日作業。少し疲れた。\n明日は午前中に研究を2時間進める。夕方はジムに行って胸トレ。帰りに牛乳を買う。\nいつか京都に旅行に行きたい。';
    const cs = extract(text, { now: new Date(2026, 11, 6, 21) }).map((c) => ({ ...c, key: candidateKey('p', c) }));
    const o = organizeText(text, cs);
    const get = (k: string) => o.sections.find((s) => s.key === k)?.lines.map((l) => l.text);
    expect(get('plan')).toEqual(['研究', '胸トレ（ジム）']);
    expect(get('shopping')).toEqual(['牛乳を買う']);
    expect(get('growth')).toEqual(['京都に旅行']);
    expect(get('note')).toEqual(['今日は研究室で一日作業', '少し疲れた']);
    expect(o.themes).toContain('learning');
    expect(o.themes).toContain('fitness');
  });
});
