# 配信

## 流れ

```text
PR ─▶ CI verify ─▶ mainへsquash merge ─▶ Cloudflare Pagesがbuildと公開 ─▶ Production verification
 └─▶ branchごとのPreview
```

- Pages projectは `yuto-matsui-site`、本番branchは `main`、出力は `out`。
- build commandは `npm run typecheck && npm run build && npm run verify`。
- Previewは、main以外のすべてのbranchで作られ、noindexになる。
- mainは、PRとCI `verify` の成功を必須にして保護している。

応答の `X-Portfolio-Commit` が、公開中のcommitを示す。GitHub Actionsの `Production verification` が、公開ページ（`src/pages.ts`）の200とcommit、静的fileの中身、HTTPの契約（`scripts/http-contract.mjs`）を本番で確かめる。静的fileは古いheaderのままcacheに残ることがあるので、中身のSHA-256で比べる。

## Pages Function

`/api/contact` と `/admin/api` の2本だけ。`public/_routes.json` で対象を絞り、ほかは静的に配信する。`npm run verify` が境界を確かめる。

## header

`public/_headers` が正本。

- すべての静的なpathに、`Strict-Transport-Security: max-age=31536000` と `X-Frame-Options: DENY` を付ける。
- HSTSには `includeSubDomains` と `preload` を付けない。やめるときは、行を消す前に `max-age=0` を配信する。
- `/` と `/en/` には、最初の画面の画像を先に読む `Link` がある。
- Functionの応答には `_headers` が効かない。必要なheaderはFunctionで付ける。

## 転送

| 規則（Cloudflare） | 動き |
|---|---|
| Redirect from HTTP to HTTPS | HTTPSへ301 |
| Redirect from WWW to root | apexへ301 |
| Canonicalize Founder aliases | `/founder*` を `/` へ301 |
| Return COMPASS routes to pages.dev | 下記 |
| Bulk Redirect（COMPASS側の6件） | `compass-official.pages.dev` の旧 `/founder`、`/en` をこのサイトへ301 |

### COMPASSへの転送

`Return COMPASS routes to pages.dev` は、**除外したpath以外をすべて** `compass-official.pages.dev` の同じpathへ301で送る。以前このドメインで公開していたCOMPASSのURLを守るための規則。

除外しているpath：

- 完全一致：`/`、`/robots.txt`、`/sitemap.xml`、IndexNowの鍵、`/contact`、`/contact/`、`/api/contact`、`/admin`、`/admin/`、`/admin/api`
- 前方一致：`/_next/`、`/images/`、`/cdn-cgi/`、`/founder`、`/en`、`/.well-known/acme-challenge/`

apex直下に新しいpathを公開するときは、先に除外を加える。301はブラウザーに残るので、公開してから直すと、以前に開いた人には転送が続くことがある。

## 本番の状態を読む

ContactやCloudflareに関わる作業では、コードを読む前に本番の設定をCloudflare APIで確かめる。cloud環境 `yuto-matsui-site` では、`api.cloudflare.com` への通信にtokenが自動で付く。

1. `GET /accounts/{id}/pages/projects/yuto-matsui-site`：環境変数の**名前と型**、`CONTACT_MODE`、binding、最新の本番deploymentがmainの先頭であること。
2. `GET /zones/{id}/rulesets/phases/http_request_dynamic_redirect/entrypoint`：転送の規則。
3. `GET /accounts/{id}/email/routing/addresses`：`CONTACT_TO` の受信先が確認済みであること。
4. `POST /accounts/{id}/d1/database/{uuid}/query`：`SELECT` だけで、件数と通知の状態。

accountとzoneは、`GET /accounts` と `GET /zones` で1件ずつ返る。値、受信先、問い合わせの内容は、報告に書かない。

### tokenの権限

| 範囲 | 権限 |
|---|---|
| Account | Account Settings: Read、Cloudflare Pages: Edit、D1: Edit、Account Analytics: Read、Email Routing Addresses: Read、Turnstile: Read |
| Zone | Zone: Read、Analytics: Read、Email Routing Rules: Read、DNS: Read、Zone WAF: Read、Single Redirect: Read |

- PagesとD1には書き込めるが、使い道は読み取りを既定にする。
- zoneの設定（TLS、HSTS）、cacheとURL書き換えの規則は、この権限では読めない。
- tokenはNetwork secretsに置き、対象をこのaccountとzoneに絞る。
- 環境の通信先には、`*.yuto-matsui-site.pages.dev`、`cdn.playwright.dev`、`playwright.download.prss.microsoft.com` を許可する。

## 設定を変える（T3）

オーナーがそのセッションのchatで明示した範囲だけで行う。

- 変更の前に、今の設定と復元手順をPRに書く。
- PagesのprojectをAPIでPATCHするときは、変える項目だけを送る。前後で、ProductionとPreviewの環境変数の名前と型を比べ、差があれば止める。送らなかったsecretが消えると、値は元に戻せない。
- 終わったら、結果を `docs/records/deployments/` に残し、この文書を今の状態に直す。

## 復元

| 状況 | 戻し方 |
|---|---|
| 公開したコードの不具合 | Pagesで直前の正常な本番deploymentへ戻す → 原因をrevertしてPRから公開する |
| Functionの不具合 | 同上。D1とbindingは残してよい |
| 転送の設定ミス | 変更前の条件に戻し、`/`、`/en/`、`/contact/`、COMPASSの旧pathを確かめる |
| ドメインごとCOMPASSへ戻す | [切替記録](../records/deployments/2026-11-15-cutover.md) の復元手順 |

戻したあとは、`/`、`/en/`、`/contact/` の200と、空のJSONに対する `/api/contact` の422を確かめる。

## 残している互換file

`scripts/finalize-delivery.mjs` は、`/founder/`、`/founder-robots.txt`、`/founder-sitemap.xml` に同じ内容を複製する。移行前のURL書き換え規則と、旧配信への復元に備えたもの。それらが不要になったら消せる。
