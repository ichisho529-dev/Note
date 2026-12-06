import Dexie, { type Table } from 'dexie';
import { analyze, type Analysis, type ItemKind, type PlannedItem } from './pipeline/analyze';
import { normalize } from './pipeline/normalize';
import { parseDate } from './pipeline/dateParserJa';
import type { Category } from './pipeline/dictionary';
import { getSettings } from './settings';

export interface Note {
  id: string;
  rawText: string;
  title: string;
  category: Category;
  confidence: number;
  tags: string[];
  people: string[];
  amounts: number[];
  urls: string[];
  vague: string | null;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  userEdited: boolean; // 分類をユーザーが直した
}

export type ItemStatus = 'suggested' | 'active' | 'done' | 'dismissed';

export interface Item {
  id: string;
  noteId: string;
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
  auto: boolean; // 自動で登録した
  acknowledged: boolean; // 「自動でやったこと」を確認済み
  addedToCalendar: boolean; // iPhone のアプリ（カレンダー等）に送った
  sentTo?: Array<'calendar' | 'reminder' | 'alarm' | 'ics'>;
  confidence: number;
  createdAt: number;
}

export interface Word {
  id?: number;
  word: string;
  category?: Category;
  tag?: string;
}

class MagicNoteDB extends Dexie {
  notes!: Table<Note, string>;
  items!: Table<Item, string>;
  words!: Table<Word, number>;

  constructor() {
    super('magicnote');
    this.version(1).stores({
      notes: 'id, createdAt, updatedAt, category, *tags, *people, pinned',
      items: 'id, noteId, kind, status, date, createdAt',
      words: '++id, word',
    });
  }
}

export const db = new MagicNoteDB();

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

async function runAnalysis(text: string, forceCategory?: Category): Promise<Analysis> {
  const learned = await db.words.toArray();
  return analyze(text, { weekStart: getSettings().weekStart, learned, forceCategory });
}

/** 自動化レベルと確信度から、登録するか提案にとどめるかを決める */
function initialStatus(p: PlannedItem, forced: boolean): { status: ItemStatus; auto: boolean } | null {
  const level = getSettings().automation;
  if (level === 'off' && !forced) return null;
  if (forced) return { status: 'active', auto: false };
  const threshold = p.kind === 'shopping' ? 0.55 : 0.7;
  if (level === 'auto' && p.confidence >= threshold) return { status: 'active', auto: true };
  return { status: 'suggested', auto: false };
}

function toItem(noteId: string, p: PlannedItem, forced: boolean): Item | null {
  const st = initialStatus(p, forced);
  if (!st) return null;
  const start = p.start?.getTime();
  const due = p.due?.getTime();
  return {
    id: uid(),
    noteId,
    kind: p.kind,
    title: p.title,
    start,
    end: p.end?.getTime(),
    due,
    date: start ?? due,
    allDay: p.allDay,
    recurrence: p.recurrence,
    alarms: p.alarms,
    ...st,
    acknowledged: false,
    addedToCalendar: false,
    confidence: p.confidence,
    createdAt: Date.now(),
  };
}

export async function createNote(rawText: string, forceCategory?: Category): Promise<{ note: Note; items: Item[]; analysis: Analysis }> {
  const a = await runAnalysis(rawText, forceCategory);
  const now = Date.now();
  const note: Note = {
    id: uid(),
    rawText,
    title: a.title,
    category: a.category,
    confidence: a.confidence,
    tags: a.tags,
    people: a.people,
    amounts: a.amounts,
    urls: a.urls,
    vague: a.vague,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    userEdited: !!forceCategory,
  };
  const items = a.items.map((p) => toItem(note.id, p, !!forceCategory)).filter((i): i is Item => !!i);
  await db.transaction('rw', db.notes, db.items, async () => {
    await db.notes.add(note);
    await db.items.bulkAdd(items);
  });
  return { note, items, analysis: a };
}

/** 本文や分類が変わったときに解析し直す。ユーザーが手を付けた予定・タスクは残す */
async function reanalyze(note: Note, forceCategory?: Category): Promise<void> {
  const a = await runAnalysis(note.rawText, forceCategory ?? (note.userEdited ? note.category : undefined));
  const existing = await db.items.where('noteId').equals(note.id).toArray();
  const keep = existing.filter((i) => i.status === 'done' || i.addedToCalendar || (i.status === 'active' && !i.auto));
  const drop = existing.filter((i) => !keep.includes(i));
  const fresh = a.items
    .filter((p) => !keep.some((k) => k.kind === p.kind && k.title === p.title))
    .map((p) => toItem(note.id, p, !!forceCategory))
    .filter((i): i is Item => !!i);
  await db.transaction('rw', db.notes, db.items, async () => {
    await db.items.bulkDelete(drop.map((i) => i.id));
    await db.items.bulkAdd(fresh);
    await db.notes.update(note.id, {
      title: a.title,
      category: a.category,
      confidence: a.confidence,
      tags: note.userEdited ? note.tags : a.tags,
      people: a.people,
      amounts: a.amounts,
      urls: a.urls,
      vague: a.vague,
      updatedAt: Date.now(),
    });
  });
}

export async function updateNoteText(id: string, rawText: string): Promise<void> {
  const note = await db.notes.get(id);
  if (!note || note.rawText === rawText) return;
  note.rawText = rawText;
  await db.notes.update(id, { rawText });
  await reanalyze(note);
}

/** 分類を直す → 次から同じ言葉を含むメモはその分類に（学習） */
export async function setCategory(id: string, category: Category): Promise<void> {
  const note = await db.notes.get(id);
  if (!note) return;
  await db.notes.update(id, { category, userEdited: true });
  await learn(note.title, { category });
  await reanalyze({ ...note, category, userEdited: true }, category);
}

export async function setTags(id: string, tags: string[]): Promise<void> {
  const note = await db.notes.get(id);
  if (!note) return;
  const added = tags.filter((t) => !note.tags.includes(t));
  await db.notes.update(id, { tags, userEdited: true, updatedAt: Date.now() });
  for (const tag of added) await learn(note.title, { tag });
}

const STOP = /^(する|した|して|やる|こと|もの|ため|よう|これ|それ|あれ|今日|明日|まで|から)$/;
async function learn(title: string, value: { category?: Category; tag?: string }) {
  const words = title
    .split(/[\sのにをはがでとへや、,。・:：!?！？「」()]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && w.length <= 12 && !/^\d+$/.test(w) && !STOP.test(w));
  for (const word of words.slice(0, 3)) {
    const existing = await db.words.where('word').equals(word).first();
    if (existing) await db.words.update(existing.id!, { ...value });
    else await db.words.add({ word, ...value });
  }
}

export interface Deleted {
  note: Note;
  items: Item[];
}

/** 削除して、元に戻すためのコピーを返す */
export async function deleteNote(id: string): Promise<Deleted | null> {
  return db.transaction('rw', db.notes, db.items, async () => {
    const note = await db.notes.get(id);
    if (!note) return null;
    const items = await db.items.where('noteId').equals(id).toArray();
    await db.items.where('noteId').equals(id).delete();
    await db.notes.delete(id);
    return { note, items };
  });
}

export async function restoreNote(d: Deleted): Promise<void> {
  await db.transaction('rw', db.notes, db.items, async () => {
    await db.notes.put(d.note);
    await db.items.bulkPut(d.items);
  });
}

export async function togglePin(id: string): Promise<void> {
  const n = await db.notes.get(id);
  if (n) await db.notes.update(id, { pinned: !n.pinned });
}

export const updateItem = (id: string, patch: Partial<Item>) => db.items.update(id, patch);

/** 「今度」などで日にちが決まらなかったメモに、あとから日にちを決めて予定にする（本文は変えない） */
export async function scheduleVague(noteId: string, hint: string): Promise<Item | null> {
  const note = await db.notes.get(noteId);
  if (!note) return null;
  const a = await runAnalysis(`${note.rawText}\n${hint}`);
  const title = (note.title.replace(note.vague ?? '', '').trim() || note.title).slice(0, 30);
  let p = a.items.find((i) => i.kind !== 'shopping' && (i.start || i.due));
  if (!p) {
    const d = parseDate(normalize(hint), { weekStart: getSettings().weekStart });
    if (!d) return null;
    p = { kind: 'event', title, start: d.start, allDay: !d.hasTime, alarms: d.hasTime ? [60] : [-540], confidence: 1 };
  } else {
    p = { ...p, title };
  }
  const item = toItem(noteId, p, true)!;
  await db.items.add(item);
  await db.notes.update(noteId, { vague: null });
  return item;
}

/** メモからタスクを手で作る（期限なし） */
export async function addManualItem(noteId: string, kind: ItemKind, title: string): Promise<void> {
  const item = toItem(noteId, { kind, title, allDay: true, alarms: [], confidence: 1 }, true);
  if (item) await db.items.add(item);
}

/** 買い物リストに直接追加 */
export async function addShoppingItem(title: string): Promise<void> {
  await createNote(title, 'shopping');
}

// ---------- バックアップ ----------
export interface Backup {
  app: 'magicnote';
  version: 1;
  exportedAt: string;
  notes: Note[];
  items: Item[];
  words: Word[];
}

export async function exportAll(): Promise<Backup> {
  return {
    app: 'magicnote',
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: await db.notes.toArray(),
    items: await db.items.toArray(),
    words: await db.words.toArray(),
  };
}

export async function importAll(data: Backup): Promise<number> {
  if (data.app !== 'magicnote' || !Array.isArray(data.notes)) throw new Error('つづりのバックアップではありません');
  await db.transaction('rw', db.notes, db.items, db.words, async () => {
    await db.notes.bulkPut(data.notes);
    await db.items.bulkPut(data.items ?? []);
    for (const w of data.words ?? []) {
      const { id: _id, ...rest } = w;
      if (!(await db.words.where('word').equals(rest.word).first())) await db.words.add(rest);
    }
  });
  return data.notes.length;
}

export async function deleteEverything(): Promise<void> {
  await db.transaction('rw', db.notes, db.items, db.words, async () => {
    await db.notes.clear();
    await db.items.clear();
    await db.words.clear();
  });
}
