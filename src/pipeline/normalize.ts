// 入力テキストの正規化。全角英数→半角、波ダッシュ統一、漢数字(日時まわり)→算用数字。

const KANJI_DIGITS: Record<string, number> = {
  〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

/** 「十五」「二十三」「三」などを数値に（99まで） */
export function kanjiToNumber(s: string): number | null {
  if (!/^[〇零一二三四五六七八九十]+$/.test(s)) return null;
  if (!s.includes('十')) {
    let n = 0;
    for (const ch of s) n = n * 10 + KANJI_DIGITS[ch];
    return n;
  }
  const [tens, ones] = s.split('十');
  if (s.split('十').length > 2) return null;
  const t = tens === '' ? 1 : KANJI_DIGITS[tens] ?? NaN;
  const o = ones === '' ? 0 : KANJI_DIGITS[ones] ?? NaN;
  const n = t * 10 + o;
  return Number.isNaN(n) ? null : n;
}

const K = '[〇零一二三四五六七八九十]+';

/** 日時表現の近くにある漢数字だけを算用数字にする（「一日中」「三日坊主」などは触らない） */
function convertKanjiNumbers(s: string): string {
  const rep = (m: string, num: string, rest: string) => {
    const n = kanjiToNumber(num);
    return n === null ? m : `${n}${rest}`;
  };
  return s
    .replace(new RegExp(`(${K})(時|分|日後|週間後|[かヶカケ箇]?月後|年後)`, 'g'), rep)
    .replace(new RegExp(`(${K})(月)(?=[0-9〇零一二三四五六七八九十]+日)`, 'g'), rep)
    .replace(new RegExp(`(?<=[0-9]月)(${K})(日)`, 'g'), rep);
}

export function normalize(input: string): string {
  return convertKanjiNumbers(
    input
      .normalize('NFKC')
      .replace(/[〜～]/g, '~')
      .replace(/\r\n?/g, '\n'),
  ).trim();
}

/** 検索用: 小文字化・カタカナ→ひらがな */
export function normalizeForSearch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}
