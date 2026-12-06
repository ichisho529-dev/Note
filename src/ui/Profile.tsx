import { useRef } from 'preact/hooks';
import { db, dayId, deleteEverything, exportAll, importAll, type Page } from '../db';
import { addDays, startOfDay } from '../pipeline/dateParserJa';
import { saveSettings, type Theme } from '../settings';
import { PageHead, Section } from './components';
import { ask, go, toast, useLive, useSettings } from './hooks';
import { IconChevron } from './icons';

/** 今日（まだ書いていなければ昨日）から何日続けて書いているか */
export function streakOf(ids: Set<string>, now = new Date()): number {
  let d = startOfDay(now);
  if (!ids.has(dayId(d))) d = addDays(d, -1);
  let n = 0;
  while (ids.has(dayId(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

const THEMES: Array<[Theme, string]> = [
  ['auto', '自動'],
  ['light', 'ライト'],
  ['dark', 'ダーク'],
];

export function Profile() {
  const s = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const pages = useLive(() => db.pages.toArray(), [], [] as Page[]);
  const written = pages.filter((p) => p.text.trim());
  const chars = written.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0);
  const streak = streakOf(new Set(written.map((p) => p.id)));
  const quickUrl = `${location.origin}${import.meta.env.BASE_URL}#/new`;
  const linked = [s.shortcuts.calendar && 'カレンダー', s.shortcuts.reminder && 'リマインダー', s.shortcuts.alarm && 'アラーム'].filter(Boolean);

  const exportData = async () => {
    const data = await exportAll();
    const d = new Date();
    const name = `form-${dayId(d).replace(/-/g, '')}.json`;
    const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'FORM バックアップ' });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      saveSettings({ lastBackupAt: Date.now() });
      toast(`${data.pages?.length ?? 0}日分のページを書き出しました`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('書き出せませんでした');
    }
  };

  const importData = async (file: File) => {
    try {
      const n = await importAll(JSON.parse(await file.text()));
      toast(`${n}日分のページを読み込みました`);
    } catch (e) {
      toast((e as Error).message || '読み込めませんでした');
    }
  };

  const persist = async () => {
    const ok = await navigator.storage?.persist?.();
    toast(ok ? 'データを消されにくい設定にしました' : 'この端末では設定できませんでした（ホーム画面に追加すると保存されやすくなります）');
  };

  return (
    <div class="page">
      <PageHead title="Profile" />

      <div class="stats">
        <div>
          <b>{written.length}</b>
          <span>書いた日</span>
        </div>
        <div>
          <b>{streak}</b>
          <span>連続日数</span>
        </div>
        <div>
          <b>{chars.toLocaleString()}</b>
          <span>文字</span>
        </div>
      </div>

      <Section title="表示">
        <div class="segmented" role="radiogroup" aria-label="テーマ">
          {THEMES.map(([v, label]) => (
            <button role="radio" aria-checked={s.theme === v} class={s.theme === v ? 'on' : ''} onClick={() => saveSettings({ theme: v })}>
              {label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="解析">
        <label class="toggle">
          <input type="checkbox" checked={s.analysis} onChange={(e) => saveSettings({ analysis: e.currentTarget.checked })} />
          <span>
            <b>書いた内容から予定などの候補を見つける</b>
            <small>この iPhone の中だけで処理します。見つけたものは確認画面で承認するまで登録されません。</small>
          </span>
        </label>
        <div class="field">
          <span>週の始まり（「来週」の読み方）</span>
          <div class="segmented small">
            <button class={s.weekStart === 1 ? 'on' : ''} onClick={() => saveSettings({ weekStart: 1 })}>月曜日</button>
            <button class={s.weekStart === 0 ? 'on' : ''} onClick={() => saveSettings({ weekStart: 0 })}>日曜日</button>
          </div>
        </div>
      </Section>

      <Section title="iPhone のアプリと連携">
        <button class="link-card" onClick={() => go('profile/link')}>
          <span>
            カレンダー ・ リマインダー ・ アラーム
            <small>{linked.length ? `設定済み: ${linked.join('・')}` : 'まだ設定していません（最初に1回だけ）'}</small>
          </span>
          <IconChevron size={18} />
        </button>
      </Section>

      <Section title="バックアップ">
        <p class="help">
          データはこの iPhone の中だけに保存されています。Safari の「履歴とWebサイトデータを消去」で消えるので、ときどき書き出して「ファイル」アプリ（iCloud Drive など）に保存してください。
          <br />
          最後のバックアップ: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString('ja-JP') : 'まだ'}
        </p>
        <div class="row">
          <button class="btn primary" onClick={exportData}>書き出す</button>
          <button class="btn" onClick={() => fileRef.current?.click()}>読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.currentTarget.files?.[0] && importData(e.currentTarget.files[0])} />
        </div>
        <button class="btn ghost small" style="margin-top:8px" onClick={persist}>データを消されにくくする</button>
      </Section>

      <Section title="ホーム画面に追加">
        <ol class="help steps">
          <li>Safari でこのページを開く</li>
          <li>共有ボタン（□↑）をタップ</li>
          <li>「ホーム画面に追加」を選ぶ</li>
        </ol>
        <p class="help">すでに「つづり」として追加している場合は、そのままでも使えます。名前とアイコンを FORM にしたいときは、古いアイコンを削除してから追加し直してください（データは消えません）。</p>
      </Section>

      <Section title="1タップで書き始める">
        <p class="help">「ショートカット」アプリで「URLを開く」アクションに下のURLを入れると、アクションボタンやウィジェットから今日のページをすぐ開けます。</p>
        <div class="row">
          <code class="code">{quickUrl}</code>
          <button class="btn small" onClick={() => navigator.clipboard.writeText(quickUrl).then(() => toast('コピーしました'))}>コピー</button>
        </div>
      </Section>

      <Section title="すべてのデータ">
        <button
          class="btn danger"
          onClick={async () => {
            if (!(await ask('すべてのページ・予定を削除します。元に戻せません。よろしいですか？', 'すべて削除', true))) return;
            await deleteEverything();
            toast('すべて削除しました');
          }}
        >
          すべて削除
        </button>
      </Section>

      <p class="version">FORM v{__APP_VERSION__} ・ Shape your days. Shape yourself.</p>
    </div>
  );
}
