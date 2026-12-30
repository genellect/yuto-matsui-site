# yuto-matsui-site 開発ガイド

[yuto-matsui.com](https://yuto-matsui.com/) を開発し、運用するための入口。rootの [README](../README.md) はGitHubプロフィールの複製で、開発の情報は置いていない。

| 公開しているもの | 内容 |
|---|---|
| ポートフォリオ | JP `/`、EN `/en/` |
| Contact | `/contact/`。問い合わせを保存し、メールで知らせる |
| 計測の管理画面 | `/admin/`。オーナーだけが使う |

## システム構成

```mermaid
flowchart LR
  user([訪問者・オーナー])

  subgraph cf[Cloudflare]
    edge[転送の規則・WAF]
    static[Pages<br>静的なページ]
    contact[Pages Function<br>/api/contact]
    admin[Pages Function<br>/admin/api]
    turnstile[Turnstile]
    d1[(D1<br>問い合わせの履歴)]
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
  edge -. 旧COMPASSのpath .-> compass
  contact -- 1 自動投稿の確認 --> turnstile
  contact -- 2 保存 --> d1
  contact -- 3 通知 --> mail
  mail --> inbox
  admin -- 本人確認 --> login
  admin -- 数字を読む --> ga4
  static -. 閲覧の記録 .-> ga4
```

ページはすべて静的なHTMLで、サーバーで動くのはPages Functionの2本だけ。詳しくは [構成](architecture.md)。

## 使っている技術

| 役割 | 技術 |
|---|---|
| 画面 | Next.js（静的書き出し）、React、TypeScript、CSS Modules、Three.js |
| 配信とサーバー | Cloudflare Pages、Pages Functions、D1、Turnstile、Email Service |
| 計測 | GA4、GA4 Data API |
| テストとCI | Node test runner、Playwright、axe、GitHub Actions |

versionは `package.json` と `.node-version` で固定している。

## はじめる

`.node-version` と同じversionのNodeを用意する。

```sh
git clone https://github.com/genellect/yuto-matsui-site.git
cd yuto-matsui-site
bash scripts/dev-bootstrap.sh
npm run dev
```

環境変数やsecretがなくても、画面の開発とテストはできる。Pages Functionはlocalでは動かないので、処理は `node --test`、通しの動作はPreviewで確かめる。commandの一覧は [開発](development.md) にある。

## 環境

| | local | Preview | 本番 |
|---|---|---|---|
| 作られるとき | 手元で実行 | main以外のbranchへpush | mainへmerge |
| 場所 | `127.0.0.1` | `*.yuto-matsui-site.pages.dev` | `yuto-matsui.com` |
| Contact | 動かない | Preview用のDBに保存。メールは送らない | 本番のDBに保存し、メールを送る |
| 計測 | しない | しない | する |
| 管理画面 | ログインできない | 見本の数字 | 実際の数字 |
| 検索 | — | noindex | ページごとの設定 |

## 開発の流れ

1. mainの最新からbranchを切る。
2. 変更の段階（T0〜T3）を決め、段階に合った確認をする。
3. Draft PRを出し、CIが通ったらReadyにする。
4. オーナーがmergeすると、自動で本番に公開される。
5. 本番の自動確認を見届ける。

mainの取り込み方、緊急の修正、設定やDBの変更は [開発の流れ](workflow.md) にある。

## 文書

| 知りたいこと | 文書 |
|---|---|
| 誰に何を伝えるサイトか | [核と文体](product.md) |
| ページ、directory、CSSの層、ページの足し方 | [構成](architecture.md) |
| branch、mainの取り込み、merge、緊急の修正 | [開発の流れ](workflow.md) |
| command、テスト、CI | [開発](development.md) |
| 見た目の原則、値と部品、レビュー | [原則](design/principles.md)、[尺度と部品](design/system.md)、[レビュー基準](design/review.md) |
| 問い合わせの受付、履歴の見方、不具合の調べ方 | [Contact](systems/contact.md) |
| 記録している数字、管理画面 | [計測](systems/analytics.md) |
| Cloudflare、転送、本番の確認、復元 | [配信](systems/delivery.md) |
| 今の形になった理由 | [決定の記録](decisions/README.md) |
| 過去の作業の証跡 | [records](records/README.md) |

AI agentが守る規則は [AGENTS.md](../AGENTS.md) にある。人が作業するときも同じ規則を使う。

## 困ったとき

| 症状 | 見るところ |
|---|---|
| Nodeのversionが違うと言われる | `.node-version` のversionに切り替える |
| E2Eがbrowserを見つけられない | `npx playwright install --with-deps chromium` |
| `npm run verify` がページの食い違いで落ちる | `src/pages.ts` と対象ページのmetadata。[ページを足す](architecture.md#ページを足す) |
| PRがmainより遅れていてmergeできない | [mainを取り込む](workflow.md#mainを取り込む) |
| 新しいページがCOMPASSへ転送される | [COMPASSへの転送](systems/delivery.md#compassへの転送) |
| 画像を替えたのに古いまま | [画像と動画](architecture.md#画像と動画) |
| 問い合わせが届かない | [不具合を調べる](systems/contact.md#不具合を調べる) |
| 本番が壊れた | [緊急の修正](workflow.md#緊急の修正) |

## 権利

All rights reserved。[LICENSE](../LICENSE)、[利用許可](legal/permissions.md)、[第三者の素材](../THIRD_PARTY_NOTICES.md)。
