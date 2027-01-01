# 開発者ガイド

[yuto-matsui.com](https://yuto-matsui.com/)の開発・運用ドキュメントです。

> [!NOTE]
> ルートの[README](../README.md)はGitHubプロフィールの複製です。開発に関する情報は、このディレクトリで管理しています。

## 目次

- [概要](#概要)
- [アーキテクチャ](#アーキテクチャ)
- [技術スタック](#技術スタック)
- [クイックスタート](#クイックスタート)
- [環境](#環境)
- [ドキュメント一覧](#ドキュメント一覧)
- [トラブルシューティング](#トラブルシューティング)
- [ライセンス](#ライセンス)

## 概要

| 機能 | URL | 説明 |
|---|---|---|
| ポートフォリオ | `/`、`/en/` | 日本語版と英語版。それぞれ独立したデザインを持つ |
| お問い合わせ | `/contact/` | 問い合わせの受付、保存、メール通知 |
| ブログ | `/blog/` | 技術、考え方、日々の記事。プレビュー環境でのみ表示 |
| アクセス計測 | `/admin/` | yuto-matsui.comとCytellectのGA4データを集計する管理画面。オーナー専用 |

## アーキテクチャ

```mermaid
flowchart LR
  user([訪問者・オーナー])

  subgraph cf[Cloudflare]
    edge[リダイレクト・WAF]
    static[Pages<br>静的ページ]
    contact[Pages Function<br>/api/contact]
    admin[Pages Function<br>/admin/api]
    turnstile[Turnstile]
    d1[(D1<br>問い合わせ履歴)]
    mail[Email Service]
  end

  compass[COMPASS<br>別のサイト]
  inbox([オーナーの受信箱])
  login[Googleログイン]
  ga4[(GA4)]

  user --> edge
  edge --> static
  edge --> contact
  edge --> admin
  edge -. COMPASSの旧URL .-> compass
  contact -- ボット検証 --> turnstile
  contact -- 保存 --> d1
  contact -- 通知 --> mail
  mail --> inbox
  admin -- 本人確認 --> login
  admin -- 集計値の取得 --> ga4
  static -. アクセス計測 .-> ga4
```

ページは静的HTMLとしてビルドし、Cloudflare Pagesから配信します。サーバーサイドの処理は、2つのPages Functionsに限定しています。詳細は[アーキテクチャ](architecture.md)を参照してください。

## 技術スタック

| 分類 | 技術 |
|---|---|
| フロントエンド | Next.js（Static Export）、React、TypeScript、CSS Modules、Three.js |
| バックエンド | Cloudflare Pages Functions、D1、Email Service、Turnstile |
| ホスティング | Cloudflare Pages |
| 計測 | Google Analytics 4 |
| テスト | Node.js Test Runner、Playwright、axe-core |
| CI | GitHub Actions |

バージョンは`package.json`と`.node-version`を参照してください。

## クイックスタート

### 前提条件

- Node.js（`.node-version`と同じバージョン）
- Bash

### セットアップ

1. リポジトリをクローンします。

   ```sh
   git clone https://github.com/genellect/yuto-matsui-site.git
   cd yuto-matsui-site
   ```

2. 依存パッケージと、E2Eテスト用のブラウザをインストールします。

   ```sh
   bash scripts/dev-bootstrap.sh
   ```

3. 開発サーバーを起動します。

   ```sh
   npm run dev
   ```

ローカル開発に環境変数は不要です。Pages Functionsはローカルでは動作しないため、単体テストとプレビュー環境で確認します。

利用できるコマンドは[開発環境とテスト](development.md)を参照してください。

## 環境

| | ローカル | プレビュー | 本番 |
|---|---|---|---|
| URL | `127.0.0.1` | `*.yuto-matsui-site.pages.dev` | `yuto-matsui.com` |
| デプロイ契機 | — | `main`以外のブランチへのプッシュ | `main`へのマージ |
| 問い合わせの保存 | 非対応 | プレビュー用データベース | 本番データベース |
| メール通知 | 非対応 | 無効 | 有効 |
| アクセス計測 | 無効 | 無効 | 有効 |
| 管理画面 | ログイン不可 | サンプルデータ | 実データ |
| ブログ | `npm run dev`で表示 | 表示 | 非公開 |
| 検索エンジン | — | `noindex` | ページごとに設定 |

## ドキュメント一覧

### 開発

| ドキュメント | 内容 |
|---|---|
| [コントリビューションガイド](CONTRIBUTING.md) | ブランチ運用、プルリクエスト、リリース、緊急対応 |
| [開発環境とテスト](development.md) | コマンド、テスト、CI |
| [アーキテクチャ](architecture.md) | システム構成、ディレクトリ構成、ページの追加方法 |

### プロダクトとデザイン

| ドキュメント | 内容 |
|---|---|
| [プロダクト方針](product.md) | ポジショニング、対象読者、文章のガイドライン |
| [デザイン原則](design/principles.md) | 設計の判断基準と進め方 |
| [デザインシステム](design/system.md) | カラー、タイポグラフィ、レイアウト、コンポーネント |
| [デザインレビュー](design/review.md) | レビューの手順と評価基準 |

### 運用

| ドキュメント | 内容 |
|---|---|
| [お問い合わせ](systems/contact.md) | API仕様、データモデル、運用手順 |
| [アクセス計測](systems/analytics.md) | イベント仕様、管理画面、認証 |
| [デプロイとインフラ](systems/delivery.md) | デプロイ、リダイレクト、復旧手順 |
| [意思決定の記録](decisions/README.md) | 主要な設計判断とその理由 |
| [作業記録](records/README.md) | 過去の移行や設定変更の記録 |

AIエージェント向けの指示は[AGENTS.md](../AGENTS.md)で管理しています。

## トラブルシューティング

| 症状 | 対処 |
|---|---|
| セットアップがNode.jsのバージョンエラーで停止する | `.node-version`に記載のバージョンへ切り替えます。 |
| E2Eテストがブラウザを検出できない | `npx playwright install --with-deps chromium`を実行します。 |
| `npm run verify`がページ定義の不一致で失敗する | `src/pages.ts`とページのメタデータを確認します。[ページの追加](architecture.md#ページの追加)を参照してください。 |
| `main`より遅れているためPRをマージできない | [mainの取り込み](CONTRIBUTING.md#mainの取り込み)を参照してください。 |
| 新しいページがCOMPASSへリダイレクトされる | [COMPASSへのリダイレクト](systems/delivery.md#compassへのリダイレクト)を参照してください。 |
| 差し替えた画像が反映されない | [画像と動画](architecture.md#画像と動画)を参照してください。 |
| 問い合わせの通知が届かない | [お問い合わせのトラブルシューティング](systems/contact.md#トラブルシューティング)を参照してください。 |
| 本番環境で障害が発生した | [緊急対応](CONTRIBUTING.md#緊急対応)を参照してください。 |

## ライセンス

Copyright (c) 2026 Yuto Matsui. All rights reserved.

利用条件は[LICENSE](../LICENSE)と[利用許可](legal/permissions.md)、第三者の素材は[THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md)を参照してください。
