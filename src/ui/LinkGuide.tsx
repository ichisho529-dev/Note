import type { ComponentChildren } from 'preact';
import { FORM_SHORTCUT, shortcutName, testUrl, type Target } from '../integrations/shortcuts';
import { saveSettings } from '../settings';
import { PageHead, Section } from './components';
import { toast, useSettings } from './hooks';

/** 辞書の値を入れる手順（3つのショートカットで共通） */
const Var = ({ field, keyName }: { field: string; keyName: string }) => (
  <>
    <kbd>{field}</kbd> をタップ → キーボードの上に出る <kbd>辞書</kbd> を選ぶ → 入った「辞書」をもう一度タップ → <kbd>キー</kbd> に <code>{keyName}</code> と入力
  </>
);

const GUIDES: Record<Target, { title: string; desc: string; steps: ComponentChildren[] }> = {
  calendar: {
    title: 'カレンダー（予定）',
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
    title: 'リマインダー（やること）',
    desc: '期限のあるタスクや終日の予定を、iPhone の「リマインダー」に通知つきで登録します。',
    steps: [
      <>アクションを検索で <kbd>新規リマインダーを追加</kbd> を選ぶ</>,
      <><Var field="リマインダー（タイトル）" keyName="title" /></>,
      <><kbd>さらに表示</kbd> → <kbd>通知</kbd> を「時刻」にする → 日時の欄に同じやり方で <code>remind</code></>,
      <>（任意）<kbd>メモ</kbd> に同じやり方で <code>notes</code></>,
    ],
  },
  alarm: {
    title: 'アラーム（時計）',
    desc: '「明日6時 起きる」のようなメモを、「時計」アプリのアラームにします。',
    steps: [
      <>アクションを検索で <kbd>アラームを作成</kbd>（時計）を選ぶ</>,
      <><Var field="時刻" keyName="start" /></>,
      <><kbd>さらに表示</kbd> → <Var field="ラベル" keyName="title" /></>,
    ],
  },
};

function LegacyGuide({ target }: { target: Target }) {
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
          テストする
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
        テストで「FORM テスト」が登録されたら成功です（確認したら消してください）。初回は「アクセスを許可」と聞かれるので許可してください。
      </p>
    </div>
  );
}


/** 繰り返しの中で、各項目の値を入れる手順 */
const ItemVar = ({ field, keyName }: { field: string; keyName: string }) => (
  <>
    <kbd>{field}</kbd> をタップ → キーボードの上に出る <kbd>繰り返し項目</kbd> を選ぶ → 入った青い「繰り返し項目」をもう一度タップ → 種類を <kbd>辞書</kbd> にして、<kbd>キー</kbd> に <code>{keyName}</code>（欄に文字で書き足すのではありません。青い部分の表示が「{keyName}」に変わればOK）
  </>
);

const BLOCKS: Record<Target, { title: string; desc: string; action: string; fields: ComponentChildren[] }> = {
  calendar: {
    title: 'カレンダー',
    desc: '時刻のある予定を「カレンダー」に登録',
    action: '新規予定',
    fields: [
      <ItemVar field="予定（タイトル）" keyName="title" />,
      <ItemVar field="開始日" keyName="start" />,
      <ItemVar field="終了日" keyName="end" />,
    ],
  },
  reminder: {
    title: 'リマインダー',
    desc: 'タスクや終日の予定を、通知つきで「リマインダー」に登録',
    action: '新規リマインダー',
    fields: [
      <ItemVar field="リマインダー（タイトル）" keyName="title" />,
      <>
        <kbd>通知なし</kbd> の部分をタップして <kbd>通知</kbd>（バージョンによっては「時刻」）を選ぶ → 新しく出てきた日時の欄で <ItemVar field="日時" keyName="remind" />
        <br />
        <small class="help">※ それでも「通知時刻は無効です」と出る場合は、<kbd>新規リマインダー</kbd> より上に <kbd>辞書の値を取得</kbd>（繰り返し項目 の remind）と <kbd>入力から日付を取得</kbd> を足して、その結果の「日付」を日時の欄に入れます</small>
      </>,
      <>（任意）<ItemVar field="メモ" keyName="notes" /></>,
    ],
  },
  alarm: {
    title: 'アラーム',
    desc: '「明日6時 起きる」などを「時計」のアラームに',
    action: 'アラームを作成',
    fields: [<ItemVar field="時刻" keyName="start" />, <><kbd>さらに表示</kbd> → <ItemVar field="ラベル" keyName="title" /></>],
  },
};

function Block({ target, n }: { target: Target; n: number }) {
  const s = useSettings();
  const ready = s.shortcuts[target];
  const b = BLOCKS[target];
  const setReady = (v: boolean) => saveSettings({ shortcuts: { ...s.shortcuts, [target]: v } });
  return (
    <div class={`guide ${ready ? 'ready' : ''}`}>
      <h3>
        {n}. {b.title}
      </h3>
      <p class="help">
        {b.desc}。使わないならこのブロックは作らなくてOKです。
        <br />
        <b>新しいショートカットは作りません。</b>「FORM」を開いて（長押し → 編集）、いちばん下に続けて足します。
      </p>
      <ol>
        <li>
          アクションを検索で <kbd>辞書の値を取得</kbd> を追加 → <kbd>キー</kbd> に <code>{target}</code>
          <br />
          <small class="help">※「辞書」の欄が、1番目の <b>「辞書」</b> になっているか確認。違うもの（「繰り返しの結果」など）になっていたら、タップして「辞書」を選び直す</small>
        </li>
        <li>
          <kbd>各項目を繰り返す</kbd> を追加（「辞書の値」を繰り返す、になっていればOK）
        </li>
        <li>
          <kbd>{b.action}</kbd> を追加して、<kbd>繰り返しの終了</kbd> より<b>上</b>（繰り返しの中）に入れる
          <br />
          <small class="help">※ iOS のバージョンによって名前が少し違います（以前は「{b.action === '新規予定' ? '新規イベントを追加' : b.action === '新規リマインダー' ? '新規リマインダーを追加' : 'アラームを作成'}」）。アイコンが{b.title === 'アラーム' ? '時計' : b.title}のものを選んでください</small>
        </li>
        {b.fields.map((f) => (
          <li>{f}</li>
        ))}
      </ol>
      <div class="row">
        <a class="btn" href={testUrl(target)}>
          テストする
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
        「FORM テスト」が{b.title}に1件だけ登録されたら成功です（確認したら消してください）。初回は「アクセスを許可」と聞かれるので許可してください。
      </p>
    </div>
  );
}

export function LinkGuide() {
  const s = useSettings();
  const legacy = s.shortcutMode === 'legacy';
  return (
    <div class="page">
      <PageHead back={{ label: 'Profile', to: 'profile' }} title="iPhone と連携" />
      <p class="help">
        Web アプリからは、カレンダー・リマインダー・時計を直接さわれません。そこで iPhone に最初から入っている「ショートカット」アプリに、
        <b>中継役のショートカット「FORM」を1回だけ作って</b>おきます。確認画面で承認したものを、まとめて登録できるようになります。
      </p>
      <p class="help">登録は「iPhone に登録」ボタンを押したときだけ行います。登録したあとは、左上の「◀」でこのアプリに戻れます。</p>

      {legacy ? (
        <>
          <div class="banner">
            いまは以前の3つに分かれたショートカット（「{s.shortcutPrefix}予定」など）を使っています。この方式では1回に1件ずつの登録になります。
            <div style="margin-top:8px">
              <button class="btn small" onClick={() => saveSettings({ shortcutMode: 'form', shortcuts: { calendar: false, reminder: false, alarm: false } })}>
                新しい「FORM」1つの方式に切り替える
              </button>
            </div>
          </div>
          {s.shortcutPrefix !== 'FORM' && (
            <p class="help">
              名前を変えたい場合は、ショートカットアプリで名前の「{s.shortcutPrefix}」を「FORM」に変えてから
              <button class="btn small ghost" onClick={() => saveSettings({ shortcutPrefix: 'FORM' })}>名前を切り替え</button>
            </p>
          )}
          <LegacyGuide target="calendar" />
          <LegacyGuide target="reminder" />
          <LegacyGuide target="alarm" />
        </>
      ) : (
        <>
          <div class="guide">
            <h3>はじめに（共通・1回だけ）</h3>
            <ol>
              <li>「ショートカット」アプリを開き、右上の <kbd>＋</kbd></li>
              <li>
                一番上の名前をタップ → <kbd>名称変更</kbd> → 次の名前に
                <div class="name">
                  <code>{FORM_SHORTCUT}</code>
                  <button class="btn small" onClick={() => navigator.clipboard.writeText(FORM_SHORTCUT).then(() => toast('名前をコピーしました'))}>
                    コピー
                  </button>
                </div>
              </li>
              <li>
                アクションを検索で <kbd>入力から辞書を取得</kbd> を追加 →「入力」の欄をタップして <kbd>ショートカットの入力</kbd> を選ぶ
                <br />
                <small class="help">※ すると一番上に「指定なし から アプリ、その他◯個 を受け取る」というブロックが自動で出てきます。これで正常なので、そのままでOKです</small>
              </li>
            </ol>
            <p class="help">続けて、使いたい登録先のブロックを下に足していきます。最後に右上の <kbd>完了</kbd>。</p>
          </div>
          <Block target="calendar" n={1} />
          <Block target="reminder" n={2} />
          <Block target="alarm" n={3} />
          <p class="help" style="margin-top:16px">
            以前の3つのショートカットをすでに作っていて、そちらを使い続けたい場合は
            <button class="btn small ghost" onClick={() => saveSettings({ shortcutMode: 'legacy' })}>以前の方式に戻す</button>
          </p>
        </>
      )}
    </div>
  );
}
