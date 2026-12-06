// 検索: 「先月の田中さん」のような話し言葉を、期間・種類・キーワードの条件に分けて探す。

import { normalizeForSearch } from './pipeline/normalize';
import { addDays, startOfDay } from './pipeline/dateParserJa';
import type { Category } from './pipeline/dictionary';
import { dayFromId, type Item, type Page } from './db';

export interface Query {
  from?: number;
  to?: number;
  periodLabel?: string;
  category?: Category;
  terms: string[];
}

const CATEGORY_WORDS: Record<string, Category> = {
  予定: 'event', スケジュール: 'event', タスク: 'task', やること: 'task', todo: 'task', 買い物: 'shopping',
  アイデア: 'idea', アイディア: 'idea',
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
  page: Page;
  score: number;
  snippet: string;
}

/** 見つかった言葉のまわりを短く切り出す */
export function snippetOf(text: string, terms: string[], len = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const norm = normalizeForSearch(flat);
  const at = terms.map((t) => norm.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const from = Math.max(0, at - 15);
  return (from > 0 ? '…' : '') + flat.slice(from, from + len) + (from + len < flat.length ? '…' : '');
}

/** ページ（1日1ページ）を探す。期間はページの日付と、そこから作った予定の日付で見る */
export function search(pages: Page[], items: Item[], input: string, now = new Date()): Hit[] {
  const q = parseQuery(input, now);
  if (!q.terms.length && !q.from && !q.category) return [];
  const itemsByPage = new Map<string, Item[]>();
  for (const i of items) itemsByPage.set(i.noteId, [...(itemsByPage.get(i.noteId) ?? []), i]);

  const hits: Hit[] = [];
  for (const page of pages) {
    const its = (itemsByPage.get(page.id) ?? []).filter((i) => i.status !== 'dismissed');
    if (q.category && !its.some((i) => i.kind === q.category) && !(q.category === 'journal')) continue;
    if (q.from !== undefined && q.to !== undefined) {
      const inRange = (t?: number) => t !== undefined && t >= q.from! && t < q.to!;
      if (!inRange(+dayFromId(page.id)) && !its.some((i) => inRange(i.date))) continue;
    }
    const hay = normalizeForSearch([page.text, ...its.map((i) => i.title)].join(' '));
    let score = 1;
    let ok = true;
    for (const term of q.terms) {
      if (hay.includes(term)) {
        score += 2 + (its.some((i) => normalizeForSearch(i.title).includes(term)) ? 1 : 0);
        continue;
      }
      // 部分一致（2文字ずつ）: 表記ゆれ対策
      const grams = term.length >= 3 ? [...Array(term.length - 1)].map((_, i) => term.slice(i, i + 2)) : [];
      const matched = grams.filter((g) => hay.includes(g)).length;
      if (grams.length && matched / grams.length >= 0.6) score += matched / grams.length;
      else { ok = false; break; }
    }
    if (!ok) continue;
    score += Math.max(0, 1 - (now.getTime() - +dayFromId(page.id)) / (90 * 86400000)) * 0.5; // 新しいほど少し上
    hits.push({ page, score, snippet: snippetOf(page.text, q.terms) });
  }
  return hits.sort((a, b) => b.score - a.score || b.page.id.localeCompare(a.page.id));
}
