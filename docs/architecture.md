# アーキテクチャ

Next.jsのStatic Exportで生成した静的ファイルを、Cloudflare Pagesから配信します。全体の構成図は[開発者ガイド](README.md#アーキテクチャ)を参照してください。

## 目次

- [ルーティング](#ルーティング)
- [ディレクトリ構成](#ディレクトリ構成)
- [スタイル](#スタイル)
- [画像と動画](#画像と動画)
- [外部サービス](#外部サービス)
- [ページの追加](#ページの追加)

## ルーティング

### ページ

| パス | 実装 | インデックス | 計測 |
|---|---|---|---|
| `/` | `src/app/(ja)/` | 許可 | 有効 |
| `/en/` | `src/app/(en)/en/` | 許可 | 有効 |
| `/contact/` | `src/app/(contact)/contact/` | `noindex` | 有効 |
| `/admin/` | `src/app/(admin)/admin/` | `noindex` | 無効 |

ページの定義は`src/pages.ts`で管理します。サイトマップ、ビルド検証、本番環境の検証、アクセシビリティテスト、デザインレビュー用の撮影は、この定義を参照します。

各ページは専用のルートグループとルートレイアウトを持ち、グローバルCSSとメタデータを共有しません。

### API

| エンドポイント | 実装 | ドキュメント |
|---|---|---|
| `POST /api/contact` | `functions/api/contact.ts` | [お問い合わせ](systems/contact.md) |
| `/admin/api` | `functions/admin/api.ts` | [アクセス計測](systems/analytics.md) |

Pages Functionsの対象パスは`public/_routes.json`で制限しています。

## ディレクトリ構成

```text
.
├── src/
│   ├── app/          ルートとレイアウト
│   ├── content/      表示テキスト、作品、経歴のデータ
│   ├── ja/           日本語版のコンポーネントとスタイル
│   ├── en/           英語版のコンポーネントとスタイル
│   ├── shared/       両言語で共有するコンポーネント
│   ├── contact/      お問い合わせのUI、入力検証
│   ├── admin/        管理画面のUI、集計処理
│   ├── inherited/    移行元から引き継いだスタイルと初期化スクリプト
│   ├── pages.ts      ページの定義
│   └── site.ts       サイトの公開設定
├── functions/        Cloudflare Pages Functions
├── migrations/       D1のマイグレーション
├── public/           静的ファイル、HTTPヘッダー、ルーティング設定
├── scripts/          ビルド、検証、素材生成のスクリプト
├── tests/            単体テスト、E2Eテスト、比較用のベースライン
└── docs/             ドキュメント
```

ルートの`README.md`と`assets/`は、`genellect/genellect`リポジトリの複製です。このリポジトリでは編集せず、複製元の変更を反映します。

## スタイル

| 種類 | 場所 | 用途 |
|---|---|---|
| 継承CSS | `src/inherited/styles/` | 移行元から引き継いだスタイル。`/`と`/en/`でのみ使用 |
| グローバルCSS | `src/en/english-founder-global.css` | 英語版の基本設定 |
| CSS Modules | 各コンポーネントのディレクトリ | ページとコンポーネントのスタイル |

新しいスタイルはCSS Modulesに記述します。カラーなどの値は、各モジュールの先頭でCSS変数として定義しています。使用方法は[デザインシステム](design/system.md)を参照してください。

> [!WARNING]
> `src/inherited/`の内容と読み込み順は変更しないでください。日本語版と英語版の表示が依存しています。上書きが必要な場合は、CSS Modulesで行います。

`src/ja/founder.module.css`は、お問い合わせと管理画面のヘッダー、フッターでも使用しています。変更時は、これらのページも確認してください。

## 画像と動画

- 画像を差し替える場合は、ファイル名を変更します。同じファイル名では、ブラウザに最大4時間キャッシュされた古い画像が表示されます。
- ファーストビューの画像を変更する場合は、`public/_headers`の`Link`ヘッダーも更新します。
- 3D表示と動画には、読み込み前と失敗時に表示する静止画を用意します。
- 第三者の素材を追加する場合は、[画像クレジット](legal/image-credits.md)と[THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md)に記載します。

## 外部サービス

| サービス | 用途 | 障害時の影響 |
|---|---|---|
| Cloudflare Pages | ホスティング、Functions | サイト全体が利用不可 |
| Cloudflare D1 | 問い合わせの保存 | 問い合わせを受付不可。入力内容は画面に保持 |
| Cloudflare Turnstile | ボット対策 | 問い合わせを送信不可。メールアドレスを案内 |
| Cloudflare Email Service | 問い合わせの通知 | 受付は継続。通知の失敗を履歴に記録 |
| Google Analytics 4 | アクセス計測、管理画面のデータ | 計測と管理画面が利用不可 |
| Google Identity Services | 管理画面の認証 | 新規ログインが不可 |
| COMPASS | 旧URLのリダイレクト先 | サイトの表示には影響なし |

個人情報は、D1と通知メールにのみ保存されます。

## ページの追加

新しいページは、専用のルートグループに作成します。

> [!WARNING]
> `src/app/(ja)/`の下にページを追加しないでください。継承CSSと、COMPASSの既定メタデータが適用されます。

1. `src/app/(<name>)/<path>/`に`layout.tsx`と`page.tsx`を作成します。`lang`属性、タイトル、説明文、canonical、OGP、robotsを設定します。
2. 日本語版と英語版の両方を用意する場合は、`alternates.languages`で相互に参照します。
3. 計測を有効にする場合は、`<head>`に`LinkerUrlCleanup`、`<body>`の末尾に`PortfolioAnalytics`を配置します。
4. `src/pages.ts`にページを追加し、サイトマップを生成します。

   ```sh
   npm run sitemap
   ```

5. ヘッダー、モバイルメニュー、フッターに、必要なリンクを追加します。
6. ユーザー操作を含む場合は、E2Eテストを追加します。アクセシビリティテストは`src/pages.ts`から自動的に対象になります。
7. ビルドして検証します。

   ```sh
   npm run build && npm run verify
   ```

> [!IMPORTANT]
> `/en`以外の新しいパスは、Cloudflareのリダイレクトルールの除外対象に追加するまで公開できません。マージ前に[COMPASSへのリダイレクト](systems/delivery.md#compassへのリダイレクト)の手順を実施してください。

Pages Functionsを追加する場合は、`public/_routes.json`と`scripts/verify-build.mjs`も更新します。
