// FORM のデータ（すべて端末内の IndexedDB に保存。外部には送らない）
//
// - pages: 1日1ページのジャーナル（id = 'YYYY-MM-DD'）
// - items: ジャーナルから承認した予定・タスク・買い物・目標・習慣・アイデア
// - decisions: 解析で見つけた候補への判断（承認/無視）。同じ候補を何度も出さないため
// - notes: 旧版（つづり/魔法のノート）のメモ。移行元として残すだけで、画面では使わない

import Dexie, { type Table } from 'dexie';
import type { Category } from './pipeline/dictionary';

export type ItemKind = 'event' | 'task' | 'shopping' | 'goal' | 'habit' | 'idea';
export type Growth = 'fitness' | 'learning' | 'finance' | 'lifestyle';

export interface Page {
  id: string; // YYYY-MM-DD
  text: string;
  createdAt: number;
  updatedAt: number;
}

export type ItemStatus = 'suggested' | 'active' | 'done' | 'dismissed';

export interface Item {
  id: string;
  noteId: string; // 元になったページの id（旧版ではメモの id）
  kind: ItemKind;
  title: string;
  start?: number;
  end?: number;
  due?: number;
  date?: number; // 並べ替え用（start か due）
  allDay: boolean;
  recurrence?: string;
  alarms: number[];
  status: ItemStatus;
  auto: boolean;
  acknowledged: boolean;
  addedToCalendar: boolean; // iPhone のアプリ（カレンダー等）に送った
  sentTo?: Array<'calendar' | 'reminder' | 'alarm' | 'ics'>;
  confidence: number;
  createdAt: number;
  note?: string; // 「帰りに」など、時刻にできなかった情報
  sentence?: string; // 元の文
  growth?: Growth;
  candidateKey?: string;
}

export interface Decision {
  key: string; // 候補のキー
  pageId: string;
  status: 'approved' | 'ignored';
  itemId?: string;
  at: number;
}

/** 旧版のメモ（移行元） */
export interface Note {
  id: string;
  rawText: string;
  title: string;
  category: Category;
  createdAt: number;
  updatedAt: number;
  [k: string]: unknown;
}

export interface Word {
  id?: number;
  word: string;
  category?: Category;
  tag?: string;
}

export const dayId = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayFromId = (id: string) => {
  const [y, m, d] = id.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** 旧版のメモを、日ごとに1ページへまとめる（時刻順・空行区切り） */
export function notesToPages(notes: Note[]): Page[] {
  const byDay = new Map<string, Note[]>();
  for (const n of [...notes].sort((a, b) => a.createdAt - b.createdAt)) {
    const id = dayId(new Date(n.createdAt));
    byDay.set(id, [...(byDay.get(id) ?? []), n]);
  }
  return [...byDay].map(([id, ns]) => ({
    id,
    text: ns.map((n) => n.rawText.trim()).filter(Boolean).join('\n\n'),
    createdAt: ns[0].createdAt,
    updatedAt: Math.max(...ns.map((n) => n.updatedAt ?? n.createdAt)),
  }));
}

class FormDB extends Dexie {
  pages!: Table<Page, string>;
  items!: Table<Item, string>;
  decisions!: Table<Decision, string>;
  notes!: Table<Note, string>;
  words!: Table<Word, number>;

  constructor() {
    super('magicnote'); // 既存データを引き継ぐため、DB名は旧版のまま
    this.version(1).stores({
      notes: 'id, createdAt, updatedAt, category, *tags, *people, pinned',
      items: 'id, noteId, kind, status, date, createdAt',
      words: '++id, word',
    });
    this.version(2)
      .stores({
        pages: 'id, updatedAt',
        decisions: 'key, pageId',
        items: 'id, noteId, kind, status, date, createdAt, candidateKey',
      })
      .upgrade(async (tx) => {
        const notes = (await tx.table('notes').toArray()) as Note[];
        const pages = notesToPages(notes);
        await tx.table('pages').bulkPut(pages);
        const dayOf = new Map(notes.map((n) => [n.id, dayId(new Date(n.createdAt))]));
        await tx.table('items').toCollection().modify((i: Item) => {
          i.noteId = dayOf.get(i.noteId) ?? i.noteId;
        });
      });
  }
}

export const db = new FormDB();

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

// ---------- ページ ----------
export async function savePage(id: string, text: string): Promise<void> {
  const now = Date.now();
  const existing = await db.pages.get(id);
  if (existing) {
    if (existing.text !== text) await db.pages.update(id, { text, updatedAt: now });
  } else if (text.trim()) {
    await db.pages.add({ id, text, createdAt: now, updatedAt: now });
  }
}

export interface DeletedPage {
  page: Page;
  items: Item[];
  decisions: Decision[];
}

export async function deletePage(id: string): Promise<DeletedPage | null> {
  return db.transaction('rw', db.pages, db.items, db.decisions, async () => {
    const page = await db.pages.get(id);
    if (!page) return null;
    const items = await db.items.where('noteId').equals(id).toArray();
    const decisions = await db.decisions.where('pageId').equals(id).toArray();
    await db.items.bulkDelete(items.map((i) => i.id));
    await db.decisions.bulkDelete(decisions.map((d) => d.key));
    await db.pages.delete(id);
    return { page, items, decisions };
  });
}

export async function restorePage(d: DeletedPage): Promise<void> {
  await db.transaction('rw', db.pages, db.items, db.decisions, async () => {
    await db.pages.put(d.page);
    await db.items.bulkPut(d.items);
    await db.decisions.bulkPut(d.decisions);
  });
}

export const updateItem = (id: string, patch: Partial<Item>) => db.items.update(id, patch);

// ---------- バックアップ ----------
export interface Backup {
  app: 'form' | 'magicnote';
  version: 1 | 2;
  exportedAt: string;
  pages?: Page[];
  notes?: Note[];
  items: Item[];
  decisions?: Decision[];
  words?: Word[];
}

export async function exportAll(): Promise<Backup> {
  return {
    app: 'form',
    version: 2,
    exportedAt: new Date().toISOString(),
    pages: await db.pages.toArray(),
    items: await db.items.toArray(),
    decisions: await db.decisions.toArray(),
    words: await db.words.toArray(),
  };
}

/** 読み込み（FORM の形式と、旧版「つづり/魔法のノート」の形式の両方） */
export async function importAll(data: Backup): Promise<number> {
  if (data.app !== 'form' && data.app !== 'magicnote') throw new Error('FORM のバックアップではありません');
  let pages = data.pages ?? [];
  let items = data.items ?? [];
  if (!data.pages && data.notes) {
    pages = notesToPages(data.notes);
    const dayOf = new Map(data.notes.map((n) => [n.id, dayId(new Date(n.createdAt))]));
    items = items.map((i) => ({ ...i, noteId: dayOf.get(i.noteId) ?? i.noteId }));
  }
  await db.transaction('rw', db.pages, db.items, db.decisions, async () => {
    for (const p of pages) {
      const cur = await db.pages.get(p.id);
      if (!cur) await db.pages.add(p);
      else if (!cur.text.includes(p.text)) await db.pages.update(p.id, { text: `${cur.text}\n\n${p.text}`.trim(), updatedAt: Date.now() });
    }
    await db.items.bulkPut(items);
    await db.decisions.bulkPut(data.decisions ?? []);
  });
  return pages.length;
}

export async function deleteEverything(): Promise<void> {
  await db.transaction('rw', [db.pages, db.items, db.decisions, db.notes, db.words], async () => {
    await Promise.all([db.pages.clear(), db.items.clear(), db.decisions.clear(), db.notes.clear(), db.words.clear()]);
  });
}
