// 書いた文章を読みやすく整える（端末内・ルールのみ）。言葉そのものは変えない。
//  - 1文ごとに改行（「。」「！」「？」のあと）
//  - 段落の区切り（空行）は残す。3行以上の空行は1行に
//  - 行頭・行末の余分な空白を取る
//  - 「。。」→「。」、「、、」→「、」
//  - 全角英数字を半角に（カタカナや記号はそのまま）
//  - 箇条書きの頭（・ - * •）を「・」にそろえる

const toHalf = (s: string) => s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

export function tidyText(text: string): string {
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  const out = paragraphs
    .map((para) =>
      para
        .split('\n')
        .map((line) => {
          let l = toHalf(line).replace(/^[\s　]+|[\s　]+$/g, '');
          l = l.replace(/^[-*•・]\s*/, '・');
          l = l.replace(/。{2,}/g, '。').replace(/、{2,}/g, '、');
          // 1文ごとに改行（括弧の中や、文の終わりの記号が続く場合は分けない）
          return l.replace(/([。！？!?]+)(?![」』）)!?！？。]|$)\s*/g, '$1\n').replace(/\n+$/, '');
        })
        .join('\n')
        .split('\n')
        .map((l) => l.replace(/^[\s　]+/, ''))
        .filter((l) => l !== '')
        .join('\n'),
    )
    .filter((p) => p.trim());
  return out.join('\n\n');
}
