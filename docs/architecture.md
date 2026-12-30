# 構成

Next.jsのApp Routerを静的に書き出し（`output: "export"`）、Cloudflare Pagesが `out/` を配信する。サーバーで動くのは、Pages Function 2本だけ。全体の図は [開発ガイド](README.md#システム構成) にある。

## 外部とのつながり

| 相手 | 使い道 | 止まったとき | 詳細 |
|---|---|---|---|
| Cloudflare Pages | 配信とFunction | サイト全体が見られない | [配信](systems/delivery.md) |
| D1 | 問い合わせの保存 | 受付が失敗する。入力は画面に残り、続けて失敗するとメールの連絡先を案内する | [Contact](systems/contact.md) |
| Turnstile | 自動投稿の防止 | フォームから送れない。入力は画面に残り、メールの連絡先を案内する | 同上 |
| Email Service | 問い合わせの通知 | 受付は続く。通知の失敗が履歴に残る | 同上 |
| GA4 | 閲覧の記録と、管理画面の数字 | 記録と管理画面だけが止まる | [計測](systems/analytics.md) |
| Googleログイン | 管理画面の本人確認 | 新しくログインできない | 同上 |
| COMPASS | 旧pathの転送先と、作品のリンク先 | このサイトの表示には影響しない | [配信](systems/delivery.md#compassへの転送) |

個人データを持つのは、D1と通知メールだけ。ブラウザーから直接DBやGA4のデータを読む経路はない。

## ページ

| path | source | 検索 | 計測 | CSS |
|---|---|---|---|---|
| `/` | `src/app/(ja)/` | 対象 | あり | 継承CSS 9本と `src/ja/` |
| `/en/` | `src/app/(en)/en/` | 対象 | あり | 継承CSS 1本と `src/en/` |
| `/contact/` | `src/app/(contact)/contact/` | noindex | あり | `src/contact/`（ヘッダーとフッターはJPのmodule CSSを使う） |
| `/admin/` | `src/app/(admin)/admin/` | noindex | なし | `src/admin/` |
| `POST /api/contact` | `functions/api/contact.ts` | — | — | — |
| `/admin/api` | `functions/admin/api.ts` | — | — | — |

ページの一覧は `src/pages.ts` が正本。sitemap、build後の検査、本番の確認、アクセシビリティのテスト、デザインの撮影は、この一覧から対象を決める。

route groupごとに独立したroot layoutを持つ。ページの間で、CSSもmetadataも共有しない。

## directoryの役割

| directory | 置くもの |
|---|---|
| `src/app/` | routeとlayout。組み立てだけを行う |
| `src/content/` | 表示する文言、作品、経歴、写真のpath |
| `src/ja/`、`src/en/` | 片方の言語だけで使う部品とCSS |
| `src/shared/` | 両方の言語で使う部品（作品カード、写真フィルム、計測） |
| `src/contact/`、`src/admin/` | そのページだけの画面とロジック |
| `src/inherited/` | COMPASSから移したCSSと初期化script。内容と順序を保つ |
| `src/pages.ts` | 公開するページの一覧（言語、検索、計測、対になる言語） |
| `src/site.ts` | 公開してよい設定（origin、GA4のID、OAuthのclient ID） |
| `functions/` | Pages Function。`src/contact/schema.ts` と `src/admin/` の一部を画面と共有する |
| `scripts/` | build後の処理、検査、比較、素材の生成 |
| `public/images/` | 公開中のURLを保つ画像と動画 |

`README.md` と `assets/` は、GitHubプロフィール（`genellect/genellect`）の複製で、サイトには含まれない。更新するときは、同じ取得元からそのまま取り直す。

## CSSの層

1. `src/inherited/`：移植元のCSS。新しいページでは読み込まない。
2. 言語ごとのglobal CSS：`src/en/english-founder-global.css`。
3. module CSS：ページと部品の見た目。新しい指定はここに書く。

色や余白の値は、各moduleの先頭にあるCSS変数で定義する。使い方は [尺度と部品](design/system.md) にある。

## 画像と動画

- 中身を差し替えるときは、file名も変える（例：`name-20261118.png`）。画像はブラウザーに最大4時間残るため、同じ名前では古い画像が出続ける。
- 最初の画面の画像は、`public/_headers` の `Link` でも先に読み込んでいる。画像を替えるときは、両方を直す。
- 3Dと動画には、読み込み前と失敗時に出す静止画を必ず用意する。
- 第三者の素材は、[画像の出典](legal/image-credits.md) と [THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md) に加える。
- `npm run verify` が、文言fileから組み立てたpathを含めて、画像の存在を確かめる。

## ページを足す

新しいページは、専用のroute groupとroot layoutで作る。`(ja)` の下には置かない。そのlayoutは継承CSSを全部読み込み、既定のmetadataがCOMPASSのものになっている。

1. **route**：`src/app/(<name>)/<path>/` にlayoutとpageを作る。`<html lang>`、title、description、canonical、OG、robotsを明示する。
2. **言語**：JPとENの両方に置くときは、`alternates.languages` で互いに結ぶ。
3. **計測**：headに `LinkerUrlCleanup`、bodyの最後に `PortfolioAnalytics` を置く。
4. **一覧**：`src/pages.ts` に加え、`npm run sitemap` で `public/sitemap.xml` を作り直す。ここまでの内容と食い違うと、`npm run verify` が失敗する。
5. **テスト**：アクセシビリティは一覧から自動で対象になる。操作があれば専用のE2Eを書く。
6. **導線**：ヘッダー、mobileのメニュー、フッターのどこから入れるかを決める。
7. **転送（T3）**：apex直下の新しいpathは、Cloudflareの規則でCOMPASSへ転送される。公開前に除外が要る（[配信](systems/delivery.md#compassへの転送)）。`/en` で始まるpathは、すでに除外されている。

Pages Functionを増やすときは、`public/_routes.json` と `scripts/verify-build.mjs` の境界も変える（T3）。
