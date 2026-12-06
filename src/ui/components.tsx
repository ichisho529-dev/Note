import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { dayFromId, updateItem, type Item, type Page } from '../db';
import { shareIcs } from '../calendar/open';
import { defaultTarget, isReady, sendTo, TARGET_LABEL, targetsFor, type Target } from '../integrations/shortcuts';
import { KIND_LABEL } from '../pipeline/extract';
import { itemWhen, WD } from './format';
import { go, toast } from './hooks';
import { IconCheck, IconMore } from './icons';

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

export function PageHead(props: { eyebrow?: ComponentChildren; title: ComponentChildren; sub?: ComponentChildren; actions?: ComponentChildren; back?: { label: string; to: string } }) {
  return (
    <header class="page-head">
      {props.back && (
        <button class="back" onClick={() => go(props.back!.to)}>
          ‹ {props.back.label}
        </button>
      )}
      <div class="page-head-row">
        <div>
          {props.eyebrow && <div class="eyebrow">{props.eyebrow}</div>}
          <h1>{props.title}</h1>
          {props.sub && <div class="page-sub">{props.sub}</div>}
        </div>
        {props.actions && <div class="head-actions">{props.actions}</div>}
      </div>
    </header>
  );
}

/** 過去のページのカード */
export function PageCard({ page, snippet }: { page: Page; snippet?: string }) {
  const d = dayFromId(page.id);
  const text = snippet ?? page.text.replace(/\s+/g, ' ').trim();
  return (
    <button class="day-card" onClick={() => go(`day/${page.id}`)}>
      <span class="day-date">
        <span class="day-num">{d.getDate()}</span>
        <span class="day-wd">{WD[d.getDay()]}</span>
      </span>
      <span class="day-text">{text || '（空のページ）'}</span>
    </button>
  );
}

export function ItemRow({ item, showSource = true }: { item: Item; showSource?: boolean }) {
  const done = item.status === 'done';
  const canCheck = item.kind === 'task' || item.kind === 'shopping';
  const hasDate = (item.start ?? item.due) !== undefined;

  const toggleDone = () => updateItem(item.id, { status: done ? 'active' : 'done', acknowledged: true });

  return (
    <div class={`item-row ${done ? 'done' : ''}`}>
      {canCheck ? (
        <button class={`check ${done ? 'on' : ''}`} onClick={toggleDone} aria-label={done ? '未完了に戻す' : '完了にする'}>
          {done && <IconCheck size={14} />}
        </button>
      ) : (
        <span class={`kind-dot ${item.kind}`} aria-hidden="true" />
      )}
      <div class="item-main" onClick={() => showSource && go(`day/${item.noteId}`)}>
        <div class="item-title">{item.title}</div>
        <div class="item-when">
          <span class="kind-label">{KIND_LABEL[item.kind]}</span>
          {hasDate && ` · ${itemWhen(item)}`}
        </div>
      </div>
      {hasDate && !done && item.kind !== 'shopping' && item.kind !== 'goal' && item.kind !== 'habit' && item.kind !== 'idea' && (
        <div class="item-actions">
          <SendButtons item={item} />
        </div>
      )}
    </div>
  );
}

/** iPhone のカレンダー・リマインダー・アラームに送るボタン（ユーザーが押したときだけ送る） */
export function SendButtons({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const primary = defaultTarget(item, item.sentence ?? '');
  const sent = item.sentTo ?? [];
  const send = async (t: Target) => {
    setOpen(false);
    if (!isReady(t)) {
      toast('最初に1回だけ、iPhoneのショートカットの準備が必要です');
      go('profile/link');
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
      <button class={`btn small ${sent.includes(primary) ? 'ghost' : 'outline'}`} onClick={() => send(primary)}>
        {sent.includes(primary) ? `✓ ${TARGET_LABEL[primary]}` : `${TARGET_LABEL[primary]}へ`}
      </button>
      <button class="btn small ghost more" onClick={() => setOpen(!open)} aria-label="ほかの登録先">
        <IconMore size={18} />
      </button>
      {open && (
        <>
          <span class="menu-bg" onClick={() => setOpen(false)} />
          <span class="send-menu">
            {targetsFor(item).map((t) => (
              <button onClick={() => send(t)}>
                {TARGET_LABEL[t]}に登録{sent.includes(t) ? '（済み）' : ''}
              </button>
            ))}
            <button onClick={share}>ファイル（.ics）で共有</button>
          </span>
        </>
      )}
    </span>
  );
}
