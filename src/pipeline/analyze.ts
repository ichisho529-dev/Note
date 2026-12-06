// メモの自動解析: 整形 → 日時抽出 → 人物・金額・URL抽出 → 分類・タグ → やること（予定/タスク/買い物）の計画

import { normalize } from './normalize';
import { parseDate, findVague, startOfDay, addDays, type ParsedDate, type WeekStart } from './dateParserJa';
import { CATEGORY_KEYWORDS, TAG_KEYWORDS, type Category } from './dictionary';

export interface LearnedWord {
  word: string;
  category?: Category;
  tag?: string;
}

export interface AnalyzeOptions {
  now?: Date;
  weekStart?: WeekStart;
  learned?: LearnedWord[];
  /** ユーザーが選んだ分類（自動分類より優先） */
  forceCategory?: Category;
}

export type ItemKind = 'event' | 'task' | 'shopping';

export interface PlannedItem {
  kind: ItemKind;
  title: string;
  start?: Date;
  end?: Date;
  due?: Date;
  allDay: boolean;
  recurrence?: string;
  alarms: number[]; // 開始の何分前に通知するか（負の数 = 開始より後。終日予定の当日9時など）
  confidence: number;
}

export interface Analysis {
  normalized: string;
  title: string;
  category: Category;
  confidence: number;
  tags: string[];
  people: string[];
  amounts: number[];
  urls: string[];
  date: ParsedDate | null;
  vague: string | null;
  items: PlannedItem[];
}

// ---------- 抽出 ----------
const URL_RE = /https?:\/\/[^\s]+/g;
const PERSON_RE = /([一-龥々ァ-ヶー]{1,6}|[A-Za-z]{2,12})(さん|くん|君|ちゃん|先生|様|氏)/g;
const NOT_NAME = new Set(['お客', '皆', 'みな', '奥', '旦那', '先生', '学生', '店員', '大家', 'お医者', '歯医者', '看護師', 'お隣', '業者', '上', '同']);
const AMOUNT_RE = /(\d[\d,]*(?:\.\d+)?)\s*(万|千)?\s*円/g;

function extractPeople(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(PERSON_RE)) {
    const name = m[1];
    if (NOT_NAME.has(name)) continue;
    out.add(name + (m[2] === '様' ? '様' : m[2] === '先生' ? '先生' : 'さん'));
  }
  return [...out];
}

function extractAmounts(text: string): number[] {
  return [...text.matchAll(AMOUNT_RE)].map((m) => {
    const n = parseFloat(m[1].replace(/,/g, ''));
    return m[2] === '万' ? n * 10000 : m[2] === '千' ? n * 1000 : n;
  });
}

// ---------- 分類 ----------
const countHits = (text: string, words: string[]) => {
  const lower = text.toLowerCase();
  return words.filter((w) => lower.includes(w.toLowerCase())).length;
};

/** 「牛乳 卵 洗剤」のような、短い名詞が並んだだけのメモか */
function looksLikeList(text: string): string[] | null {
  const tokens = text.split(/[\s、,・\n]+/).map((t) => t.trim()).filter(Boolean);
  if (tokens.length < 2) return null;
  if (tokens.some((t) => t.length > 12 || /[るたすくぐむぶぬうつ]$|ない$|ます$|です$/.test(t))) return null;
  return tokens;
}

function classify(text: string, date: ParsedDate | null, opts: AnalyzeOptions, hasUrl: boolean, hasAmount: boolean) {
  const score: Record<Category, number> = { event: 0, task: 0, shopping: 0, idea: 0, journal: 0, money: 0, reference: 0, other: 0.5 };
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS) as [Exclude<Category, 'other'>, string[]][]) {
    score[cat] += countHits(text, words);
  }
  for (const w of opts.learned ?? []) {
    if (w.category && text.includes(w.word)) score[w.category] += 2; // 学習した単語は強め
  }
  const kw = { event: score.event, task: score.task };

  const list = looksLikeList(text);
  if (list) {
    const known = list.filter((t) => CATEGORY_KEYWORDS.shopping.some((w) => t.includes(w))).length;
    if (known >= 1) score.shopping += 2 + known;
  }
  if (/買(う|っ|わ|い)/.test(text)) score.shopping += 1.5;

  if (hasUrl) score.reference += 2;
  if (hasAmount) score.money += 1;

  // 日時の言葉があっても「明日は雨らしい」のように予定らしさがなければ予定扱いしない
  const planLike = !!date && (date.hasTime || date.isDue || !!date.recurrence || kw.event >= 1 || kw.task >= 1);
  if (date && !date.isPast && planLike) {
    if (date.isDue) score.task += 2.5;
    if (date.hasTime) score.event += 1.5;
    score.event += 1;
    score.task += 0.5;
    if (date.recurrence) score.event += 1;
  }
  if (date?.isPast) score.journal += 1.5;
  // 過去形で終わる文は日記寄り
  if (/(た|だった|かった)[。!！]?$/.test(text) && !date?.isDue) score.journal += 1;
  // いくつかの文で気持ちや出来事を書いていれば日記（予定が混ざっていても）
  if (text.split(/[。！？!?\n]+/).filter((x) => x.trim()).length >= 2 && score.journal >= 2) score.journal += 2;

  // 予定と買い物は「買う予定」などで競合しやすいので、日時があれば予定/タスク寄りに
  if (score.shopping > 0 && date && !date.isPast) score.shopping -= 0.5;

  const ranked = (Object.entries(score) as [Category, number][]).sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  const total = ranked.reduce((s, [, v]) => s + Math.max(v, 0), 0) || 1;
  // 確信度: 1位の得点の大きさと2位との差から
  const margin = top[1] - second[1];
  const confidence = Math.max(0.2, Math.min(0.98, 0.35 + Math.min(top[1], 4) * 0.1 + Math.min(margin, 3) * 0.08 + (top[1] / total) * 0.15));
  return { category: top[0], confidence: top[0] === 'other' ? 0.3 : confidence, list, kw };
}

function tagsFor(text: string, opts: AnalyzeOptions): string[] {
  const lower = text.toLowerCase();
  const tags = new Set<string>();
  for (const [tag, words] of Object.entries(TAG_KEYWORDS)) {
    if (words.some((w) => lower.includes(w.toLowerCase()))) tags.add(tag);
  }
  for (const w of opts.learned ?? []) if (w.tag && text.includes(w.word)) tags.add(w.tag);
  return [...tags].slice(0, 5);
}

// ---------- タイトル ----------
function stripSpans(text: string, spans: Array<[number, number]>): string {
  let t = text;
  for (const [a, b] of [...spans].sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + ' ' + t.slice(b);
  return t;
}

function makeTitle(text: string, date: ParsedDate | null): string {
  const firstLine = text.split('\n')[0];
  let t = date ? stripSpans(firstLine, date.spans.filter(([a]) => a < firstLine.length)) : firstLine;
  t = t
    .replace(URL_RE, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\sのにはでを、,。:：]+|[\sのにで、,。:：]+$/g, '')
    .trim();
  if (!t) t = firstLine.trim();
  return t.length > 40 ? t.slice(0, 40) + '…' : t;
}

/**
 * 日記の文章の中から、日時を含む「ひとまとまり」を予定のタイトルにする。
 * 「来週火曜15時に歯医者、ちょっと憂うつ」→「歯医者」
 */
export function planTitle(text: string, date: ParsedDate): string {
  const MARK = '\u0000';
  let marked = text;
  for (const [a, b] of [...date.spans].sort((x, y) => y[0] - x[0])) marked = marked.slice(0, a) + MARK + marked.slice(b);
  const sentences = marked.split(/[。！？!?\n]+/);
  const sentence = sentences.find((x) => x.includes(MARK)) ?? sentences[0];
  const clean = (x: string) =>
    x
      .replace(new RegExp(MARK, 'g'), ' ')
      .replace(URL_RE, '')
      .replace(/(が|は)?(ある|あります)(から|ので|けど|し)?.*$/, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\sのにはでを、,:：]+|[\sのにでをは、,:：]+$/g, '')
      .trim();
  const segs = sentence.split(/[、,]/);
  const i = Math.max(0, segs.findIndex((x) => x.includes(MARK)));
  let t = clean(segs[i]);
  if (t.length < 2 && segs[i + 1]) t = clean(segs[i] + segs[i + 1]);
  if (t.length < 2) t = clean(sentence);
  if (!t) t = makeTitle(text, date);
  return t.length > 30 ? t.slice(0, 30) + '…' : t;
}

// ---------- 通知タイミング ----------
const MEDICAL = /歯医者|病院|診察|通院|予約|美容院|美容室|健診|クリニック|歯科|眼科|皮膚科|整体|面接|面談/;
const MEETING = /会議|ミーティング|mtg|打ち合わせ|打合せ/i;

export function alarmsFor(kind: 'event' | 'task' | 'shopping', title: string, start: Date, hasTime: boolean): number[] {
  const minutesFromPrevEvening = (h: number) => {
    // 開始時刻から見て「前日の h 時」が何分前か
    const prev = addDays(startOfDay(start), -1);
    prev.setHours(h, 0, 0, 0);
    return Math.round((start.getTime() - prev.getTime()) / 60000);
  };
  if (kind === 'task') {
    return hasTime ? [minutesFromPrevEvening(18), 60] : [minutesFromPrevEvening(18), -9 * 60];
  }
  if (!hasTime) return [minutesFromPrevEvening(20), -9 * 60];
  if (MEDICAL.test(title)) return [minutesFromPrevEvening(20), 60];
  if (MEETING.test(title)) return [15];
  return [60];
}

// ---------- メイン ----------
export function analyze(rawText: string, opts: AnalyzeOptions = {}): Analysis {
  const now = opts.now ?? new Date();
  const normalized = normalize(rawText);
  const date = parseDate(normalized, { now, weekStart: opts.weekStart });
  const rest = date ? stripSpans(normalized, date.spans) : normalized;
  const urls = [...normalized.matchAll(URL_RE)].map((m) => m[0]);
  const people = extractPeople(rest);
  const amounts = extractAmounts(normalized);
  const auto = classify(normalized, date, opts, urls.length > 0, amounts.length > 0);
  const category = opts.forceCategory ?? auto.category;
  const confidence = opts.forceCategory ? 1 : auto.confidence;
  const list = auto.list;
  const tags = tagsFor(normalized, opts);
  const title = makeTitle(normalized, date);
  const vague = date ? null : findVague(normalized);

  // 日時の確かさで確信度を調整
  let dateFactor = 1;
  if (date?.approximate) dateFactor = 0.75;
  if (date?.ambiguous) dateFactor = Math.min(dateFactor, 0.7);

  const items: PlannedItem[] = [];
  // 日記などの文章に混ざった予定: 時刻・期限・予定/タスクの言葉があるときだけ拾う（「今日は楽しかった」は拾わない）
  const planSignal = !!date && !date.isPast && (date.hasTime || date.isDue || !!date.recurrence || auto.kw.event >= 1 || auto.kw.task >= 1);
  const embedded = !opts.forceCategory && planSignal && category !== 'event' && category !== 'task' && category !== 'shopping';
  if (embedded && date) {
    const kind: ItemKind = date.isDue || auto.kw.task > auto.kw.event ? 'task' : 'event';
    const t = planTitle(normalized, date);
    const conf = Math.min(0.9, 0.55 + 0.1 * Math.min(auto.kw.event + auto.kw.task, 2) + (date.hasTime ? 0.15 : 0) + (date.isDue ? 0.15 : 0)) * dateFactor;
    items.push({
      kind, title: t,
      ...(kind === 'event'
        ? { start: date.start, end: date.end ?? (date.hasTime ? new Date(date.start.getTime() + 60 * 60000) : undefined) }
        : { due: date.start }),
      allDay: !date.hasTime, recurrence: date.recurrence,
      alarms: alarmsFor(kind, t, date.start, date.hasTime), confidence: conf,
    });
  } else if (category === 'shopping') {
    const words = (list ?? rest.split(/[\s、,・\n]+/))
      .map((w) => w.replace(/を?(買う|買っておく|買い物|購入)$/, '').trim())
      .filter((w) => w && !/^(買う|買い物|購入|を)$/.test(w));
    for (const w of words.length ? words : [title]) {
      items.push({ kind: 'shopping', title: w, allDay: true, alarms: [], confidence });
    }
  } else if ((category === 'event' || category === 'task') && date && !date.isPast && (planSignal || !!opts.forceCategory)) {
    const kind: ItemKind = category === 'task' || (date.isDue && category !== 'event') ? 'task' : 'event';
    const title = planTitle(normalized, date);
    if (kind === 'event') {
      const end = date.end ?? (date.hasTime ? new Date(date.start.getTime() + 60 * 60000) : undefined);
      items.push({
        kind, title, start: date.start, end, allDay: !date.hasTime, recurrence: date.recurrence,
        alarms: alarmsFor(kind, title, date.start, date.hasTime), confidence: confidence * dateFactor,
      });
    } else {
      items.push({
        kind, title, due: date.start, allDay: !date.hasTime, recurrence: date.recurrence,
        alarms: alarmsFor(kind, title, date.start, date.hasTime), confidence: confidence * dateFactor,
      });
    }
  } else if (category === 'task') {
    // 期限のないタスク（「あとで」など）
    items.push({ kind: 'task', title, allDay: true, alarms: [], confidence: confidence * (vague ? 0.7 : 0.9) });
  }

  return { normalized, title, category, confidence, tags, people, amounts, urls, date, vague, items };
}
