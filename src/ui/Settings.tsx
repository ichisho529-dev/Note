import { useRef } from 'preact/hooks';
import { db, deleteEverything, exportAll, importAll } from '../db';
import { saveSettings, type Automation } from '../settings';
import { Section } from './components';
import { ask, go, toast, useLive, useSettings } from './hooks';

const AUTOMATION: Array<[Automation, string, string]> = [
  ['auto', '全部おまかせ', '自信があるものは自動で予定・タスク・買い物に登録（取り消し可）'],
  ['suggest', '提案だけ', '登録する前に毎回確認する'],
  ['off', '分類だけ', '分類とタグ付けだけ行い、予定やタスクは作らない'],
];

export function Settings() {
  const s = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const counts = useLive(async () => ({ notes: await db.notes.count(), words: await db.words.count() }), [], { notes: 0, words: 0 });
  const quickUrl = `${location.origin}${import.meta.env.BASE_URL}#/new`;

  const exportData = async () => {
    const data = await exportAll();
    const d = new Date();
    const name = `magicnote-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: '魔法のノート バックアップ' });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      saveSettings({ lastBackupAt: Date.now() });
      toast(`${data.notes.length}件のメモを書き出しました`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('書き出せませんでした');
    }
  };

  const importData = async (file: File) => {
    try {
      const n = await importAll(JSON.parse(await file.text()));
      toast(`${n}件のメモを読み込みました`);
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
      <Section title="iPhone のアプリと連携">
        <button class="link-card" onClick={() => go('settings/link')}>
          <span>
            📅 カレンダー ・ ✅ リマインダー ・ ⏰ アラーム
            <small>
              {Object.values(s.shortcuts).some(Boolean)
                ? `設定済み: ${[s.shortcuts.calendar && 'カレンダー', s.shortcuts.reminder && 'リマインダー', s.shortcuts.alarm && 'アラーム'].filter(Boolean).join('・')}`
                : 'まだ設定していません（最初に1回だけ）'}
            </small>
          </span>
          <span>›</span>
        </button>
      </Section>

      <Section title="自動化のレベル">
        {AUTOMATION.map(([v, label, desc]) => (
          <label class={`radio ${s.automation === v ? 'on' : ''}`}>
            <input type="radio" name="automation" checked={s.automation === v} onChange={() => saveSettings({ automation: v })} />
            <span>
              <b>{label}</b>
              <small>{desc}</small>
            </span>
          </label>
        ))}
      </Section>

      <Section title="週の始まり">
        <p class="help">「来週火曜」をどの週として読むかが変わります。</p>
        <div class="chips">
          <button class={`chip ${s.weekStart === 1 ? 'active' : ''}`} onClick={() => saveSettings({ weekStart: 1 })}>月曜日</button>
          <button class={`chip ${s.weekStart === 0 ? 'active' : ''}`} onClick={() => saveSettings({ weekStart: 0 })}>日曜日</button>
        </div>
      </Section>

      <Section title="バックアップ">
        <p class="help">
          メモはこの iPhone の中だけに保存されています。Safari の履歴とWebサイトデータを消すと消えるので、ときどき書き出して「ファイル」アプリ（iCloud Drive）に保存してください。
          <br />
          最後のバックアップ: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString('ja-JP') : 'まだ'}
        </p>
        <div class="row">
          <button class="btn primary" onClick={exportData}>💾 書き出す（{counts.notes}件）</button>
          <button class="btn" onClick={() => fileRef.current?.click()}>📂 読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.currentTarget.files?.[0] && importData(e.currentTarget.files[0])} />
        </div>
        <button class="btn ghost small" style="margin-top:8px" onClick={persist}>データを消されにくくする</button>
      </Section>

      <Section title="iPhone のホーム画面に追加">
        <ol class="help steps">
          <li>Safari でこのページを開く</li>
          <li>下の共有ボタン（□↑）をタップ</li>
          <li>「ホーム画面に追加」を選ぶ</li>
        </ol>
        <p class="help">ホーム画面から開くと、アプリのように全画面で使えて、オフラインでも動きます。</p>
      </Section>

      <Section title="1タップで書き始める（ショートカット）">
        <p class="help">
          「ショートカット」アプリで「URLを開く」アクションに下のURLを入れると、アクションボタンやウィジェットからすぐ入力画面を開けます。
        </p>
        <div class="row">
          <code class="code">{quickUrl}</code>
          <button class="btn small" onClick={() => navigator.clipboard.writeText(quickUrl).then(() => toast('コピーしました'))}>コピー</button>
        </div>
      </Section>

      <Section title="学習">
        <p class="help">分類やタグを直すと言葉を覚えます。覚えた言葉: {counts.words}語</p>
        {counts.words > 0 && (
          <button class="btn small ghost" onClick={async () => (await ask('覚えた言葉をリセットしますか？', 'リセット', true)) && db.words.clear().then(() => toast('リセットしました'))}>
            学習をリセット
          </button>
        )}
      </Section>

      <Section title="すべてのデータ">
        <button
          class="btn danger"
          onClick={async () => {
            if (!(await ask('すべてのメモ・予定・学習データを削除します。元に戻せません。よろしいですか？', 'すべて削除', true))) return;
            await deleteEverything();
            toast('すべて削除しました');
          }}
        >
          すべて削除
        </button>
      </Section>

      <p class="version">魔法のノート v{__APP_VERSION__} ・ データはこの端末の中だけに保存されます</p>
    </div>
  );
}
