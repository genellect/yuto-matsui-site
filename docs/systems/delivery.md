# デプロイとインフラ

Cloudflareの構成、デプロイ、設定変更、復旧の手順です。

## 目次

- [デプロイ](#デプロイ)
- [HTTPヘッダー](#httpヘッダー)
- [リダイレクト](#リダイレクト)
- [設定の確認](#設定の確認)
- [設定の変更](#設定の変更)
- [復旧](#復旧)

## デプロイ

| 項目 | 設定 |
|---|---|
| Cloudflare Pagesのプロジェクト | `yuto-matsui-site` |
| 本番ブランチ | `main` |
| ビルドコマンド | `npm run typecheck && npm run build && npm run verify` |
| 出力ディレクトリ | `out` |
| プレビュー | `main`以外のすべてのブランチ |

`main`にマージすると、Cloudflare Pagesがビルドとデプロイを行い、GitHub Actionsの`Production verification`が結果を検証します。検証項目は次のとおりです。

- 公開ページのステータスと、配信中のコミット
- 静的ファイルの内容（SHA-256）
- リダイレクトとHTTPヘッダー

配信中のコミットは、レスポンスヘッダー`X-Portfolio-Commit`で確認できます。

## HTTPヘッダー

静的ファイルのヘッダーは`public/_headers`で定義します。Pages Functionsのレスポンスには適用されないため、必要なヘッダーは各Functionで設定します。

| ヘッダー | 値 |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000` |
| `X-Frame-Options` | `DENY` |
| `Link` | `/`と`/en/`で、ファーストビューの画像を先読み |

> [!WARNING]
> HSTSを無効にする場合は、ヘッダーを削除する前に`max-age=0`を配信してください。`includeSubDomains`と`preload`は、解除が難しいため使用しません。

## リダイレクト

| ルール | 動作 |
|---|---|
| Redirect from HTTP to HTTPS | HTTPSへリダイレクト |
| Redirect from WWW to root | `www`なしのドメインへリダイレクト |
| Canonicalize Founder aliases | `/founder*`を`/`へリダイレクト |
| Return COMPASS routes to pages.dev | COMPASSの旧URLをリダイレクト |
| Bulk Redirect（COMPASS側） | COMPASSの`/founder`、`/en`を、このサイトへリダイレクト |

### COMPASSへのリダイレクト

このドメインは、以前COMPASSの配信に使用していました。`Return COMPASS routes to pages.dev`は、旧URLを維持するため、除外対象以外のすべてのパスを`compass-official.pages.dev`へ301リダイレクトします。

除外対象のパスは次のとおりです。

| 条件 | パス |
|---|---|
| 完全一致 | `/`、`/contact`、`/contact/`、`/api/contact`、`/admin`、`/admin/`、`/admin/api`、`/robots.txt`、`/sitemap.xml`、IndexNowのキーファイル |
| 前方一致 | `/en`、`/_next/`、`/images/`、`/founder`、`/cdn-cgi/`、`/.well-known/acme-challenge/` |

新しいパスを公開する場合は、次の手順で除外対象に追加します。

1. 現在のルールの条件式を、PRに記録します。
2. Cloudflareダッシュボードの**Rules**で、条件式に新しいパスの除外を追加します。
3. ページを追加するPRをマージします。
4. 新しいパスが`200`を返し、COMPASSの旧URLが引き続きリダイレクトされることを確認します。

> [!IMPORTANT]
> 除外の追加は、ページの公開前に行ってください。301リダイレクトはブラウザにキャッシュされるため、過去にアクセスしたユーザーには、変更後もリダイレクトが続く場合があります。

## 設定の確認

本番環境の設定は、Cloudflare APIで確認できます。

| 確認項目 | エンドポイント |
|---|---|
| 環境変数、バインディング、最新のデプロイ | `GET /accounts/{account_id}/pages/projects/yuto-matsui-site` |
| リダイレクトルール | `GET /zones/{zone_id}/rulesets/phases/http_request_dynamic_redirect/entrypoint` |
| 通知先アドレスの確認状態 | `GET /accounts/{account_id}/email/routing/addresses` |
| 問い合わせの件数と通知の状態 | `POST /accounts/{account_id}/d1/database/{database_id}/query` |

環境変数の値、メールアドレス、問い合わせの内容は、PRや報告に記載しません。

### APIトークン

クラウド環境`yuto-matsui-site`では、`api.cloudflare.com`へのリクエストにトークンが自動的に付与されます。

| 範囲 | 権限 |
|---|---|
| アカウント | Account Settings: Read、Cloudflare Pages: Edit、D1: Edit、Account Analytics: Read、Email Routing Addresses: Read、Turnstile: Read |
| ゾーン | Zone: Read、Analytics: Read、Email Routing Rules: Read、DNS: Read、Zone WAF: Read、Single Redirect: Read |

- PagesとD1には書き込み権限がありますが、通常は読み取りにのみ使用します。
- キャッシュルール、URL書き換えルール、TLSなどのゾーン設定は、この権限では取得できません。
- 環境のネットワーク設定で、`*.yuto-matsui-site.pages.dev`、`cdn.playwright.dev`、`playwright.download.prss.microsoft.com`へのアクセスを許可します。

## 設定の変更

設定の変更には、オーナーの承認が必要です。適用の順序は[インフラとデータベースの変更](../CONTRIBUTING.md#インフラとデータベースの変更)を参照してください。

1. 現在の設定と復旧手順を、PRに記録します。
2. 変更を適用します。
3. 動作を確認します。
4. 結果を`docs/records/deployments/`に記録し、このドキュメントを更新します。

> [!CAUTION]
> Pagesのプロジェクト設定をAPIの`PATCH`で更新する場合は、変更する項目のみを送信してください。環境変数が失われた場合、シークレットの値は復元できません。更新の前後で、環境変数の名前と種類が一致することを確認します。

## 復旧

| 障害 | 対処 |
|---|---|
| ページまたはPages Functionsの不具合 | Cloudflare Pagesで、直前の正常なデプロイへロールバックします。 |
| リダイレクトの設定ミス | ルールの条件式を、変更前の内容に戻します。 |
| ドメインの切り戻し | [切り替えの記録](../records/deployments/2026-11-15-cutover.md)に記載の手順で、COMPASSの配信に戻します。 |

復旧後は、次の項目を確認します。

- `/`、`/en/`、`/contact/`が`200`を返す
- [問い合わせAPIの応答](contact.md#疎通確認)が正常である
- COMPASSの旧URLがリダイレクトされる

コードの不具合の場合は、続けて[緊急対応](../CONTRIBUTING.md#緊急対応)の手順で`main`をリバートします。

### 互換ファイル

`scripts/finalize-delivery.mjs`は、`/founder/`、`/founder-robots.txt`、`/founder-sitemap.xml`に、現在のページと同じ内容を出力します。移行前のURL書き換えルールと、旧構成への切り戻しに必要です。
