import type { ComponentChildren } from 'preact';
import { CATEGORY_ICON, CATEGORY_LABEL } from '../pipeline/dictionary';
import { updateItem, type Item, type Note } from '../db';
import { openInCalendar, saveIcsFile } from '../calendar/open';
import { ago, itemWhen } from './format';
import { go, toast } from './hooks';

export function Section(props: { title: string; count?: number; children: ComponentChildren; action?: ComponentChildren }) {
  return (
    <section class="section">
      <div class="section-head">
        <h2>
          {props.title}
          {props.count !== undefined && <span class="count">{props.count}</span>}
        </h2>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

export function Empty(props: { children: ComponentChildren }) {
  return <p class="empty">{props.children}</p>;
}

export function NoteCard({ note, items = [] }: { note: Note; items?: Item[] }) {
  const firstItem = items.find((i) => i.status !== 'dismissed' && (i.start ?? i.due) !== undefined);
  const body = note.rawText.trim();
  const showBody = body !== note.title && body.length > note.title.length + 2;
  return (
    <button class="note-card" onClick={() => go(`note/${note.id}`)}>
      <span class="note-icon" aria-label={CATEGORY_LABEL[note.category]}>{CATEGORY_ICON[note.category]}</span>
      <span class="note-main">
        <span class="note-title">
          {note.pinned && <span class="pin">📌</span>}
          {note.title || '（空のメモ）'}
        </span>
        {showBody && <span class="note-body">{body}</span>}
        <span class="note-meta">
          {firstItem && <span class="when">{itemWhen(firstItem)}</span>}
          {note.tags.map((t) => <span class="tag">#{t}</span>)}
          {note.people.map((p) => <span class="tag person">👤{p}</span>)}
          <span class="ago">{ago(note.createdAt)}</span>
        </span>
      </span>
    </button>
  );
}

const KIND_ICON = { event: '📅', task: '☑️', shopping: '🛒' } as const;
const KIND_LABEL = { event: '予定', task: 'タスク', shopping: '買い物' } as const;

export function ItemRow({ item, showNoteLink = true }: { item: Item; showNoteLink?: boolean }) {
  const done = item.status === 'done';
  const canCheck = item.kind !== 'event' && item.status !== 'suggested';
  const hasDate = (item.start ?? item.due) !== undefined;

  const toggleDone = () => updateItem(item.id, { status: done ? 'active' : 'done', acknowledged: true });
  const confirm = async () => {
    await updateItem(item.id, { status: 'active', acknowledged: true });
    toast(`${KIND_LABEL[item.kind]}に登録しました`);
  };
  const dismiss = async () => {
    const prev = { status: item.status, acknowledged: item.acknowledged };
    await updateItem(item.id, { status: 'dismissed', acknowledged: true });
    toast('取り消しました', { label: '元に戻す', run: () => updateItem(item.id, prev) });
  };
  const addToCalendar = async () => {
    try {
      await openInCalendar(item);
    } catch (e) {
      console.error(e);
      toast('カレンダーを開けませんでした。ファイルとして保存します');
      await saveIcsFile(item);
    }
  };

  return (
    <div class={`item-row ${done ? 'done' : ''} ${item.status === 'suggested' ? 'suggested' : ''}`}>
      {canCheck ? (
        <button class={`check ${done ? 'on' : ''}`} onClick={toggleDone} aria-label={done ? '未完了に戻す' : '完了にする'}>
          {done ? '✓' : ''}
        </button>
      ) : (
        <span class="item-icon">{KIND_ICON[item.kind]}</span>
      )}
      <div class="item-main" onClick={() => showNoteLink && go(`note/${item.noteId}`)}>
        <div class="item-title">{item.title}</div>
        {hasDate && <div class="item-when">{itemWhen(item)}</div>}
        {item.status === 'suggested' && <div class="item-hint">{KIND_LABEL[item.kind]}にしますか？</div>}
      </div>
      <div class="item-actions">
        {item.status === 'suggested' && (
          <>
            <button class="btn small primary" onClick={confirm}>登録</button>
            <button class="btn small ghost" onClick={dismiss}>いらない</button>
          </>
        )}
        {item.status === 'active' && hasDate && item.kind !== 'shopping' && !done && (
          <button class={`btn small ${item.addedToCalendar ? 'ghost' : 'cal'}`} onClick={addToCalendar} title="iPhoneのカレンダーに追加（通知つき）">
            {item.addedToCalendar ? '追加済み' : '📅 カレンダーへ'}
          </button>
        )}
        {item.status === 'active' && item.auto && !item.acknowledged && (
          <button class="btn small ghost" onClick={dismiss}>取り消す</button>
        )}
      </div>
    </div>
  );
}

export function Chip(props: { active?: boolean; onClick?: () => void; children: ComponentChildren }) {
  return (
    <button class={`chip ${props.active ? 'active' : ''}`} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
