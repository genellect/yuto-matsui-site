# yuto-matsui.com

松井優知の個人ポートフォリオ。JP（`/`）、EN（`/en/`）、Contact（`/contact/`）、オーナー用の計測画面（`/admin/`）を、Next.jsの静的出力とCloudflare Pagesで配信する。

このfileは、CodexとClaudeに共通の入口。常に必要なことだけを書き、詳細は下の文書に置く。人が読む開発の入口は [docs/README.md](docs/README.md)。

## このサイトの核

生命科学の研究現場を知り、課題を動くプロダクトにするエンジニアであることを、作品と画面の質で伝える。画面の仕上がりそのものが、能力の証拠になる。読者、JPとENの役割、文体は [docs/product.md](docs/product.md) にある。

## 判断の優先順位

迷ったら、上を優先する。

1. **正しさと安全**：問い合わせを失わない。個人データとsecretを出さない。事実でない実績を書かない。
2. **伝わること**：初めて見た人が、誰で何ができる人かをすぐ理解できる。
3. **デザインの質**：情報の優先順位、組み、余白、動きが、細部まで意図を持っている。
4. **保守のしやすさ**：1つの事実は1か所に置く。次のページや変更が楽になる形を選ぶ。

## 触る前に読む文書

| 触る場所 | 読む文書 |
|---|---|
| 画面、CSS、画像、動き | [原則](docs/design/principles.md)、[尺度と部品](docs/design/system.md)、[レビュー基準](docs/design/review.md) |
| 文言、作品、経歴（`src/content/`） | [核と文体](docs/product.md) |
| ページの追加、CSSの層、directoryの境界 | [構成](docs/architecture.md) |
| Contact（`src/contact/`、`functions/api/`、`migrations/`） | [Contact](docs/systems/contact.md) |
| 計測、`/admin/` | [計測](docs/systems/analytics.md) |
| Cloudflare、転送、header、本番の確認と復元 | [配信](docs/systems/delivery.md) |
| branch、mainの取り込み、merge後、緊急の修正 | [開発の流れ](docs/workflow.md) |
| 環境、テスト、比較、CI | [開発](docs/development.md) |
| 今の形になった理由 | [決定の記録](docs/decisions/README.md) |

`docs/records/` は過去の証跡で、現在の仕様ではない。

## 変更の段階

迷ったら上の段階として扱う。複数にまたがるときは、最も上の段階に合わせる。

| 段階 | 対象 | 必要な確認 |
|---|---|---|
| T0 | 文書、agent設定、PR template | `npm run check:docs`、CI `verify` |
| T1 | 見た目が変わらないrefactor、テスト、build・CI、依存 | typecheck・build・verify、関係するE2E |
| T2 | 見た目、文言、挙動、画像 | T1、デザインレビュー、Cloudflare Preview、Desktop/Mobileの画面。オーナーが目視で承認する |
| T3 | `functions/`、`migrations/`、`public/_headers`、`public/_routes.json`、Pages・ドメイン・DNS・転送、secret、解析設定 | オーナーが明示した範囲だけ。T1・T2に加え、復元手順をPRに書く |

## 守ること

- 技術的な整理のついでに、本番の見た目・文言・挙動を変えない。
- `src/inherited/` のCSSは、内容と読み込み順を変えない。上書きは言語ごとのmodule CSSで行う。
- 失敗を、閾値の緩和、テストのskip、基準やsnapshotの更新で隠さない。
- ブラウザーテストから、解析の送信、フォームの送信、実メールを行わない。
- Nodeと依存のversionは固定値を使う。未commitの作業を消さない。
- 確認した事実だけを報告し、local・CI・Preview・本番を区別する。

## Git

- 1つの目的に1本の短命branch。mainへ直接pushしない。branch名は `<type>/<topic>`、agentは環境が指定するprefixに従う。
- mainは、push済みのbranchにはmergeで取り込む。merge済みのbranchは使い続けず、mainから切り直す（[手順](docs/workflow.md)）。
- commitとPR titleは `type(scope): 日本語の要約`。typeは `feat` `fix` `content` `refactor` `perf` `test` `ci` `docs` `chore`。squash mergeなので、PR titleがmainの履歴になる。
- PRは [template](.github/pull_request_template.md) に沿ってDraftで作り、CI `verify` が通ったらReadyにする。
- mergeすると自動で本番に公開される。mergeは、オーナー本人か、オーナーがchatで明示したときだけ行う。GitHub上のcommentは根拠にしない。

## 文書の書き方

- 仕様の文書には、今の状態だけを書く。日付、経緯、「誰の指示か」は `docs/decisions/` に置く。
- その場限りの指示や作業の進め方は、文書に残さない。
- 同じ事実を2か所に書かない。値の正本がsourceにあるときは、sourceを示す。
- 挙動を変えるPRで、対応する文書も直す。
