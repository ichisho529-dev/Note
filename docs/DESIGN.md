# 魔法のノート（仮称: MagicNote）設計書

> 「思いついたことを一行書くだけ。整理・予定登録・リマインドはノートが勝手にやる」iOSアプリ

---

## 1. コンセプトと設計原則

| 原則 | 内容 |
|---|---|
| **書くのは一瞬** | 起動〜入力開始まで1秒以内。タイトル・フォルダ・タグの入力は一切不要 |
| **整理はAIの仕事** | 分類・タグ付け・日時抽出・予定化・リマインド設定を自動で行う |
| **勝手にやるけど、取り消せる** | 自動処理はすべて「何をしたか」を表示し、ワンタップで元に戻せる |
| **探さなくても見つかる** | 言葉の言い換え・あいまいな記憶（「先月のあの店」）でも検索できる |
| **プライバシー優先** | 処理は原則オンデバイス。クラウドAIは任意設定（オプトイン） |

### 利用シーン例

```
入力: 「来週火曜15時 歯医者」
 → 📅 カレンダーに予定登録（12/15 15:00）
 → 🔔 前日20時・当日14時にリマインド
 → 🏷 分類: 予定 / 健康

入力: 「牛乳 卵 洗剤」
 → ✅ 買い物リストに3件追加
 → 📍 スーパー付近で通知（位置リマインド・任意）

入力: 「新規事業のアイデア: 地域の空き家を…」
 → 💡 分類: アイデア / 仕事
 → 🔗 過去の関連メモ「空き家 補助金」を自動リンク

入力: 「田中さんに資料送る 金曜まで」
 → ☑️ タスク化（期限: 12/11）
 → 🔔 木曜夕方に「明日締切」通知
 → 👤 人物: 田中さん に紐付け
```

---

## 2. 機能一覧

### 2.1 キャプチャ（入力）
- **クイック入力**: 起動直後にキーボードが開いた状態の入力欄（1行でもOK）
- **音声入力**: 押して話すだけ → 文字起こし（`SpeechAnalyzer` / オンデバイス）
- **写真・スクショ**: 画像内テキストをOCR（Vision `RecognizeDocumentsRequest`）→ チラシや名刺から予定・連絡先抽出
- **共有シート拡張**: Safari・他アプリからURLやテキストを送る
- **ウィジェット / ロック画面 / コントロールセンター / アクションボタン**からワンタップ入力
- **Siri / ショートカット**: 「魔法のノートにメモして…」（App Intents）
- **Apple Watch**: 音声でメモ

### 2.2 自動整理（AI）
- **自動分類**: 予定 / タスク / 買い物 / アイデア / 日記 / 学習 / 連絡先・人物 / 参考情報 / お金 など
- **自動タグ付け**: 内容から自由タグ（例: #健康 #仕事 #旅行）を生成し、既存タグに正規化
- **エンティティ抽出**: 日時・期間・場所・人物・金額・URL・電話番号
- **自動タイトル・要約**: 長いメモは1行タイトルと3行要約を生成
- **関連メモのリンク**: 意味的に近いメモを自動で紐付け
- **重複・統合提案**: 「同じ内容のメモが3件あります。まとめますか？」

### 2.3 スケジュール・リマインド（自動）
- **予定の自動登録**: 日時を含むメモ → iOSカレンダー（EventKit）へ登録
- **タスク化**: 「〜する」「〜まで」→ 期限付きタスク（アプリ内 + 任意でリマインダー.app連携）
- **スマートリマインド**: 予定の種類に応じた通知タイミングを自動決定
  - 通院・面会 → 前日夜 + 移動時間を考慮した出発前
  - 締切タスク → 前日 + 当日朝
  - 買い物 → 場所ベース（ジオフェンス）
- **あいまい日時の解釈**: 「来週あたり」「月末」「週明け」→ 候補を提示して確定
- **繰り返し検出**: 「毎週月曜 ゴミ出し」→ 繰り返し予定
- **デイリーブリーフ**: 朝に「今日の予定・期限タスク・忘れていそうなこと」を通知
- **フォローアップ**: 期限を過ぎた未完了タスクを再提案（「延期しますか？」）

### 2.4 検索・振り返り
- **ハイブリッド検索**: キーワード全文検索 + 意味検索（ベクトル）
- **自然文検索**: 「去年の夏に行ったカフェ」「田中さん関係のメモ」→ 日付・人物・カテゴリの条件に自動変換
- **自動コレクション（スマートフォルダ）**: カテゴリ・人物・場所・期間ごとの自動ビュー
- **タイムライン / カレンダービュー**: 日付軸でメモを見る
- **質問応答**: 「パスポートの期限っていつだっけ？」→ 該当メモから回答 + 出典表示

---

## 3. システムアーキテクチャ

### 3.1 全体構成

```
┌──────────────────────────────────────────────────────────────┐
│                         iOS App (SwiftUI)                      │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌──────────┐ │
│  │ Capture UI │  │ Inbox/Home │  │  Search    │  │ Calendar │ │
│  └─────┬──────┘  └─────▲──────┘  └─────▲──────┘  └────▲─────┘ │
│        │               │               │              │       │
│  ┌─────▼───────────────┴───────────────┴──────────────┴─────┐ │
│  │                 Domain Layer (UseCases)                   │ │
│  └─────┬────────────────────────────────────────────────────┘ │
│        │                                                       │
│  ┌─────▼──────────────── Intelligence Pipeline ─────────────┐ │
│  │ ① Normalize → ② Extract → ③ Classify → ④ Plan Actions    │ │
│  │   → ⑤ Execute (Calendar/Reminder/Notify) → ⑥ Embed/Index │ │
│  │                                                           │ │
│  │  AIProvider (protocol)                                    │ │
│  │   ├─ OnDeviceProvider  (Apple Foundation Models)  ← 既定  │ │
│  │   └─ CloudProvider     (Claude API 経由, オプトイン)      │ │
│  └─────┬────────────────────────────────────────────────────┘ │
│        │                                                       │
│  ┌─────▼──────────── Data Layer ────────────────────────────┐ │
│  │ SwiftData (Note, Task, Tag, Entity, Action…)              │ │
│  │ Vector Index (SQLite + sqlite-vec / 自前HNSW)             │ │
│  │ CloudKit 同期 (iPhone / iPad / Mac / Watch)               │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                                │
│  System連携: EventKit / UserNotifications / CoreLocation /     │
│             App Intents / WidgetKit / BackgroundTasks          │
└──────────────────────────────────────────────────────────────┘
          │ (オプトイン時のみ, 個人情報マスキング後)
          ▼
┌───────────────────────────┐
│ 軽量バックエンド (任意)     │
│  API Gateway → Claude API  │  ※ APIキーをアプリに埋め込まないための中継
└───────────────────────────┘
```

### 3.2 技術スタック

| 領域 | 採用技術 | 理由 |
|---|---|---|
| UI | SwiftUI | 宣言的UI、ウィジェット/Watchと共通化 |
| 状態管理 | Observation (`@Observable`) | 標準・軽量 |
| 永続化 | SwiftData | モデル定義が簡潔、CloudKit同期が容易 |
| 同期 | CloudKit (Private DB) | サーバー不要・E2Eに近いプライバシー |
| オンデバイスAI | Foundation Models framework（Guided Generation） | 無料・オフライン・プライバシー保護。構造化出力が可能 |
| クラウドAI（任意） | Claude API（高精度モード） | 長文要約・複雑な日時解釈・質問応答 |
| 日時抽出 | `NSDataDetector` + ルールベース + LLM | 決定的処理を先に、曖昧なものだけLLM |
| 埋め込み | `NLContextualEmbedding`（オンデバイス） | 意味検索用ベクトル |
| 全文検索 | SQLite FTS5（日本語は bigram / `NLTokenizer`） | 高速なキーワード検索 |
| 予定・リマインダー | EventKit | 標準カレンダー/リマインダーと双方向 |
| 通知 | UserNotifications（時刻・位置トリガー） | |
| 音声 | SpeechAnalyzer | オンデバイス文字起こし |
| OCR | Vision | 画像からテキスト |
| 外部連携 | App Intents / WidgetKit / Share Extension | Siri・ショートカット・ウィジェット |
| バックグラウンド | BackgroundTasks (`BGProcessingTask`) | 再分類・埋め込み再計算・ブリーフ生成 |

> 最小対応OS: iOS 26 以上を想定（Foundation Models が使えない端末ではルールベース + クラウド任意にフォールバック）。

---

## 4. インテリジェンス・パイプライン（中核）

メモ保存直後に非同期で実行。**ユーザーは保存した瞬間に次のメモへ進める**（処理はバックグラウンド）。

```
[入力テキスト]
   │
① Normalize   : 全角半角統一、音声認識の句読点補正、言語判定
   │
② Extract     : (a) NSDataDetector で日時/URL/電話/住所
   │            (b) 日本語日時ルール（「来週火曜」「明後日」「月末」「15時」）
   │            (c) LLM で人物・場所・金額・意図を構造化抽出
   │
③ Classify    : LLM Guided Generation で NoteAnalysis を生成（下記）
   │            + ユーザーの過去の修正履歴（Few-shot）で個人最適化
   │
④ Plan        : 抽出結果から「実行すべきアクション」を計画
   │            例) createEvent, createTask, scheduleReminder, addToList, linkNotes
   │
⑤ Execute     : 確信度 (confidence) に応じて自動実行 or 提案
   │            ・≥ 0.85 → 自動実行（バナーで通知 + 取り消し）
   │            ・0.5〜0.85 → 「提案」としてカード表示（1タップで確定）
   │            ・< 0.5  → 何もしない（分類のみ）
   │
⑥ Index       : 埋め込みベクトル生成 → ベクトルインデックス / FTS 更新
                 関連メモ探索 → 自動リンク
```

### 4.1 LLM構造化出力スキーマ（Foundation Models `@Generable`）

```swift
@Generable
struct NoteAnalysis {
    @Guide(description: "メモの主カテゴリ")
    var category: NoteCategory            // .event, .task, .shopping, .idea, .journal ...
    @Guide(description: "内容を表す日本語タグ。最大5個", .maximumCount(5))
    var tags: [String]
    @Guide(description: "20文字以内のタイトル")
    var title: String
    var intent: Intent                    // .remember, .doBy, .attend, .buy, .contact, .reference
    var people: [String]
    var places: [String]
    var temporalExpressions: [TemporalExpression]   // 原文の日時表現と解釈
    var actionItems: [ActionItem]
    @Guide(description: "0.0〜1.0の確信度")
    var confidence: Double
}

@Generable
struct ActionItem {
    var kind: ActionKind                  // .event, .task, .reminder, .shoppingItem
    var text: String
    var startISO8601: String?
    var endISO8601: String?
    var dueISO8601: String?
    var isAllDay: Bool
    var recurrence: String?               // RRULE 形式
}
```

**重要**: 相対日時（「来週火曜」）の絶対日付化は LLM に任せず、**Swift側の決定的ロジック**で行う（現在日時・タイムゾーン・週の始まり設定を使用）。LLM は「どの表現が日時か」の特定のみ担当 → 日付計算ミスを防ぐ。

### 4.2 個人最適化（学習）
- ユーザーがカテゴリ・タグ・日時を修正したら `Correction` として保存
- 次回以降の分類プロンプトに **類似メモ（ベクトル近傍）の修正例を Few-shot として注入**
- 「このタグは使わない」「歯医者は常に前日通知」等のルールを `UserRule` として学習・編集可能
- モデル再学習は不要（プロンプト + ルールで適応）→ 端末内で完結

### 4.3 スマートリマインドの決定ロジック

```
reminderPlan(for action):
  base = category別デフォルト
     event(通院/予約)   → [-1日 20:00, 開始 -60分]
     event(会議)        → [開始 -15分]
     task(期限あり)      → [期限 -1日 18:00, 期限当日 9:00]
     shopping           → [位置: 登録済みスーパー 半径200m]
  + 場所があれば: 移動時間(MapKit ETA) を考慮した「出発通知」
  + ユーザー通知時間帯（就寝中は送らない: 23:00〜7:00 を既定で回避）
  + 過去の反応学習: 通知を無視しがちな時間帯は避ける
```

### 4.4 AIプロバイダ切替

```swift
protocol AIProvider {
    func analyze(_ text: String, context: AnalysisContext) async throws -> NoteAnalysis
    func summarize(_ text: String) async throws -> String
    func answer(question: String, sources: [Note]) async throws -> Answer
}
```
- 既定: `OnDeviceProvider`（無料・オフライン）
- 設定で「高精度モード」ON → `CloudProvider`（バックエンド経由で Claude API）
  - 送信前に電話番号・メール・住所などを `[PHONE_1]` 等にマスキング → 応答後に復元
- 非対応端末 / オフライン → `RuleBasedProvider`（日時抽出 + キーワード辞書分類）

---

## 5. データモデル（SwiftData）

```swift
@Model final class Note {
    @Attribute(.unique) var id: UUID
    var rawText: String                 // ユーザーが書いたそのまま（改変しない）
    var title: String?                  // AI生成
    var summary: String?
    var category: NoteCategory
    var tags: [Tag]
    var entities: [Entity]
    var attachments: [Attachment]       // 画像・音声
    var actions: [NoteAction]           // このメモから生成された予定/タスク
    var linkedNotes: [Note]
    var source: CaptureSource           // .keyboard, .voice, .photo, .share, .siri, .watch
    var location: GeoPoint?             // 作成場所（任意）
    var createdAt: Date
    var updatedAt: Date
    var analysisState: AnalysisState    // .pending, .done, .failed, .userEdited
    var isPinned: Bool
    var isArchived: Bool
}

@Model final class TaskItem {
    var id: UUID
    var title: String
    var dueDate: Date?
    var isDone: Bool
    var priority: Int
    var sourceNote: Note?
    var reminderIDs: [String]           // UNNotificationRequest ID
    var ekReminderID: String?           // リマインダー.app連携時
}

@Model final class NoteAction {        // 「AIが何をしたか」の記録 = 取り消しの根拠
    var id: UUID
    var kind: ActionKind                // .createdEvent, .createdTask, .scheduledNotification ...
    var status: ActionStatus            // .suggested, .applied, .undone, .rejected
    var confidence: Double
    var payload: Data                   // JSON (日時, タイトル, EKEvent ID 等)
    var createdAt: Date
}

@Model final class Tag        { var name: String; var color: String; var isAuto: Bool; var aliases: [String] }
@Model final class Entity     { var type: EntityType; var value: String; var normalized: String }
@Model final class Person     { var name: String; var contactID: String?; var notes: [Note] }
@Model final class Correction { var noteID: UUID; var field: String; var before: String; var after: String; var createdAt: Date }
@Model final class UserRule   { var condition: String; var effect: String; var isEnabled: Bool }
```

ベクトルは SwiftData とは別の SQLite ファイル（`vectors.sqlite`）に `noteID → [Float]` で保存（同期対象外・端末ごとに再生成）。

---

## 6. 画面設計

```
TabView
├─ ✏️ ホーム（Inbox）
│   ├─ 上部: クイック入力欄（常にフォーカス可能）+ 🎤 + 📷
│   ├─ 「AIがやったこと」カード（取り消しボタン付き）
│   │    例: 「📅 歯医者 12/15 15:00 をカレンダーに登録しました [取り消す]」
│   ├─ 「確認待ちの提案」カード（1タップ確定 / 修正 / 却下）
│   └─ 最近のメモ（カテゴリアイコン付きフィード）
│
├─ 📅 今日 / スケジュール
│   ├─ 今日のブリーフ（予定・期限タスク・忘れそうなこと）
│   ├─ 週 / 月カレンダー（予定 + メモの作成日をドット表示）
│   └─ タスクリスト（期限順・完了スワイプ）
│
├─ 🗂 コレクション（自動整理ビュー）
│   ├─ カテゴリ別（予定 / タスク / 買い物 / アイデア / 日記 …）
│   ├─ タグクラウド
│   ├─ 人物別 / 場所別（地図表示）
│   └─ ユーザー作成スマートフォルダ（条件保存）
│
└─ 🔍 検索
    ├─ 自然文検索バー（「先月の田中さんとの打ち合わせ」）
    ├─ フィルタチップ（期間 / カテゴリ / 人物 / 添付あり）
    ├─ 結果: 一致箇所ハイライト + 関連度
    └─ 「質問する」モード: 回答 + 根拠メモへのリンク

メモ詳細
 ├─ 本文（編集可）
 ├─ AI解析パネル: カテゴリ・タグ・抽出日時・人物（タップで修正 → 学習）
 ├─ 生成されたアクション一覧（予定/タスク/通知）と状態
 └─ 関連メモ
```

### UX上の工夫
- **保存ボタンなし**: 入力確定（改行 or 閉じる）で自動保存
- **自動処理の可視化**: 処理中はメモに ✨ アニメーション、完了で分類アイコンに変化
- **初回は控えめに**: 最初の1週間は自動実行の閾値を高く（0.95）、ユーザーの承認率に応じて下げる
- **自動化レベル設定**: 「全部おまかせ」「提案だけ」「分類だけ」の3段階

---

## 7. 検索設計（ハイブリッド）

```
query
 ├─ ① クエリ解析（LLM）: 自然文 → { keywords, dateRange, category, people, semanticText }
 │     「去年の夏のカフェ」→ dateRange=2025/06-08, keywords=[カフェ], category=any
 ├─ ② FTS5 検索（keywords）           → スコア s_kw
 ├─ ③ ベクトル検索（semanticText）     → スコア s_vec（コサイン類似度 top-50）
 ├─ ④ メタデータフィルタ（日付・カテゴリ・人物）
 └─ ⑤ 統合ランキング: RRF (Reciprocal Rank Fusion) + 新しさ・ピン留め補正
```

- 日本語FTS: `NLTokenizer` で分かち書きした語をインデックス + bigram 併用で取りこぼし防止
- タグの表記ゆれ: `Tag.aliases`（「病院」「通院」「クリニック」→ #健康）で正規化

---

## 8. バックグラウンド処理と通知

| ジョブ | トリガー | 内容 |
|---|---|---|
| 解析キュー | メモ保存時 / 起動時 | `analysisState == .pending` を順次処理（オフライン時は保留） |
| デイリーブリーフ | `BGAppRefreshTask`（毎朝） | 当日の予定・タスク集計 → ローカル通知 |
| 再インデックス | `BGProcessingTask`（充電中） | 埋め込みモデル更新時の再計算、重複検出 |
| 通知再スケジュール | 予定変更時 / EventKit変更通知 | `EKEventStoreChanged` を監視して整合性維持 |

- iOSのローカル通知は **最大64件** の制限 → 直近のものから優先登録し、残りはバックグラウンドで順次補充
- 通知アクション: 「完了」「1時間後」「明日」「開く」をボタンで提供

---

## 9. プライバシー・セキュリティ

- 既定は**完全オンデバイス**（ネットワーク送信なし）
- クラウドAI利用は明示的オプトイン + 送信前マスキング + 送信ログを設定画面で確認可能
- CloudKit Private Database（Apple ID 単位、開発者もデータを閲覧不可）
- アプリロック（Face ID）、メモ単位の「ロック」（AI解析・同期対象外）
- 権限は**必要になった時点**で要求（カレンダー → 初めて予定を検出した時、位置 → 位置リマインド設定時）
- App Store プライバシーラベル: 「データ収集なし」（クラウドAI未使用時）を目指す

---

## 10. プロジェクト構成（Swift Package によるモジュール分割）

```
MagicNote/
├─ App/                         # @main, DI, ルーティング
├─ Features/
│   ├─ Capture/                 # 入力UI・音声・OCR
│   ├─ Home/                    # Inbox・提案カード
│   ├─ Schedule/                # 今日・カレンダー・タスク
│   ├─ Collections/
│   ├─ Search/
│   └─ Settings/
├─ Packages/
│   ├─ CoreModels/              # SwiftData モデル
│   ├─ Intelligence/            # Pipeline, AIProvider, 日時パーサ, 分類
│   ├─ DateParserJA/            # 日本語相対日時パーサ（単体テスト重点）
│   ├─ SearchEngine/            # FTS5 + Vector + RRF
│   ├─ Scheduling/              # EventKit, 通知, リマインド計画
│   └─ SharedUI/
├─ Extensions/
│   ├─ ShareExtension/
│   ├─ Widgets/                 # ホーム/ロック画面/コントロール
│   ├─ AppIntents/
│   └─ WatchApp/
└─ Backend/ (任意)              # Claude API 中継 (Cloudflare Workers 等)
```

---

## 11. 開発ロードマップ

| フェーズ | 期間目安 | 範囲 |
|---|---|---|
| **MVP (v0.1)** | 4〜6週 | クイック入力、SwiftData保存、日本語日時パーサ、ルールベース分類、ローカル通知、キーワード検索 |
| **v0.2 AI整理** | +4週 | Foundation Models 解析、自動タグ、提案カード/取り消し、EventKit 連携 |
| **v0.3 魔法の検索** | +3週 | 埋め込み・意味検索、自然文検索、関連メモリンク |
| **v0.4 どこでも入力** | +3週 | 音声・OCR・共有シート・ウィジェット・Siri |
| **v0.5 賢いリマインド** | +3週 | 位置通知、移動時間考慮、デイリーブリーフ、通知反応学習 |
| **v1.0** | +4週 | CloudKit同期、Watch、個人最適化（修正学習）、高精度クラウドモード、App Store公開 |

### MVPの成功指標
- メモ作成までの時間: 起動から **2秒以内**
- 日時抽出の正解率: テストセット（日本語表現300件）で **95%以上**
- 自動分類の承認率（修正されなかった割合）: **85%以上**
- 検索で目的のメモが上位3件に入る率: **90%以上**

---

## 12. 主なリスクと対策

| リスク | 対策 |
|---|---|
| AIの誤登録でカレンダーが汚れる | 確信度閾値・取り消し・アプリ専用カレンダー「魔法のノート」に登録（既定） |
| 日本語の曖昧な日時（「今度」「近いうち」） | 日時確定せず「いつ頃？」提案カードで1タップ選択 |
| オンデバイスLLMの非対応端末 | RuleBasedProvider へフォールバック、クラウドモード案内 |
| 通知過多で鬱陶しい | 1日の通知上限・まとめ通知・おやすみ時間・反応学習 |
| バッテリー消費 | 解析は保存時の1回のみ、重い再計算は充電中のみ |
| 通知の64件制限 | 直近優先登録 + バックグラウンド補充 |

---

## 13. 0円で作る構成（コストゼロ方針）

**方針: お金がかかる要素はすべて外し、端末内だけで完結させる。**

| 要素 | 当初案 | 0円構成 |
|---|---|---|
| AI分類 | 端末内AI + クラウドAI（任意） | **端末内AI（Foundation Models）のみ**。非対応機種はルールベース |
| バックエンド | Claude API 中継サーバー | **なし** |
| 同期 | CloudKit | **なし**（端末内保存のみ。バックアップは iPhone 本体の iCloud バックアップに任せる） |
| 意味検索 | NLContextualEmbedding | そのまま（無料・端末内） |
| 通知・カレンダー | ローカル通知 / EventKit | そのまま（無料） |
| 配布 | App Store | **自分の iPhone に Xcode から直接インストール** |

### 必要なもの・制約
- **Mac が必須**（Xcode は Mac でしか動かない）。Xcode 自体は無料
- **無料の Apple ID で自分の iPhone に入れられる**が、署名が **7日で切れる** → 週1回 Mac につないで再インストールが必要
  - 登録できるアプリ数・端末数にも上限あり（自分用1アプリなら問題なし）
- 無料アカウントでは **iCloud/CloudKit・プッシュ通知が使えない** → 同期は諦める。**ローカル通知は使えるのでリマインドは問題なし**
- 端末内AI（Apple Intelligence）は **iPhone 15 Pro 以降**が必要。それ以前の機種はルールベース分類で動かす
- 将来 App Store で公開したくなったら Apple Developer Program（年額 12,980円）が必要。そのとき CloudKit 同期を追加する

### 0円構成でのロードマップ修正
- v1.0 から「CloudKit同期」「高精度クラウドモード」「バックエンド」を削除
- Apple Watch・ウィジェットは後回し（App Groups 等で無料署名の制限に当たりやすいため）

---

## 14. 既存アプリとの比較

完全に同じものは見当たらないが、近いアプリは多数ある。

| アプリ | できること | 足りない点 |
|---|---|---|
| Apple 純正 メモ / リマインダー / カレンダー（iOS 26） | リマインダーの自動カテゴリ分け、共有テキストからのリマインダー提案（Apple Intelligence） | メモ→予定の自動登録はしない。3アプリに分かれていて「一か所に書くだけ」にならない |
| TickTick / Todoist（無料プランあり） | 「明日15時 歯医者」を自然文で日時解釈してタスク化 | メモの自動分類・意味検索は弱い。高度機能は有料 |
| AI メモ系（Synote, Voice Note Pro, LOMY AI 等） | 自動分類 + 予定・リマインダー提案 | 多くがサブスク課金 or クラウド送信。日本語の精度は未知数 |

### このアプリの差別化ポイント
1. **完全無料・完全オフライン**（データが端末から出ない）
2. **日本語の日時表現に特化**したパーサ（「週明け」「月末」「明後日の夕方」）
3. **メモ・予定・タスク・検索が一つの入力欄で完結**
4. 自分専用なので、自分の使い方に合わせて好きに改造できる

> **まず試すなら**: 作る前に「TickTick 無料版 + 純正メモ」を1週間使ってみて、何が不満かを書き出すと、自作で本当に欲しい機能がはっきりする。

---

## 15. 次のステップ（提案）

1. `DateParserJA` を先に実装し、日本語日時表現のテストセットを整備（アプリの心臓部）
2. SwiftUI でクイック入力 + Inbox のプロトタイプを作成し、入力体験を検証
3. Foundation Models で `NoteAnalysis` の分類精度を実データで評価
4. 提案カード／取り消しUXのユーザーテスト
