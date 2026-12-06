# FORM

**Shape your days. Shape yourself.**

毎日のジャーナルアプリ。書いた文章から予定・タスク・買い物・目標・習慣・アイデアの候補を見つけ、あなたが承認したものだけを iPhone のカレンダー・リマインダー・アラームへ渡します。
iPhone の Safari で開いて「ホーム画面に追加」して使う Web アプリ（PWA）。Mac 不要・運用費0円。

- アプリ: https://ichisho529-dev.github.io/Note/
- 計画書: [docs/FORM_PLAN.md](docs/FORM_PLAN.md) ／ 旧設計: [docs/DESIGN.md](docs/DESIGN.md)

## できること（Phase 1 の途中）
- Journal: 1日1ページ、自動保存、過去のページの閲覧・編集・削除（元に戻せる）、ことば・時期で検索
- 解析（端末内・ルールベース）: 1つの文章から複数の候補を抽出。「夕方」「帰りに」は時刻にせず、分からない点は確認画面で聞く
- 確認画面: 種類・タイトル・日時を直して「承認」/「無視」。**勝手には登録しない**
- Schedule（今日・1週間・日付のないタスク・買い物リスト）、Growth（最小版）、Profile（テーマ・バックアップなど）
- iPhone の「ショートカット」経由で カレンダー・リマインダー・時計のアラームに登録（ボタンを押したときだけ）
- ライト / ダーク / 自動、オフライン対応

データはすべて端末内（IndexedDB）に保存され、外部には送信されません。有料のサービス・API は使っていません。

## 開発
```
npm install
npm run dev     # 開発サーバー
npm test        # テスト
npm run build   # dist/ にビルド
```
`main` または作業ブランチに push すると GitHub Actions が GitHub Pages に公開します。
