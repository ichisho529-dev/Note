import type { ComponentChildren } from 'preact';
import { shortcutName, testUrl, type Target } from '../integrations/shortcuts';
import { saveSettings } from '../settings';
import { Section } from './components';
import { go, toast, useSettings } from './hooks';

/** 辞書の値を入れる手順（3つのショートカットで共通） */
const Var = ({ field, keyName }: { field: string; keyName: string }) => (
  <>
    <kbd>{field}</kbd> をタップ → キーボードの上に出る <kbd>辞書</kbd> を選ぶ → 入った「辞書」をもう一度タップ → <kbd>キー</kbd> に <code>{keyName}</code> と入力
  </>
);

const GUIDES: Record<Target, { title: string; desc: string; steps: ComponentChildren[] }> = {
  calendar: {
    title: '📅 カレンダー（予定）',
    desc: '時刻のある予定を、iPhone の「カレンダー」に登録します。',
    steps: [
      <>アクションを検索で <kbd>新規イベントを追加</kbd> を選ぶ</>,
      <><Var field="イベント（タイトル）" keyName="title" /></>,
      <><Var field="開始日" keyName="start" />（日付の欄は、タップして出る「変数を選択」からでもOK）</>,
      <><Var field="終了日" keyName="end" /></>,
      <>（おすすめ）<kbd>さらに表示</kbd> → <kbd>通知</kbd> を「1時間前」などに</>,
    ],
  },
  reminder: {
    title: '✅ リマインダー（やること）',
    desc: '期限のあるタスクや終日の予定を、iPhone の「リマインダー」に通知つきで登録します。',
    steps: [
      <>アクションを検索で <kbd>新規リマインダーを追加</kbd> を選ぶ</>,
      <><Var field="リマインダー（タイトル）" keyName="title" /></>,
      <><kbd>さらに表示</kbd> → <kbd>通知</kbd> を「時刻」にする → 日時の欄に同じやり方で <code>remind</code></>,
      <>（任意）<kbd>メモ</kbd> に同じやり方で <code>notes</code></>,
    ],
  },
  alarm: {
    title: '⏰ アラーム（時計）',
    desc: '「明日6時 起きる」のようなメモを、「時計」アプリのアラームにします。',
    steps: [
      <>アクションを検索で <kbd>アラームを作成</kbd>（時計）を選ぶ</>,
      <><Var field="時刻" keyName="start" /></>,
      <><kbd>さらに表示</kbd> → <Var field="ラベル" keyName="title" /></>,
    ],
  },
};

function Guide({ target }: { target: Target }) {
  const s = useSettings();
  const ready = s.shortcuts[target];
  const g = GUIDES[target];
  const setReady = (v: boolean) => saveSettings({ shortcuts: { ...s.shortcuts, [target]: v } });
  return (
    <div class={`guide ${ready ? 'ready' : ''}`}>
      <h3>{g.title}</h3>
      <p class="help">{g.desc}</p>
      <ol>
        <li>
          「ショートカット」アプリを開き、右上の <kbd>＋</kbd>
        </li>
        <li>
          一番上の名前をタップ → <kbd>名称変更</kbd> → 次の名前に（一字一句同じに）
          <div class="name">
            <code>{shortcutName(target, s.shortcutPrefix)}</code>
            <button class="btn small" onClick={() => navigator.clipboard.writeText(shortcutName(target, s.shortcutPrefix)).then(() => toast('名前をコピーしました'))}>
              コピー
            </button>
          </div>
        </li>
        <li>
          アクションを検索で <kbd>入力から辞書を取得</kbd> を追加（「入力」が「ショートカットの入力」になっていればOK）
        </li>
        {g.steps.map((st) => (
          <li>{st}</li>
        ))}
        <li>
          右上の <kbd>完了</kbd>
        </li>
      </ol>
      <div class="row">
        <a class="btn" href={testUrl(target)}>
          ▶ テストする
        </a>
        {ready ? (
          <>
            <span class="ok-label">✓ 使えます</span>
            <button class="btn small ghost" onClick={() => setReady(false)}>
              取り消す
            </button>
          </>
        ) : (
          <button class="btn primary" onClick={() => setReady(true)}>
            作った！
          </button>
        )}
      </div>
      <p class="help" style="margin-top:8px">
        テストで「つづり テスト」が登録されたら成功です（確認したら消してください）。初回は「アクセスを許可」と聞かれるので許可してください。
      </p>
    </div>
  );
}

export function LinkGuide() {
  const s = useSettings();
  const any = Object.values(s.shortcuts).some(Boolean);
  return (
    <div class="page">
      <button class="back" onClick={() => go('settings')}>‹ 設定</button>
      <Section title="iPhone のアプリと連携する">
        <p class="help">
          Web アプリからは、カレンダー・リマインダー・時計を直接さわれません。そこで iPhone に最初から入っている「ショートカット」アプリに、
          <b>中継役のショートカットを1回だけ作って</b>おきます。使いたいものだけ作ればOKです（1つ3分くらい）。
        </p>
        <p class="help">登録したあとは、左上の「◀」でこのアプリに戻れます。</p>
      </Section>

      {s.shortcutPrefix === '魔法のノート' && (
        <div class="banner">
          以前の名前（「魔法のノート予定」など）のショートカットをそのまま使っています。新しい名前にしたい場合は、ショートカットアプリで3つの名前の「魔法のノート」を「つづり」に変えてから、
          <button class="btn small" style="margin-left:4px" onClick={() => saveSettings({ shortcutPrefix: 'つづり' })}>
            新しい名前に切り替え
          </button>
        </div>
      )}
      <Guide target="calendar" />
      <Guide target="reminder" />
      <Guide target="alarm" />

      <Section title="自動で登録">
        <label class="toggle">
          <input type="checkbox" checked={s.autoSend} disabled={!any} onChange={(e) => saveSettings({ autoSend: e.currentTarget.checked })} />
          <span>
            <b>記録したら、そのまま iPhone に登録する</b>
            <br />
            <small class="help">
              「来週火曜15時 歯医者」と書いて記録 → すぐカレンダーへ。「起きる」「アラーム」を含むと時計のアラームに。期限つきのタスクはリマインダーに。
              {!any && '（ショートカットを1つ以上作ると使えます）'}
            </small>
          </span>
        </label>
      </Section>
    </div>
  );
}
