// Journal: 1日1ページ。書いたそばから自動保存。過去のページも同じ画面で読める・直せる。

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { db, dayFromId, dayId, deletePage, restorePage, savePage, type Decision, type Item, type Page } from '../db';
import { candidatesFor } from '../review';
import { organizeText, SECTION_LABEL } from '../organize';
import { GROWTH_LABEL, KIND_LABEL } from '../pipeline/extract';
import { tidyText } from '../pipeline/tidy';
import { Empty, PageCard, PageHead } from './components';
import { relativeDay, WD_LONG } from './format';
import { ask, go, toast, useLive, useSettings, useToday } from './hooks';
import { IconCalendarJump, IconChevron, IconMore, IconSearch, IconSpark } from './icons';

const PLACEHOLDER = '今日はどんな一日でしたか？\n予定ややりたいことも、そのまま書いて大丈夫です。';

export function Journal({ id, focus = false }: { id?: string; focus?: boolean }) {
  const now = useToday();
  const todayId = dayId(now);
  const pageId = id && /^\d{4}-\d{2}-\d{2}$/.test(id) ? id : todayId;
  const isToday = pageId === todayId;
  const d = dayFromId(pageId);
  const [text, setText] = useState<string | null>(null); // 保存済みの本文（解析に使う）
  const [mode, setMode] = useState<'write' | 'organize'>('write');

  return (
    <div class="page journal">
      <PageHead
        back={isToday ? undefined : { label: 'Journal', to: '' }}
        eyebrow={isToday ? `Today · ${d.getFullYear()}` : d.getFullYear()}
        title={`${d.getMonth() + 1}月${d.getDate()}日`}
        sub={WD_LONG[d.getDay()]}
        actions={
          <>
            <button class="icon-btn" onClick={() => go('search')} aria-label="検索">
              <IconSearch />
            </button>
            <label class="icon-btn date-jump" aria-label="日付を選んで開く">
              <IconCalendarJump />
              <input
                type="date"
                max={todayId}
                value={pageId}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  if (v) go(v === todayId ? '' : `day/${v}`);
                }}
              />
            </label>
          </>
        }
      />
      {!!text?.trim() && (
        <div class="segmented mode-switch" role="tablist" aria-label="表示">
          <button role="tab" aria-selected={mode === 'write'} class={mode === 'write' ? 'on' : ''} onClick={() => setMode('write')}>
            書く
          </button>
          <button role="tab" aria-selected={mode === 'organize'} class={mode === 'organize' ? 'on' : ''} onClick={() => setMode('organize')}>
            整理
          </button>
        </div>
      )}
      {mode === 'organize' && text?.trim() ? (
        <Organize pageId={pageId} text={text} />
      ) : (
        <Editor key={pageId} pageId={pageId} autoFocus={focus} onSaved={setText} onDeleted={() => !isToday && go('')} />
      )}
      {text !== null && <Findings pageId={pageId} text={text} />}
      {isToday && <TodayLine now={now} />}
      {isToday && <PastPages todayId={todayId} />}
    </div>
  );
}

type Status = 'loading' | 'empty' | 'editing' | 'saved';

function Editor({ pageId, autoFocus, onSaved, onDeleted }: { pageId: string; autoFocus: boolean; onSaved: (t: string) => void; onDeleted: () => void }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('loading');
  const [menu, setMenu] = useState(false);
  const latest = useRef('');
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ta = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);

  const load = async () => {
    const p = await db.pages.get(pageId);
    if (!alive.current) return;
    const t = p?.text ?? '';
    latest.current = t;
    dirty.current = false;
    setText(t);
    setStatus(t.trim() ? 'saved' : 'empty');
    onSaved(t);
  };

  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const t = latest.current;
    await savePage(pageId, t);
    if (!alive.current) return;
    setStatus(t.trim() ? 'saved' : 'empty');
    onSaved(t);
  };

  useEffect(() => {
    alive.current = true;
    load().then(() => autoFocus && ta.current?.focus());
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
      alive.current = false;
    };
  }, []);

  // 文章の量に合わせて高さを変える
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const onInput = (v: string) => {
    latest.current = v;
    dirty.current = true;
    setText(v);
    setStatus('editing');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };

  const [preview, setPreview] = useState<string | null>(null);
  const openTidy = async () => {
    setMenu(false);
    const next = tidyText(latest.current);
    if (next === latest.current) {
      toast('もう整っています');
      return;
    }
    setPreview(next);
  };
  const applyTidy = async () => {
    const before = latest.current;
    onInput(preview!);
    setPreview(null);
    await flush();
    toast('文章を整えました', { label: '元に戻す', run: () => { onInput(before); flush(); } });
  };

  const remove = async () => {
    setMenu(false);
    await flush();
    if (!(await ask('このページを削除しますか？ここから登録した予定なども一緒に消えます。', '削除', true))) return;
    const deleted = await deletePage(pageId);
    await load();
    onDeleted();
    if (deleted) toast('ページを削除しました', { label: '元に戻す', run: () => restorePage(deleted).then(load) });
  };

  if (status === 'loading') return <div class="editor" />;
  return (
    <div class="editor">
      <textarea
        ref={ta}
        value={text}
        placeholder={PLACEHOLDER}
        onInput={(e) => onInput(e.currentTarget.value)}
        onBlur={flush}
        enterkeyhint="enter"
        aria-label="ジャーナル"
      />
      <div class="editor-foot">
        <span class={`save-state ${status}`}>{status === 'editing' ? '入力中…' : status === 'saved' ? '保存済み' : ''}</span>
        {text.trim() && (
          <span class="menu-wrap">
            <button class="icon-btn small" onClick={() => setMenu(!menu)} aria-label="ページのメニュー">
              <IconMore size={18} />
            </button>
            {menu && (
              <>
                <span class="menu-bg" onClick={() => setMenu(false)} />
                <span class="send-menu">
                  <button onClick={openTidy}>文章を整える</button>
                  <button class="danger-text" onClick={remove}>
                    このページを削除
                  </button>
                </span>
              </>
            )}
          </span>
        )}
      </div>
      {preview !== null && (
        <div class="modal-bg" onClick={() => setPreview(null)}>
          <div class="modal tidy" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <p>
              <b>文章を整えます</b>
              <br />
              <small class="help">1文ごとに改行し、余分な空白や記号をそろえます。言葉は変えません。</small>
            </p>
            <div class="tidy-cols">
              <div>
                <div class="tidy-label">いま</div>
                <pre>{latest.current}</pre>
              </div>
              <div>
                <div class="tidy-label">整えたあと</div>
                <pre>{preview}</pre>
              </div>
            </div>
            <div class="modal-actions">
              <button class="btn ghost" onClick={() => setPreview(null)}>
                やめる
              </button>
              <button class="btn primary" onClick={applyTidy}>
                整える
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 整理ビュー: その日のページを分けて見せる（表示だけ。文章は変えない） */
function Organize({ pageId, text }: { pageId: string; text: string }) {
  const decisions = useLive(() => db.decisions.where('pageId').equals(pageId).toArray(), [pageId], [] as Decision[]);
  const o = useMemo(() => organizeText(text, candidatesFor(pageId, text)), [pageId, text]);
  const status = new Map(decisions.map((x) => [x.key, x.status]));
  const when = (c: NonNullable<(typeof o.sections)[number]['lines'][number]['candidate']>) => {
    const d = c.date?.start;
    if (!d) return '';
    const day = relativeDay(d)?.split(' ')[0] ?? `${d.getMonth() + 1}/${d.getDate()}`;
    const t = c.date!.hasTime ? ` ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '';
    return `${day}${t}${c.date!.partOfDay ? ` · ${c.date!.partOfDay}` : ''}`;
  };
  return (
    <div class="organize">
      {o.themes.length > 0 && (
        <div class="chips themes">
          {o.themes.map((g) => (
            <span class="chip static">{GROWTH_LABEL[g]}</span>
          ))}
        </div>
      )}
      {o.sections.map((sec) => (
        <section class="org-sec">
          <h3>{SECTION_LABEL[sec.key]}</h3>
          <ul>
            {sec.lines.map((l) => {
              const c = l.candidate;
              const st = c ? status.get(c.key) : undefined;
              return (
                <li class={st === 'ignored' ? 'ignored' : ''}>
                  <span class="org-text">{l.text}</span>
                  {c && (
                    <span class="org-meta">
                      {KIND_LABEL[c.kind]}
                      {when(c) && ` · ${when(c)}`}
                      {' · '}
                      {st === 'approved' ? '承認済み' : st === 'ignored' ? '無視' : <button class="link" onClick={() => go(`review/${pageId}`)}>未確認</button>}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** 解析で見つけた候補のうち、まだ判断していないものの数を知らせる（勝手には登録しない） */
function Findings({ pageId, text }: { pageId: string; text: string }) {
  const s = useSettings();
  const decisions = useLive(() => db.decisions.where('pageId').equals(pageId).toArray(), [pageId], [] as Decision[]);
  const cands = useMemo(() => (s.analysis && text.trim() ? candidatesFor(pageId, text) : []), [pageId, text, s.analysis, s.weekStart]);
  const decided = new Set(decisions.map((x) => x.key));
  const pending = cands.filter((c) => !decided.has(c.key)).length;
  const approved = decisions.filter((x) => x.status === 'approved').length;
  if (!pending && !approved) return null;
  return (
    <button class={`findings ${pending ? 'pending' : ''}`} onClick={() => go(`review/${pageId}`)}>
      <IconSpark size={18} />
      <span>{pending ? `FORM が ${pending} 件見つけました` : `このページから ${approved} 件登録済み`}</span>
      <span class="findings-sub">{pending ? '確認する' : '見る'}</span>
      <IconChevron size={16} />
    </button>
  );
}

/** 今日の予定・タスクの件数（あれば） */
function TodayLine({ now }: { now: Date }) {
  const items = useLive(() => db.items.where('status').equals('active').toArray(), [], [] as Item[]);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = start + 86400000;
  const today = items.filter((i) => i.date !== undefined && i.date >= start && i.date < end && (i.kind === 'event' || i.kind === 'task'));
  if (!today.length) return null;
  const ev = today.filter((i) => i.kind === 'event').length;
  const tk = today.length - ev;
  return (
    <button class="today-line" onClick={() => go('schedule')}>
      今日は {ev > 0 && `予定 ${ev} 件`}
      {ev > 0 && tk > 0 && ' ・ '}
      {tk > 0 && `タスク ${tk} 件`}
      <IconChevron size={14} />
    </button>
  );
}

function PastPages({ todayId }: { todayId: string }) {
  const [limit, setLimit] = useState(30);
  const pages = useLive(() => db.pages.orderBy('id').reverse().toArray(), [], [] as Page[]);
  const past = pages.filter((p) => p.id !== todayId && p.text.trim());
  const shown = past.slice(0, limit);
  const groups: Array<[string, Page[]]> = [];
  for (const p of shown) {
    const d = dayFromId(p.id);
    const label = `${d.getFullYear()}年${d.getMonth() + 1}月`;
    const g = groups[groups.length - 1];
    if (g && g[0] === label) g[1].push(p);
    else groups.push([label, [p]]);
  }
  return (
    <section class="past">
      <h2 class="past-title">これまでのページ</h2>
      {!past.length && <Empty>書いた日のページがここに並びます</Empty>}
      {groups.map(([label, ps]) => (
        <div class="month">
          <div class="month-label">{label}</div>
          <div class="day-list">
            {ps.map((p) => (
              <PageCard page={p} />
            ))}
          </div>
        </div>
      ))}
      {past.length > limit && (
        <button class="btn ghost wide" onClick={() => setLimit(limit + 30)}>
          もっと見る
        </button>
      )}
    </section>
  );
}
