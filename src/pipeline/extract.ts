// FORM の解析エンジン v2（端末内・ルールベース・0円）
//
// ジャーナル1ページの文章から、予定・タスク・買い物・目標・習慣・アイデアの「候補」を取り出す。
// ルール:
//  - 勝手に補完しない: 「夕方」「帰りに」は時刻にしない（時間帯として記録し、確認画面で選んでもらう）
//  - 推定したことは明示する: 前の文の「明日」を引き継いだら inferred = true
//  - 「いつか〜したい」は予定にしない（アイデア/目標）
//  - 過去のこと・気持ちは候補にしない（ジャーナルとして残るだけ）

import { normalize } from './normalize';
import { addDays, parseDate, startOfDay, type WeekStart } from './dateParserJa';

export type CandidateKind = 'event' | 'task' | 'shopping' | 'goal' | 'habit' | 'idea';
export type GrowthKind = 'fitness' | 'learning' | 'finance' | 'lifestyle';
export type Modality = 'certain' | 'wish' | 'maybe';

export interface CandidateDate {
  start: Date;
  end?: Date;
  hasTime: boolean;
  isDue: boolean;
  recurrence?: string;
  approximate: boolean;
  ambiguous: boolean;
  inferred: boolean; // 前の文から引き継いだ
  partOfDay?: string; // 午前中・夕方・帰り など
}

export interface Candidate {
  kind: CandidateKind;
  title: string;
  sentence: string;
  date?: CandidateDate;
  durationMin?: number;
  modality: Modality;
  growth?: GrowthKind;
  issues: string[]; // 確認してほしい点
}

export interface ExtractOptions {
  /** 「明日」などを数える基準（そのページの日付） */
  now?: Date;
  /** これより前の予定は候補にしない（実際の今日）。省略時は now */
  today?: Date;
  weekStart?: WeekStart;
}

export const KIND_LABEL: Record<CandidateKind, string> = {
  event: '予定',
  task: 'タスク',
  shopping: '買い物',
  goal: '目標',
  habit: '習慣',
  idea: 'アイデア',
};

export const GROWTH_LABEL: Record<GrowthKind, string> = {
  fitness: 'Fitness',
  learning: 'Learning',
  finance: 'Finance',
  lifestyle: 'Lifestyle',
};

export const GROWTH_WORDS: Record<GrowthKind, RegExp> = {
  fitness: /筋トレ|胸トレ|背中トレ|脚トレ|腕トレ|ジム|ランニング|ジョギング|走る|走った|ウォーキング|ストレッチ|ヨガ|プロテイン|体重|腹筋|スクワット|ベンチプレス|トレーニング|運動|ダイエット|痩せ/,
  learning: /研究|勉強|論文|読書|本を読|英語|資格|講義|授業|課題|学習|プログラミング|レポート|ゼミ|試験|テスト勉強|単語/,
  finance: /\d[\d,]*\s*(万|千)?円|支出|貯金|家計|投資|給料|節約|出費|予算|口座|積立/,
  lifestyle: /睡眠|寝る|寝た|寝たい|起きる|起きた|起床|早起き|朝活|自炊|食事|掃除|片付け|散歩|生活|スマホ|休息|お風呂|瞑想/,
};

const PART_OF_DAY = /午前中|午前|午後|朝イチ|朝一|朝食後|朝|昼休み|昼過ぎ|昼|夕方|夕食後|夜中|深夜|夜|晩|寝る前|帰宅後|帰りに|帰り|仕事終わり|仕事の後|放課後/g;
const MAYBE = /いつか|そのうち|かもしれない|かも|かな|できれば|機会があれば|いずれ|気が向いたら/;
const WISH = /たい|たいな|ほしい|欲しい|つもり|予定にしたい/;
const FUTURE_END = /([うくすつぬふむるぐぶ]|予定|つもり|たい|よう|ます|なきゃ|ないと)$/;
const REMIND = /忘れないように|忘れずに|忘れないで/;
const PAST_END = /(た|だった|かった|でした|ました|だ|ている|ていた|てる)$/;
const SHOP = /買う|買って|買い物|購入|買わ|買い足/;
const HABIT = /毎日|毎朝|毎晩|毎週|習慣|続ける|続けたい|継続|日課/;
const GOAL = /目標|達成|合格|痩せ|kg|キロ|になりたい|ようになりたい|できるようになる/;
const IDEA = /アイデア|アイディア|思いついた|ひらめ|企画|構想|ネタ|作ってみたい|やってみたい|してみたい/;
const TASK_VERB = /送る|送って|提出|連絡|返信|払う|支払|振込|振り込|申し込|申込|予約する|準備|片付け|出す|確認する|調べる|書く|まとめる|返す|作る|やる|やらなきゃ|しなきゃ|しないと/;
const EVENT_WORD = /行く|行って|会議|ミーティング|打ち合わせ|面談|面接|ジム|病院|歯医者|予約|ランチ|ディナー|飲み会|授業|講義|ゼミ|研究|練習|トレ|ライブ|映画|旅行|出張|会う|集合|試験/;

const DUR_RE = /(?<![\d時])(\d+(?:\.\d+)?)\s*時間(半)?(?!前|後|以内)|(?<![\d時])(\d+)\s*分(?:間)?(?!前|後|以内)/;

// 「Xを＋動詞」: タイトルを X だけにする動詞（する・進める など）と、動詞まで残すもの
const DO_STEM = '(?:する|し|す|やる|やり|やっ|進め|行う|行い|頑張|がんば|こなす|こなし)';
const KEEP_VERBS: Record<string, string> = {
  送: '送る', 提出: '提出する', 書: '書く', 読: '読む', 作: '作る', 出: '出す', 返: '返す', 払: '払う', 調べ: '調べる',
  予約: '予約する', 準備: '準備する', 片付け: '片付ける', 申し込: '申し込む', 確認: '確認する', まとめ: 'まとめる', 連絡: '連絡する',
};
const NOUN = '[^\\s、。をはがにでもとて「」]+?';

function cleanTitle(t: string): string {
  return t
    .replace(/[　\s]+/g, ' ')
    .replace(/^[\sはもがのにでを、,]+/, '')
    .replace(/(したいな?|したかった|しようかな|しよう|します|する予定|する|やりたい|やる|行きたい|行く|に行く|予定|つもり|たい|ように|ようにしたい|ないと|なきゃ)+$/, '')
    .replace(/[\sはもがのにでを、,。]+$/, '')
    .trim();
}

function titleOf(stripped: string, kind: CandidateKind): string {
  const s = stripped.replace(/[　]+/g, ' ');
  // アイデア・目標は文をなるべくそのまま（「京都に旅行」）
  if (kind === 'idea' || kind === 'goal') {
    const c = cleanTitle(s.replace(/いつか|そのうち|いずれ|できれば|機会があれば|気が向いたら/g, ''));
    if (c && c.length <= 30) return c;
  }
  if (kind === 'shopping') {
    const m = new RegExp(`(${NOUN})を?(?:買う|買って|購入|買わ|買い足)`).exec(s.replace(/\s+/g, ''));
    if (m) return `${m[1]}を買う`;
  }
  const compact = s.replace(/\s+/g, '');
  const place = new RegExp(`(${NOUN})に(?:行く|行って|行き|行こう)`).exec(compact)?.[1];
  const doIt = new RegExp(`(${NOUN})を(?:\\d+(?:\\.\\d+)?(?:時間|分)半?)?${DO_STEM}`).exec(compact)?.[1];
  if (doIt) return place && place !== doIt ? `${doIt}（${place}）` : doIt;
  // 「ジムに行って胸トレ」→ 胸トレ（ジム）
  const then = new RegExp(`(${NOUN})に行って(${NOUN})$`).exec(compact);
  if (then) return `${then[2]}（${then[1]}）`;
  for (const [stem, full] of Object.entries(KEEP_VERBS)) {
    const m = new RegExp(`(?:(${NOUN})に)?(${NOUN})を${stem}`).exec(compact);
    if (m) return `${m[1] ? m[1] + 'に' : ''}${m[2]}を${full}`;
  }
  if (place) return `${place}に行く`;
  const c = cleanTitle(s);
  return c.length > 30 ? c.slice(0, 30) + '…' : c;
}

const growthOf = (s: string): GrowthKind | undefined =>
  (Object.keys(GROWTH_WORDS) as GrowthKind[]).find((g) => GROWTH_WORDS[g].test(s));

/** ページ全体の Growth の分類（何について書いたか） */
export function growthOfText(text: string): GrowthKind[] {
  const n = normalize(text);
  return (Object.keys(GROWTH_WORDS) as GrowthKind[]).filter((g) => GROWTH_WORDS[g].test(n));
}

export function splitSentences(text: string): string[] {
  return normalize(text)
    .split(/[。！？!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

export function extract(text: string, opts: ExtractOptions = {}): Candidate[] {
  const now = opts.now ?? new Date();
  const cutoff = startOfDay(opts.today ?? now);
  const out: Candidate[] = [];
  let lastDay: Date | null = null; // 直前の文で決まった日付（引き継ぎ用）

  for (const sentence of splitSentences(text)) {
    const p = parseDate(sentence, { now, weekStart: opts.weekStart, exactTimesOnly: true });

    // 時間帯（日付・時刻として読んだ部分の外にあるもの）
    let partOfDay: string | undefined;
    let podRaw: string | undefined;
    for (const m of sentence.matchAll(PART_OF_DAY)) {
      const inside = p?.spans.some(([a, b]) => m.index! >= a && m.index! < b);
      if (!inside) { podRaw = m[0]; partOfDay = m[0].replace(/に$/, ''); break; }
    }

    // 文の中身（日付・時間帯・所要時間を除いたもの）
    let stripped = sentence;
    for (const [a, b] of [...(p?.spans ?? [])].sort((x, y) => y[0] - x[0])) stripped = stripped.slice(0, a) + '　' + stripped.slice(b);
    if (partOfDay) stripped = stripped.replace(partOfDay, '　');
    const dur = DUR_RE.exec(stripped);
    let durationMin: number | undefined;
    if (dur) {
      durationMin = dur[1] ? Math.round(parseFloat(dur[1]) * 60 + (dur[2] ? 30 : 0)) : +dur[3];
      stripped = stripped.replace(dur[0], '　');
    }

    // 日付: この文にある日付 → なければ前の文から引き継ぎ（時間帯や「その後」があるときだけ）
    let date: CandidateDate | undefined;
    const ownDate = !!p && (p.hasDateExpr || p.hasTime);
    if (p && p.hasDateExpr) {
      date = { start: p.start, end: p.end, hasTime: p.hasTime, isDue: p.isDue, recurrence: p.recurrence, approximate: p.approximate, ambiguous: p.ambiguous, inferred: false, partOfDay };
    } else if (lastDay && (partOfDay || (p && p.hasTime) || /^(その後|そのあと|それから|あと|ついでに)/.test(sentence))) {
      const start = p?.hasTime ? new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate(), p.start.getHours(), p.start.getMinutes()) : lastDay;
      date = { start, hasTime: !!p?.hasTime, isDue: !!p?.isDue, approximate: false, ambiguous: false, inferred: true, partOfDay };
    } else if (p && p.hasTime) {
      // 時刻だけ（「15時に会議」）: 今日か明日
      date = { start: p.start, end: p.end, hasTime: true, isDue: p.isDue, approximate: false, ambiguous: false, inferred: false, partOfDay };
    }
    if (p?.hasDateExpr && !p.recurrence) lastDay = startOfDay(p.start);

    const body = stripped.replace(/　/g, ' ').trim();
    const growth = growthOf(sentence);

    // 過去のこと・気持ちは候補にしない
    if (date && date.start < cutoff && !date.recurrence) continue;
    // 「今日は〜だった」「〜した」は振り返り（アイデアの「思いついた」は除く）
    const pastTense = PAST_END.test(sentence) && !WISH.test(sentence) && !IDEA.test(sentence) && !REMIND.test(sentence);
    if (pastTense && (!date || date.start < addDays(startOfDay(now), 1))) continue;
    // 「今日は研究室で一日作業」のような今日の出来事（時刻なし・これからする言い方でない）は日記として残すだけ
    const isTodayOnly = date && !date.hasTime && !date.inferred && !date.recurrence && +startOfDay(date.start) === +startOfDay(now);
    if (isTodayOnly && !FUTURE_END.test(sentence) && !REMIND.test(sentence) && !SHOP.test(sentence)) continue;

    // 言い方
    const modality: Modality = REMIND.test(sentence) ? 'certain' : MAYBE.test(sentence) ? 'maybe' : WISH.test(sentence) ? 'wish' : 'certain';

    // 種類
    let kind: CandidateKind | null = null;
    if (SHOP.test(sentence) && modality !== 'maybe') kind = 'shopping';
    else if (modality === 'maybe') kind = growth && !IDEA.test(sentence) ? 'goal' : WISH.test(sentence) || IDEA.test(sentence) || MAYBE.test(sentence) ? 'idea' : null;
    else if (HABIT.test(sentence) && (growth || /習慣|続け|継続|日課/.test(sentence)) && !(date && !date.recurrence && ownDate)) kind = 'habit';
    else if (GOAL.test(sentence)) kind = 'goal';
    else if (date) {
      if (date.isDue) kind = 'task';
      else if (date.hasTime || durationMin || date.partOfDay || EVENT_WORD.test(sentence) || date.recurrence) kind = 'event';
      else if (TASK_VERB.test(sentence) || REMIND.test(sentence)) kind = 'task';
      else kind = null; // 「明日は雨らしい」
    } else if (IDEA.test(sentence)) kind = 'idea';
    else if (modality === 'wish' && growth) kind = 'goal';
    else if (modality === 'certain' && /送る|提出|連絡|返信|払う|支払|振込|申し込|予約する/.test(sentence) && !PAST_END.test(sentence)) kind = 'task';
    if (!kind) continue;

    const title = titleOf(body, kind) || cleanTitle(sentence);
    if (!title) continue;

    // 確認してほしい点
    const issues: string[] = [];
    if (date?.inferred) issues.push('日付は前の文から推定しました');
    if (date && (kind === 'event') && !date.hasTime) issues.push(date.partOfDay ? `開始時刻が決まっていません（${date.partOfDay}）` : '時刻が決まっていません');
    if (date && kind !== 'event' && date.partOfDay && !date.hasTime) issues.push(`「${date.partOfDay}」は時刻にしていません`);
    if (date?.approximate) issues.push('日にちがおおよそです');
    if (date?.ambiguous) issues.push('どの週の日付か、念のため確認してください');
    if ((kind === 'event' || kind === 'task') && modality === 'wish') issues.push('「〜したい」なので、予定にするか確認してください');

    out.push({ kind, title, sentence, date, durationMin, modality, growth, issues });
  }
  return out;
}

/** 同じ候補かどうかを見分けるキー（承認/無視を覚えておくため） */
export function candidateKey(pageId: string, c: Candidate): string {
  const d = c.date ? `${c.date.start.getFullYear()}-${c.date.start.getMonth() + 1}-${c.date.start.getDate()}` : '-';
  return `${pageId}|${c.kind}|${c.title}|${d}`;
}
