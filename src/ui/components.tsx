import type { ComponentChildren } from 'preact';
import { CATEGORY_ICON, CATEGORY_LABEL } from '../pipeline/dictionary';
import { updateItem, type Item, type Note } from '../db';
import { useState } from 'preact/hooks';
import { shareIcs } from '../calendar/open';
import { defaultTarget, isReady, sendTo, TARGET_LABEL, targetsFor, type Target } from '../integrations/shortcuts';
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

export function ItemRow({ item, showNoteLink = true, compact = false }: { item: Item; showNoteLink?: boolean; compact?: boolean }) {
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

  return (
    <div class={`item-row ${compact ? 'compact' : ''} ${done ? 'done' : ''} ${item.status === 'suggested' ? 'suggested' : ''}`} onClick={(e) => compact && e.stopPropagation()}>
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
        {item.status === 'active' && hasDate && item.kind !== 'shopping' && !done && <SendButtons item={item} onDismiss={dismiss} />}
        {item.status === 'active' && item.auto && !item.acknowledged && !(hasDate && item.kind !== 'shopping') && (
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

/** iPhone のカレンダー・リマインダー・アラームに送るボタン */
export function SendButtons({ item, onDismiss }: { item: Item; onDismiss?: () => void }) {
  const [open, setOpen] = useState(false);
  const primary = defaultTarget(item);
  const sent = item.sentTo ?? [];
  const send = async (t: Target) => {
    setOpen(false);
    if (!isReady(t)) {
      toast('最初に1回だけ、iPhoneのショートカットの準備が必要です');
      go('settings/link');
      return;
    }
    await sendTo(item, t);
  };
  const share = async () => {
    setOpen(false);
    try {
      await shareIcs(item);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('共有できませんでした');
    }
  };
  return (
    <span class="send">
      <button class={`btn small ${sent.includes(primary) ? 'ghost' : 'cal'}`} onClick={() => send(primary)}>
        {sent.includes(primary) ? `✓ ${TARGET_LABEL[primary].slice(2)}済み` : `${TARGET_LABEL[primary]}へ`}
      </button>
      <button class="btn small ghost more" onClick={() => setOpen(!open)} aria-label="ほかの登録先">⋯</button>
      {open && (
        <span class="send-menu">
          {targetsFor(item).map((t) => (
            <button onClick={() => send(t)}>
              {TARGET_LABEL[t]}に登録{sent.includes(t) ? '（済み）' : ''}
            </button>
          ))}
          <button onClick={share}>📄 ファイル(.ics)で共有</button>
          {onDismiss && (
            <button onClick={() => { setOpen(false); onDismiss(); }}>🗑 予定にしない（取り消す）</button>
          )}
        </span>
      )}
    </span>
  );
}
