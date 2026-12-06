// 確認画面: FORM が見つけた候補を、ユーザーが1つずつ「承認」か「無視」する。
// 承認したものだけが予定・タスクなどになる（勝手には作らない）。分からない点は空欄のまま聞く。

import { useState } from 'preact/hooks';
import { db, dayFromId, type Decision, type Item, type Page } from '../db';
import { KIND_LABEL, type Candidate, type CandidateKind } from '../pipeline/extract';
import { approve, candidatesFor, defaultEdits, ignore, undoDecision, type Edits } from '../review';
import { Empty, ItemRow, PageHead, Section } from './components';
import { WD } from './format';
import { go, toast, useLive, useSettings } from './hooks';
import { defaultTarget, isReady, sendMany, TARGET_LABEL, targetsFor, type Target } from '../integrations/shortcuts';

const KINDS: CandidateKind[] = ['event', 'task', 'shopping', 'goal', 'habit', 'idea'];
const DATED = new Set<CandidateKind>(['event', 'task', 'shopping']);
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const durLabel = (m: number) => (m < 60 ? `${m}分` : m % 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m / 60}時間`);

type Cand = Candidate & { key: string };

export function Review({ id }: { id: string }) {
  const page = useLive(() => db.pages.get(id), [id], undefined as Page | undefined);
  const decisions = useLive(() => db.decisions.where('pageId').equals(id).toArray(), [id], [] as Decision[]);
  const items = useLive(() => db.items.where('noteId').equals(id).toArray(), [id], [] as Item[]);
  const d = dayFromId(id);
  const cands: Cand[] = page ? candidatesFor(id, page.text) : [];
  const byKey = new Map(decisions.map((x) => [x.key, x]));
  const pending = cands.filter((c) => !byKey.has(c.key));
  const ignored = decisions.filter((x) => x.status === 'ignored');
  const approvedIds = new Set(decisions.map((x) => x.itemId).filter(Boolean));
  const approved = items.filter((i) => i.status !== 'dismissed');
  const titleOfKey = (k: string) => cands.find((c) => c.key === k)?.title ?? k.split('|')[2];

  return (
    <div class="page">
      <PageHead back={{ label: 'ページに戻る', to: `day/${id}` }} eyebrow={`${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）のページ`} title="確認" />
      <p class="help">FORM が文章から見つけた候補です。内容を直してから「承認」したものだけが、予定やタスクになります。</p>

      <Section title="未確認" count={pending.length}>
        {pending.length ? pending.map((c) => <CandidateCard key={c.key} pageId={id} c={c} />) : <Empty>確認待ちの候補はありません</Empty>}
      </Section>

      {approved.length > 0 && (
        <Section title="承認したもの" count={approved.length}>
          {approved.map((i) => (
            <div class="approved">
              <ItemRow item={i} showSource={false} />
              {i.candidateKey && approvedIds.has(i.id) && (
                <button class="btn small ghost undo" onClick={() => undoDecision(i.candidateKey!).then(() => toast('候補に戻しました'))}>
                  承認を取り消す
                </button>
              )}
            </div>
          ))}
        </Section>
      )}

      <BulkSend items={approved} />

      {ignored.length > 0 && (
        <Section title="無視したもの" count={ignored.length}>
          {ignored.map((x) => (
            <div class="ignored-row">
              <span>{titleOfKey(x.key)}</span>
              <button class="btn small ghost" onClick={() => undoDecision(x.key)}>
                戻す
              </button>
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

function CandidateCard({ pageId, c }: { pageId: string; c: Cand }) {
  const [e, setE] = useState<Edits>(() => defaultEdits(c));
  const set = (p: Partial<Edits>) => setE({ ...e, ...p });
  const dated = DATED.has(e.kind);
  const needsDate = e.kind === 'event' && !e.date;
  const pod = c.date?.partOfDay;

  const ok = async () => {
    await approve(pageId, c, dated ? e : { ...e, date: undefined, time: '' });
    toast(`${KIND_LABEL[e.kind]}として承認しました`);
  };
  const no = async () => {
    await ignore(pageId, c.key);
    toast('無視しました', { label: '元に戻す', run: () => undoDecision(c.key) });
  };

  return (
    <div class="cand">
      <div class="kind-tabs" role="radiogroup" aria-label="種類">
        {KINDS.map((k) => (
          <button role="radio" aria-checked={e.kind === k} class={e.kind === k ? 'on' : ''} onClick={() => set({ kind: k })}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <input class="cand-title" value={e.title} onInput={(ev) => set({ title: ev.currentTarget.value })} aria-label="タイトル" />
      {dated && (
        <div class="cand-when">
          <label>
            <span>日付</span>
            <input type="date" value={e.date ?? ''} onInput={(ev) => set({ date: ev.currentTarget.value || undefined })} />
          </label>
          <label>
            <span>時刻</span>
            <input type="time" value={e.time ?? ''} onInput={(ev) => set({ time: ev.currentTarget.value })} />
          </label>
          {e.time && (
            <button class="btn small ghost" onClick={() => set({ time: '' })}>
              時刻なし
            </button>
          )}
        </div>
      )}
      {dated && e.kind === 'event' && e.time && (
        <div class="cand-when">
          <label>
            <span>長さ</span>
            <select value={String(e.durationMin ?? 60)} onChange={(ev) => set({ durationMin: +ev.currentTarget.value })}>
              {[...new Set([...DURATIONS, e.durationMin ?? 60])].sort((a, b) => a - b).map((m) => (
                <option value={String(m)}>{durLabel(m)}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {dated && (pod || c.date?.recurrence) && (
        <div class="cand-notes">
          {pod && <span class="chip static">時間帯: {pod}{!e.time && '（時刻は未定）'}</span>}
          {c.date?.recurrence && <span class="chip static">くり返し</span>}
        </div>
      )}
      <blockquote class="cand-quote">{c.sentence}</blockquote>
      {(c.issues.length > 0 || needsDate) && (
        <ul class="cand-issues">
          {needsDate && <li>日付を選ぶと承認できます</li>}
          {c.issues.map((x) => (
            <li>{x}</li>
          ))}
        </ul>
      )}
      <div class="cand-actions">
        <button class="btn ghost" onClick={no}>
          無視
        </button>
        <button class="btn primary" onClick={ok} disabled={needsDate || !e.title.trim()}>
          承認
        </button>
      </div>
    </div>
  );
}

/** 承認したものを、iPhone のアプリへまとめて登録する（押したときだけ） */
function BulkSend({ items }: { items: Item[] }) {
  const s = useSettings();
  const sendable = items.filter((i) => (i.kind === 'event' || i.kind === 'task' || i.kind === 'shopping') && (i.start ?? i.due) !== undefined && i.status === 'active');
  const unsent = sendable.filter((i) => !(i.sentTo ?? []).some((t) => t !== 'ics'));
  const [choice, setChoice] = useState<Record<string, Target | 'none'>>({});
  if (!sendable.length) return null;
  const legacy = s.shortcutMode === 'legacy';
  const pick = (i: Item): Target | 'none' => choice[i.id] ?? ((i.sentTo ?? []).some((t) => t !== 'ics') ? 'none' : defaultTarget(i, i.sentence ?? ''));
  const chosen = sendable.map((item) => ({ item, target: pick(item) })).filter((x): x is { item: Item; target: Target } => x.target !== 'none');
  const missing = [...new Set(chosen.map((x) => x.target).filter((t) => !isReady(t)))];

  const send = async () => {
    if (missing.length) {
      toast(`先に「${missing.map((t) => TARGET_LABEL[t]).join('・')}」の連携を準備してください`);
      go('profile/link');
      return;
    }
    await sendMany(chosen);
  };

  return (
    <Section title="iPhone に登録" count={unsent.length}>
      <div class="bulk">
        {sendable.map((i) => {
          const v = pick(i);
          const done = (i.sentTo ?? []).filter((t) => t !== 'ics');
          return (
            <div class="bulk-row">
              <span class="bulk-title">
                {i.title}
                {done.length > 0 && <small>登録済み: {done.map((t) => TARGET_LABEL[t as Target]).join('・')}</small>}
              </span>
              <select value={v} onChange={(e) => setChoice({ ...choice, [i.id]: e.currentTarget.value as Target | 'none' })} aria-label={`${i.title}の登録先`}>
                {targetsFor(i).map((t) => (
                  <option value={t}>{TARGET_LABEL[t]}</option>
                ))}
                <option value="none">登録しない</option>
              </select>
            </div>
          );
        })}
      </div>
      <button class="btn primary wide" onClick={send} disabled={!chosen.length}>
        {legacy && chosen.length > 1 ? '1件目を登録' : `まとめて登録（${chosen.length}件）`}
      </button>
      {legacy && chosen.length > 1 && <p class="help">以前の方式のショートカットでは1件ずつの登録になります。Profile → iPhone と連携 から「FORM」1つの方式に切り替えると、まとめて登録できます。</p>}
    </Section>
  );
}
