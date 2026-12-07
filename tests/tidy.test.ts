import { describe, expect, it } from 'vitest';
import { tidyText } from '../src/pipeline/tidy';

describe('文章を整える', () => {
  it('1文ごとに改行する', () => expect(tidyText('今日は雨。カフェで論文を読んだ。楽しかった！')).toBe('今日は雨。\nカフェで論文を読んだ。\n楽しかった！'));
  it('段落は残し、余分な空行は1つに', () => expect(tidyText('朝。\n\n\n\n夜。')).toBe('朝。\n\n夜。'));
  it('空白と重なった句読点', () => expect(tidyText('  明日は研究。。  \n　ジム、、行く ')).toBe('明日は研究。\nジム、行く'));
  it('全角英数字を半角に（カタカナはそのまま）', () => expect(tidyText('ＡＢＣを２時間。テスト')).toBe('ABCを2時間。\nテスト'));
  it('かぎかっこの中では分けない', () => expect(tidyText('「行こう。」と言った。')).toBe('「行こう。」と言った。'));
  it('箇条書きの頭をそろえる', () => expect(tidyText('- 牛乳\n* 卵\n• パン')).toBe('・牛乳\n・卵\n・パン'));
  it('言葉は変えない', () => {
    const s = '明日は午前中に研究を2時間進める。夕方はジムに行って胸トレ。';
    expect(tidyText(s).replace(/\n/g, '')).toBe(s);
  });
});
