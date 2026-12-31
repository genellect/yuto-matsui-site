# 開発環境とテスト

セットアップの手順は[クイックスタート](README.md#クイックスタート)を参照してください。

## コマンド

| コマンド | 説明 |
|---|---|
| `npm run dev` | 開発サーバーを起動 |
| `npm run typecheck` | 型チェックを実行 |
| `npm run build` | 静的サイトを`out/`に出力 |
| `npm run verify` | `out/`の内容を検証 |
| `npm run serve` | `out/`を`http://127.0.0.1:8798`で配信 |
| `npm run test:e2e` | E2Eテストを実行 |
| `npm run compare` | 本番環境との表示の差分を検出 |
| `npm run design:capture` | デザインレビュー用のスクリーンショットと計測値を出力 |
| `npm run sitemap` | `src/pages.ts`から`public/sitemap.xml`を生成 |
| `npm run check:docs` | ドキュメントのリンクを検証 |

## テスト

| 種類 | 対象 | 実行方法 |
|---|---|---|
| 単体テスト | Pages Functions、集計処理、ビルド検証、ブログの記事 | `node --test tests/*.test.ts tests/*.test.mjs` |
| ビルド検証 | 画像の欠損、ページ定義との整合性、Functionsの範囲、HTTPヘッダー | `npm run verify` |
| E2Eテスト | ユーザー操作、フォーム送信、フォールバック表示、計測 | `npm run test:e2e` |
| アクセシビリティ | WCAG 2.1 A/AA（axe-core） | `npx playwright test tests/e2e/accessibility.spec.ts` |
| 表示の比較 | DOM、計算済みスタイル、描画結果、通信 | `npm run compare` |

`verify`、E2Eテスト、表示の比較は、`npm run build`の実行後に行います。

レイアウトや視覚的な品質は自動テストの対象外です。[デザインレビュー](design/review.md)で評価します。

### E2Eテスト

特定のファイルだけを実行する場合は、パスを指定します。

```sh
npx playwright test tests/e2e/contact.spec.ts
```

プレビュー環境に対して実行する場合は、`RESPONSIVE_BASE_URL`を指定します。

```sh
RESPONSIVE_BASE_URL=<プレビューURL> npx playwright test tests/e2e/contact.spec.ts
```

`tests/support/responsive-fixture.ts`は、計測データ、外部フォーム、`/api/contact`への送信を遮断します。新しいテストでも、このフィクスチャを使用してください。

ブログなど、プレビュー限定のページも対象に含める場合は、`PREVIEW_PAGES=1`を指定してビルドとテストを実行します。CIのE2Eテストは、この設定で実行します。

```sh
PREVIEW_PAGES=1 npm run build
PREVIEW_PAGES=1 npm run test:e2e
```

失敗時のスクリーンショットとトレースは`test-results/`に出力されます。CIでは`browser-evidence-<shard>`として14日間保存されます。

### アクセシビリティテスト

`accessibility.spec.ts`の`known`は、既知の違反の一覧です。新しい違反が発生した場合と、解消した違反が一覧に残っている場合に、テストが失敗します。

### 表示の比較

意図しない表示の変化を検出するテストです。必須ではありません。

| 使用する場合 | 使用しない場合 |
|---|---|
| 表示を変更しないリファクタリング | 表示を意図して変更する場合 |
| 依存パッケージの更新 | ドキュメントの変更 |
| `src/inherited/`、`src/shared/`の変更 | テストだけの変更 |

1. 本番環境からベースラインを取得します。

   ```sh
   npm run compare -- capture
   ```

2. ビルドしたサイトを配信します。

   ```sh
   npm run serve
   ```

3. 別のターミナルで比較します。

   ```sh
   npm run compare -- check http://127.0.0.1:8798
   ```

> [!IMPORTANT]
> 差分が検出された場合は、原因を特定する前にベースラインを更新しないでください。

3DのCanvasは比較の対象外です。許容する差分は`scripts/compare.mjs`で定義しています。

## 環境変数

ローカル開発に必須の環境変数はありません。

| 名前 | 用途 |
|---|---|
| `RESPONSIVE_BASE_URL` | E2Eテストの対象URL |
| `PREVIEW_PAGES` | `1`を指定すると、[プレビュー限定のページ](architecture.md#プレビュー限定のページ)をビルドとテストに含める |
| `CHROMIUM_PATH` | `design:capture`で使用するChromiumのパス。Playwright標準のブラウザを取得できない環境で指定 |

Cloudflare側の環境変数は、[お問い合わせ](systems/contact.md#環境変数)と[アクセス計測](systems/analytics.md#環境変数)を参照してください。

## CI

GitHub Actionsの`CI`ワークフローは、`build`と`e2e`を並列に実行します。必須チェックの`verify`は、両方の成功を条件とします。

E2Eテストの範囲は、PRの変更内容から決定します。

| 変更内容 | 実行するE2Eテスト |
|---|---|
| Markdown、`.claude/`、PRテンプレートのみ | なし |
| お問い合わせ機能のみ | お問い合わせ、管理画面 |
| 上記以外、`main`へのプッシュ | すべて（3分割で並列実行） |

## 手動での確認

- Safariに影響する変更は、WebKitまたはiPhoneの実機で確認します。
- 画像や3D変形を変更した場合は、操作前の表示を確認します。画像の読み込み完了だけでは、描画の欠落を検出できません。
- 確認結果には、URL、ビューポート、デバイスピクセル比、コミットを記載します。
