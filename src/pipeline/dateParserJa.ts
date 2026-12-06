// 日本語の日時表現パーサ。
// 方針: AI に日付計算をさせず、ここで決まった規則で計算する（「来週火曜」を確実に同じ日にするため）。
// 入力は normalize() 済みのテキストを想定。

export type WeekStart = 0 | 1; // 0 = 日曜始まり, 1 = 月曜始まり

export interface ParseOptions {
  now?: Date;
  weekStart?: WeekStart;
  /** 「夕方」「今夜」などの時間帯を時刻に変換しない（FORM: 勝手に補完しない） */
  exactTimesOnly?: boolean;
}

export interface ParsedDate {
  start: Date;
  end?: Date;
  hasTime: boolean;
  isDue: boolean; // 「〜まで」「締切」など期限の意味
  recurrence?: string; // iCalendar の RRULE（例: FREQ=WEEKLY;BYDAY=MO）
  approximate: boolean; // 「来月」「上旬」だけなど日がはっきりしない
  ambiguous: boolean; // 日曜に「来週火曜」など人によって解釈が割れる
  isPast: boolean;
  /** 日付の言葉（明日・金曜・12/15・毎週…）があったか。時刻だけなら false */
  hasDateExpr: boolean;
  spans: Array<[number, number]>; // 日時として読んだ部分（タイトルから除くため）
}

const WD: Record<string, number> = { 日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6 };
const RRULE_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// ---------- 日付ユーティリティ ----------
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const lastDay = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const addMonths = (d: Date, n: number) => {
  const y = d.getFullYear();
  const m = d.getMonth() + n;
  return new Date(y, m, Math.min(d.getDate(), lastDay(y, m)));
};
const weekStartOf = (d: Date, ws: WeekStart) => addDays(startOfDay(d), -((d.getDay() - ws + 7) % 7));
const validDate = (y: number, m: number, d: number) => m >= 0 && m <= 11 && d >= 1 && d <= lastDay(y, m);

// ---------- 日付の候補 ----------
interface DateHit {
  index: number;
  length: number;
  date: Date;
  approximate?: boolean;
  ambiguous?: boolean;
  due?: boolean;
  defaultTime?: [number, number];
  weekdayFlex?: number; // 曜日だけ指定 → 時刻が過ぎていたら翌週にずらす対象の曜日
}

type DateRule = (m: RegExpExecArray, now: Date, ws: WeekStart) => Omit<DateHit, 'index' | 'length'> | null;

const REL_WORDS: Record<string, [number, [number, number]?]> = {
  明々後日: [3], 明明後日: [3], しあさって: [3],
  一昨日: [-2], おととい: [-2],
  明後日: [2], あさって: [2],
  今日: [0], きょう: [0], 本日: [0],
  今夜: [0, [20, 0]], 今晩: [0, [20, 0]], 今朝: [0, [8, 0]],
  明日: [1], あした: [1], 明朝: [1, [8, 0]],
  昨日: [-1], きのう: [-1],
};

const MONTH_REL: Record<string, number> = { 今月: 0, 来月: 1, 再来月: 2 };
const WEEK_REL: Record<string, number> = { 先週: -1, 今週: 0, 来週: 1, 再来週: 2 };

const DATE_RULES: Array<[RegExp, DateRule]> = [
  // 2026/12/15, 2026年12月15日
  [/(\d{4})[\/年.\-](\d{1,2})[\/月.\-](\d{1,2})日?/g, (m) => {
    const [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
    return validDate(y, mo, d) ? { date: new Date(y, mo, d) } : null;
  }],
  // 12/15, 12月15日, 12/15(火)
  [/(?<![\d\/.])(\d{1,2})[\/月](\d{1,2})日?(?:\(([月火水木金土日])\))?(?![\d\/])/g, (m, now) => {
    const [mo, d] = [+m[1] - 1, +m[2]];
    let y = now.getFullYear();
    if (!validDate(y, mo, d)) return null;
    if (new Date(y, mo, d) < addDays(startOfDay(now), -1)) y += 1; // 過ぎた日付は来年
    if (!validDate(y, mo, d)) return null;
    return { date: new Date(y, mo, d) };
  }],
  // 来月15日
  [/(今月|来月|再来月)の?(\d{1,2})日/g, (m, now) => {
    const base = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTH_REL[m[1]]);
    const d = +m[2];
    return validDate(base.getFullYear(), base.getMonth(), d) ? { date: new Date(base.getFullYear(), base.getMonth(), d) } : null;
  }],
  // 今月末, 来月中, 月末, 年末, 年内
  [/(今月|来月|再来月)(末|中|いっぱい)|月末|年末|年内/g, (m, now) => {
    if (m[0] === '年末' || m[0] === '年内') return { date: new Date(now.getFullYear(), 11, 31), due: m[0] === '年内' };
    const base = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), m[1] ? MONTH_REL[m[1]] : 0);
    return {
      date: new Date(base.getFullYear(), base.getMonth(), lastDay(base.getFullYear(), base.getMonth())),
      due: m[2] === '中' || m[2] === 'いっぱい',
    };
  }],
  // 来月上旬, 今月の頭, 月初め
  [/(今月|来月|再来月)の?(頭|初め|はじめ|上旬|中旬|下旬)|月初め?|月半ば/g, (m, now) => {
    const word = m[2] ?? m[0];
    let base = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), m[1] ? MONTH_REL[m[1]] : 0);
    const day = /中旬|半ば/.test(word) ? 15 : /下旬/.test(word) ? 25 : 1;
    if (!m[1] && new Date(base.getFullYear(), base.getMonth(), day) < startOfDay(now)) base = addMonths(base, 1);
    return { date: new Date(base.getFullYear(), base.getMonth(), day), approximate: true };
  }],
  // 15日（単独）
  [/(?<![\d月\/.第])(\d{1,2})日(?!間|後|前|以内|分|目|ぶり|中|連続|\d|曜)/g, (m, now) => {
    const d = +m[1];
    let y = now.getFullYear();
    let mo = now.getMonth();
    if (d < now.getDate()) { mo += 1; if (mo > 11) { mo = 0; y += 1; } }
    return validDate(y, mo, d) ? { date: new Date(y, mo, d) } : null;
  }],
  // 今日・明日・明後日…
  [new RegExp(Object.keys(REL_WORDS).join('|'), 'g'), (m, now) => {
    const [off, t] = REL_WORDS[m[0]];
    return { date: addDays(startOfDay(now), off), defaultTime: t };
  }],
  // 3日後, 2週間後, 1ヶ月後, 1年後, 3日以内
  [/(\d+)(日|週間|[かヶカケ箇]?月|年)(後|以内)/g, (m, now) => {
    const n = +m[1];
    const today = startOfDay(now);
    const date = m[2] === '日' ? addDays(today, n)
      : m[2] === '週間' ? addDays(today, n * 7)
      : m[2] === '年' ? addMonths(today, n * 12)
      : addMonths(today, n);
    return { date, due: m[3] === '以内' };
  }],
  // 来週火曜, 今週の金曜日, 来週土日
  [/(先週|今週|来週|再来週)の?([月火水木金土日])(?:曜日|曜|(?=[月火水木金土日]))/g, (m, now, ws) => {
    const wd = WD[m[2]];
    const date = addDays(weekStartOf(now, ws), WEEK_REL[m[1]] * 7 + ((wd - ws + 7) % 7));
    // 週の最終日（月曜始まりなら日曜）に「来週」と言うと、翌日からの週を指す人もいる
    const lastDayOfWeek = (now.getDay() - ws + 7) % 7 === 6;
    return { date, ambiguous: m[1] === '来週' && lastDayOfWeek };
  }],
  // 週末, 来週末, 週明け, 今週中
  [/(今週|来週|再来週)末|週末|週明け|(今週|来週|再来週)(中|いっぱい)/g, (m, now) => {
    const mon = weekStartOf(now, 1);
    const today = startOfDay(now);
    if (m[0] === '週明け') return { date: addDays(mon, 7) };
    if (m[2]) {
      const fri = addDays(mon, WEEK_REL[m[2]] * 7 + 4);
      return { date: fri < today ? today : fri, due: true };
    }
    if (m[0] === '週末') {
      const day = now.getDay();
      return { date: day === 0 ? today : addDays(today, 6 - day) };
    }
    const sat = addDays(mon, WEEK_REL[m[1]] * 7 + 5);
    return { date: sat < today ? today : sat };
  }],
  // 来週, 再来週（曜日なし）→ その週の月曜（おおよそ）
  [/(来週|再来週)(?!末|中|いっぱい|の?[月火水木金土日])/g, (m, now) => ({
    date: addDays(weekStartOf(now, 1), WEEK_REL[m[1]] * 7),
    approximate: true,
  })],
  // 金曜, 月曜日（単独）→ 次に来るその曜日（今日を含む）
  [/(?<![週毎])([月火水木金土日])曜日?/g, (m, now) => {
    const wd = WD[m[1]];
    const diff = (wd - now.getDay() + 7) % 7;
    return { date: addDays(startOfDay(now), diff), ambiguous: diff === 0, weekdayFlex: wd };
  }],
  // 来月, 再来月（日なし）
  [/(来月|再来月)/g, (m, now) => ({
    date: addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTH_REL[m[1]]),
    approximate: true,
  })],
  // 3月（日なし）
  [/(?<![\d\/.])(\d{1,2})月(?![\d末中])/g, (m, now) => {
    const mo = +m[1] - 1;
    if (mo < 0 || mo > 11) return null;
    const y = mo < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
    return { date: new Date(y, mo, mo === now.getMonth() ? now.getDate() : 1), approximate: true };
  }],
];

function findDate(text: string, now: Date, ws: WeekStart): DateHit | null {
  const hits: DateHit[] = [];
  for (const [re, rule] of DATE_RULES) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      const r = rule(m, now, ws);
      if (r) hits.push({ ...r, index: m.index, length: m[0].length });
    }
  }
  if (!hits.length) return null;
  // 同じ場所から始まるものは長い方（「12月」より「12月15日」）、重なるものは前の方
  hits.sort((a, b) => a.index - b.index || b.length - a.length);
  const uniq: DateHit[] = [];
  for (const h of hits) {
    const last = uniq[uniq.length - 1];
    if (last && h.index < last.index + last.length) continue;
    uniq.push(h);
  }
  // 日記の「今日は」「昨日も」は話題の前置き。ほかに日付があればそちらを使う
  const topical = (h: DateHit) => /^(今日|本日|昨日|きのう|一昨日|おととい|今朝)$/.test(text.substr(h.index, h.length)) && /^[はも]/.test(text.slice(h.index + h.length));
  const candidates = uniq.length > 1 && uniq.some((h) => !topical(h)) ? uniq.filter((h) => !topical(h)) : uniq;
  // 時刻のすぐ前にある日付を優先（「今日は…明日10時に会議」→ 明日）
  TIME_RE.lastIndex = 0;
  const tm = TIME_RE.exec(text);
  if (tm && candidates.length > 1) {
    const timeAt = tm.index + (/^\s*/.exec(tm[0])?.[0].length ?? 0);
    const near = candidates
      .map((h) => ({ h, gap: timeAt - (h.index + h.length) }))
      .filter((x) => x.gap >= 0 && x.gap <= 4)
      .sort((a, b) => a.gap - b.gap)[0];
    if (near) return near.h;
  }
  return candidates[0];
}

// ---------- 時刻 ----------
interface TimeHit { index: number; length: number; h: number; min: number; nextDay?: boolean }

const PREFIX = '(午前|午後|朝|昼|夕方|夕|夜中|深夜|夜|晩|am|pm|AM|PM)?\\s*(?:の\\s*)?';
const CORE = '(?:(\\d{1,2}):(\\d{2})(?!\\d)|(\\d{1,2})時(?!間)(?:(半)|(\\d{1,2})分)?)';
const TIME_RE = new RegExp(`${PREFIX}${CORE}|正午`, 'g');
const RANGE_RE = new RegExp(`^\\s*(?:~|-|から|より)\\s*${PREFIX}${CORE}`);
const WORD_TIME_RE = /午前中|午後|朝|昼|夕方|夜|晩/;
const WORD_TIME: Record<string, [number, number]> = {
  午前中: [10, 0], 午後: [13, 0], 朝: [9, 0], 昼: [12, 0], 夕方: [17, 0], 夜: [19, 0], 晩: [19, 0],
};

function toTime(m: RegExpExecArray, assumePm = true, offset = 0): Omit<TimeHit, 'index' | 'length'> | null {
  if (m[0] === '正午') return { h: 12, min: 0 };
  const prefix = m[1 + offset];
  let h = +(m[2 + offset] ?? m[4 + offset]);
  const min = m[3 + offset] ? +m[3 + offset] : m[5 + offset] ? 30 : m[6 + offset] ? +m[6 + offset] : 0;
  if (Number.isNaN(h) || h > 29 || min > 59) return null;
  if (prefix && /午後|夕|夜|晩|pm|PM/.test(prefix) && !/夜中|深夜/.test(prefix)) {
    if (h < 12) h += 12;
  } else if (prefix && /午前|朝|am|AM/.test(prefix)) {
    if (h === 12) h = 0;
  } else if (!prefix && assumePm && h >= 1 && h <= 6) {
    h += 12; // 「3時に会議」は普通15時（「6時 起きる」は除く）
  }
  if (h >= 24) return { h: h - 24, min, nextDay: true };
  return { h, min };
}

function findTime(text: string): (TimeHit & { end?: TimeHit }) | null {
  const assumePm = !/起き|起床|目覚まし|起こして|早朝|始発|朝/.test(text);
  TIME_RE.lastIndex = 0;
  const m = TIME_RE.exec(text);
  if (!m) return null;
  const t = toTime(m, assumePm);
  if (!t) return null;
  const lead = /^\s*/.exec(m[0])![0].length; // 先頭の空白は含めない
  const hit: TimeHit & { end?: TimeHit } = { ...t, index: m.index + lead, length: m[0].length - lead };
  const rest = text.slice(m.index + m[0].length);
  const r = RANGE_RE.exec(rest);
  if (r) {
    const e = toTime(r, assumePm);
    if (e) {
      hit.end = { ...e, index: m.index + m[0].length, length: r[0].length };
      hit.length += r[0].length;
    }
  }
  return hit;
}

// ---------- 繰り返し ----------
interface RecurHit {
  index: number;
  length: number;
  rrule: string;
  next: (from: Date, time: [number, number] | null) => Date;
  defaultTime?: [number, number];
}

function nextMatching(from: Date, time: [number, number] | null, ok: (d: Date) => boolean): Date {
  for (let i = 0; i < 400; i++) {
    const d = addDays(startOfDay(from), i);
    if (!ok(d)) continue;
    if (i === 0 && time) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), time[0], time[1]);
      if (t < from) continue;
    }
    return d;
  }
  return startOfDay(from);
}

function findRecurrence(text: string): RecurHit | null {
  let m: RegExpExecArray | null;
  if ((m = /毎週((?:[月火水木金土日](?:曜日|曜)?[・、,と]?)+)/.exec(text))) {
    const days = [...new Set([...m[1].replace(/曜日|曜/g, '')].filter((c) => c in WD).map((c) => WD[c]))];
    return {
      index: m.index, length: m[0].length,
      rrule: `FREQ=WEEKLY;BYDAY=${days.map((d) => RRULE_DAY[d]).join(',')}`,
      next: (f, t) => nextMatching(f, t, (d) => days.includes(d.getDay())),
    };
  }
  if ((m = /毎月末/.exec(text))) {
    return {
      index: m.index, length: m[0].length, rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1',
      next: (f, t) => nextMatching(f, t, (d) => d.getDate() === lastDay(d.getFullYear(), d.getMonth())),
    };
  }
  if ((m = /毎月(\d{1,2})日/.exec(text))) {
    const day = +m[1];
    return {
      index: m.index, length: m[0].length, rrule: `FREQ=MONTHLY;BYMONTHDAY=${day}`,
      next: (f, t) => nextMatching(f, t, (d) => d.getDate() === day),
    };
  }
  if ((m = /毎年(\d{1,2})[月\/](\d{1,2})日?/.exec(text))) {
    const [mo, day] = [+m[1] - 1, +m[2]];
    return {
      index: m.index, length: m[0].length, rrule: `FREQ=YEARLY;BYMONTH=${mo + 1};BYMONTHDAY=${day}`,
      next: (f, t) => nextMatching(f, t, (d) => d.getMonth() === mo && d.getDate() === day),
    };
  }
  if ((m = /毎平日|平日(?:は|の)?毎(日|朝|晩)/.exec(text))) {
    return {
      index: m.index, length: m[0].length, rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      next: (f, t) => nextMatching(f, t, (d) => d.getDay() >= 1 && d.getDay() <= 5),
      defaultTime: m[1] === '朝' ? [7, 0] : m[1] === '晩' ? [21, 0] : undefined,
    };
  }
  if ((m = /毎(日|朝|晩|夜)/.exec(text))) {
    return {
      index: m.index, length: m[0].length, rrule: 'FREQ=DAILY',
      next: (f, t) => nextMatching(f, t, () => true),
      defaultTime: m[1] === '朝' ? [7, 0] : m[1] === '晩' || m[1] === '夜' ? [21, 0] : undefined,
    };
  }
  return null;
}

// ---------- メイン ----------
const mask = (s: string, i: number, len: number) => s.slice(0, i) + '　'.repeat(len) + s.slice(i + len);

export function parseDate(text: string, opts: ParseOptions = {}): ParsedDate | null {
  const now = opts.now ?? new Date();
  const ws = opts.weekStart ?? 1;
  let work = text;
  const spans: Array<[number, number]> = [];

  const rec = findRecurrence(work);
  if (rec) { spans.push([rec.index, rec.index + rec.length]); work = mask(work, rec.index, rec.length); }

  const dh = findDate(work, now, ws);
  if (dh) { spans.push([dh.index, dh.index + dh.length]); work = mask(work, dh.index, dh.length); }

  const th = findTime(work);
  if (th) spans.push([th.index, th.index + th.length]);

  let time: [number, number] | null = th ? [th.h, th.min] : null;
  if (!time && (dh || rec) && !opts.exactTimesOnly) {
    if (dh?.defaultTime) time = dh.defaultTime;
    else if (rec?.defaultTime) time = rec.defaultTime;
    else {
      const w = WORD_TIME_RE.exec(work);
      if (w && w.index - ((dh?.index ?? rec?.index ?? 0) + (dh?.length ?? rec?.length ?? 0)) <= 3) {
        time = WORD_TIME[w[0]];
        spans.push([w.index, w.index + w[0].length]);
      }
    }
  }

  if (!rec && !dh && !th) return null;

  let day: Date;
  if (rec) day = rec.next(now, time);
  else if (dh) {
    day = dh.date;
    if (dh.weekdayFlex !== undefined && time) {
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time[0], time[1]);
      if (t < now) day = addDays(day, 7);
    }
  } else {
    day = startOfDay(now);
    const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time![0], time![1]);
    if (t < now) day = addDays(day, 1); // 時刻だけで過ぎていたら明日
  }
  if (th?.nextDay) day = addDays(day, 1);

  const start = time ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), time[0], time[1]) : day;
  let end: Date | undefined;
  if (th?.end) {
    end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), th.end.h, th.end.min);
    if (th.end.nextDay || end <= start) end = addDays(end, 1);
  }

  // 期限: 日時の直後の「まで(に)」、または「締切」などの語
  const lastEnd = Math.max(...spans.map((s) => s[1]));
  const dueAfter = /^\s*(?:の|に)?\s*(までに|まで|迄に|迄)/.exec(text.slice(lastEnd));
  if (dueAfter) spans.push([lastEnd, lastEnd + dueAfter[0].length]);
  const isDue = !!dueAfter || !!dh?.due || /締め?切|〆切|期限|期日|提出日/.test(text);

  return {
    start,
    end,
    hasTime: !!time,
    isDue,
    recurrence: rec?.rrule,
    approximate: !!dh?.approximate,
    ambiguous: !!dh?.ambiguous,
    isPast: start < startOfDay(now),
    hasDateExpr: !!dh || !!rec,
    spans: mergeSpans(spans),
  };
}

function mergeSpans(spans: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

const VAGUE_RE = /今度|近いうち|近々|そのうち|いつか|あとで|後で|また今度/;
/** 「今度」「近いうち」など、日にちを決められない表現 */
export function findVague(text: string): string | null {
  return VAGUE_RE.exec(text)?.[0] ?? null;
}

const WD_LABEL = ['日', '月', '火', '水', '木', '金', '土'];
export function formatDate(d: Date, hasTime: boolean, now = new Date()): string {
  const y = d.getFullYear() !== now.getFullYear() ? `${d.getFullYear()}/` : '';
  const base = `${y}${d.getMonth() + 1}/${d.getDate()}(${WD_LABEL[d.getDay()]})`;
  return hasTime ? `${base} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : base;
}

export function describeRecurrence(rrule: string): string {
  if (rrule === 'FREQ=DAILY') return '毎日';
  if (rrule === 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR') return '平日毎日';
  const w = /FREQ=WEEKLY;BYDAY=(.+)/.exec(rrule);
  if (w) return '毎週' + w[1].split(',').map((d) => WD_LABEL[RRULE_DAY.indexOf(d)]).join('・') + '曜';
  if (rrule === 'FREQ=MONTHLY;BYMONTHDAY=-1') return '毎月末';
  const mo = /FREQ=MONTHLY;BYMONTHDAY=(\d+)/.exec(rrule);
  if (mo) return `毎月${mo[1]}日`;
  const y = /FREQ=YEARLY;BYMONTH=(\d+);BYMONTHDAY=(\d+)/.exec(rrule);
  if (y) return `毎年${y[1]}/${y[2]}`;
  return '繰り返し';
}
