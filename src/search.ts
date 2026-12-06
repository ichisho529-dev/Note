// 検索: 「先月の田中さん」のような話し言葉を、期間・分類・キーワードの条件に分けて探す。

import { normalizeForSearch } from './pipeline/normalize';
import { addDays, startOfDay } from './pipeline/dateParserJa';
import { CATEGORY_LABEL, type Category } from './pipeline/dictionary';
import type { Item, Note } from './db';

export interface Query {
  from?: number;
  to?: number;
  periodLabel?: string;
  category?: Category;
  terms: string[];
}

const CATEGORY_WORDS: Record<string, Category> = {
  予定: 'event', スケジュール: 'event', タスク: 'task', やること: 'task', todo: 'task', 買い物: 'shopping',
  アイデア: 'idea', アイディア: 'idea', 日記: 'journal', お金: 'money', 参考: 'reference', リンク: 'reference',
};

function period(word: string, now: Date): [number, number] | null {
  const today = startOfDay(now);
  const y = now.getFullYear();
  const m = now.getMonth();
  const monday = addDays(today, -((now.getDay() + 6) % 7));
  switch (word) {
    case '今日': return [+today, +addDays(today, 1)];
    case '昨日': return [+addDays(today, -1), +today];
    case '明日': return [+addDays(today, 1), +addDays(today, 2)];
    case '今週': return [+monday, +addDays(monday, 7)];
    case '先週': return [+addDays(monday, -7), +monday];
    case '来週': return [+addDays(monday, 7), +addDays(monday, 14)];
    case '今月': return [+new Date(y, m, 1), +new Date(y, m + 1, 1)];
    case '先月': return [+new Date(y, m - 1, 1), +new Date(y, m, 1)];
    case '来月': return [+new Date(y, m + 1, 1), +new Date(y, m + 2, 1)];
    case '今年': return [+new Date(y, 0, 1), +new Date(y + 1, 0, 1)];
    case '去年': case '昨年': return [+new Date(y - 1, 0, 1), +new Date(y, 0, 1)];
    case '最近': return [+addDays(today, -14), +addDays(today, 1)];
  }
  const season = /^(去年|今年)?の?(春|夏|秋|冬)$/.exec(word);
  if (season) {
    const yy = season[1] === '去年' ? y - 1 : y;
    const [s, e] = ({ 春: [2, 5], 夏: [5, 8], 秋: [8, 11], 冬: [11, 14] } as Record<string, number[]>)[season[2]];
    return [+new Date(yy, s, 1), +new Date(yy, e, 1)];
  }
  const mo = /^(\d{1,2})月$/.exec(word);
  if (mo) {
    const mm = +mo[1] - 1;
    const yy = mm > m ? y - 1 : y;
    return [+new Date(yy, mm, 1), +new Date(yy, mm + 1, 1)];
  }
  return null;
}

export function parseQuery(input: string, now = new Date()): Query {
  const q: Query = { terms: [] };
  let text = input.normalize('NFKC');
  // 「去年の夏」は分ける前にまとめて読む
  const season = /(去年|今年)?の?(春|夏|秋|冬)(?!休|服|物)/.exec(text);
  if (season) {
    const p = period(`${season[1] ?? ''}${season[2]}`, now);
    if (p) {
      [q.from, q.to] = p;
      q.periodLabel = season[0];
      text = text.replace(season[0], ' ');
    }
  }
  const tokens = text
    .split(/[\s、,]+|(?<=今日|昨日|明日|今週|先週|来週|今月|先月|来月|今年|去年|昨年|最近|春|夏|秋|冬|月)の|の(?=予定|タスク|買い物|アイデア|日記|メモ)/)
    .map((t) => t?.trim())
    .filter(Boolean) as string[];
  for (const t of tokens) {
    const p = period(t, now);
    if (p && !q.from) {
      [q.from, q.to] = p;
      q.periodLabel = t;
      continue;
    }
    const cat = CATEGORY_WORDS[t.toLowerCase()];
    if (cat && !q.category) {
      q.category = cat;
      continue;
    }
    if (t === 'メモ') continue;
    q.terms.push(normalizeForSearch(t.replace(/^(の|に|を|は)+|(の|に|を|は|関係|関連|について)+$/g, '')));
  }
  q.terms = q.terms.filter(Boolean);
  return q;
}

export interface Hit {
  note: Note;
  score: number;
}

export function search(notes: Note[], items: Item[], input: string, now = new Date()): Hit[] {
  const q = parseQuery(input, now);
  if (!q.terms.length && !q.from && !q.category) return [];
  const itemsByNote = new Map<string, Item[]>();
  for (const i of items) itemsByNote.set(i.noteId, [...(itemsByNote.get(i.noteId) ?? []), i]);

  const hits: Hit[] = [];
  for (const note of notes) {
    if (q.category && note.category !== q.category && !(itemsByNote.get(note.id) ?? []).some((i) => i.kind === q.category)) continue;
    if (q.from !== undefined && q.to !== undefined) {
      const inRange = (t?: number) => t !== undefined && t >= q.from! && t < q.to!;
      if (!inRange(note.createdAt) && !(itemsByNote.get(note.id) ?? []).some((i) => inRange(i.date))) continue;
    }
    const hay = normalizeForSearch([note.title, note.rawText, ...note.tags, ...note.people, CATEGORY_LABEL[note.category]].join(' '));
    let score = 1;
    let ok = true;
    for (const term of q.terms) {
      if (hay.includes(term)) {
        score += 2 + (normalizeForSearch(note.title).includes(term) ? 2 : 0) + (note.tags.some((t) => normalizeForSearch(t) === term) ? 2 : 0);
        continue;
      }
      // 部分一致（2文字ずつ）: 表記ゆれ対策
      const grams = term.length >= 3 ? [...Array(term.length - 1)].map((_, i) => term.slice(i, i + 2)) : [];
      const matched = grams.filter((g) => hay.includes(g)).length;
      if (grams.length && matched / grams.length >= 0.6) score += matched / grams.length;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (note.pinned) score += 0.5;
    score += Math.max(0, 1 - (now.getTime() - note.createdAt) / (90 * 86400000)) * 0.5; // 新しいほど少し上
    hits.push({ note, score });
  }
  return hits.sort((a, b) => b.score - a.score || b.note.createdAt - a.note.createdAt);
}
