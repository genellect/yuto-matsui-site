# 開発

## 環境

Nodeは `.node-version`、依存は `package-lock.json` に固定する。

```sh
bash scripts/dev-bootstrap.sh   # 依存とE2E用のbrowser
npm run dev                     # 開発server
npm run typecheck
npm run build                   # out/ に書き出す
npm run verify                  # out/ の検査
npm run serve                   # out/ を127.0.0.1:8798で配信
npm run test:e2e
npm run check:docs              # 文書のリンク
npm run sitemap                 # src/pages.ts からsitemapを作り直す
npm run design:capture          # デザインレビュー用の画面と実測
node --test tests/*.test.ts tests/*.test.mjs
```

変更の段階と必要な確認は [AGENTS.md](../AGENTS.md)、branchからmergeまでの手順は [開発の流れ](workflow.md) にある。

## テストの分担

自動テストは、画面を見ても気づけない失敗を見つける。構図、印象、並びは、[デザインレビュー](design/review.md) とオーナーの目視で判断する。

| 種類 | 見つけるもの |
|---|---|
| `tests/*.test.ts`（Node） | Contactと管理画面のFunction、集計 |
| `npm run verify` | 画像の欠け、`src/pages.ts` とページの食い違い（言語、h1、metadata、計測、sitemap）、Functionの境界、header |
| `tests/e2e/`（Playwright） | 操作、送信の経路、WebGLやJavaScriptの失敗時の代替、計測、linker |
| `tests/e2e/accessibility.spec.ts` | axeのWCAG 2.1 A/AA。`known` は既知の違反で、増えても、直したまま残しても失敗する |
| `npm run compare` | 意図しない見た目の差 |

E2Eは `tests/support/responsive-fixture.ts` を使う。解析、外部フォーム、`/api/contact` への送信を止めている。

対象を絞って実行できる。Previewに対しても使える。

```sh
npx playwright test tests/e2e/contact.spec.ts
RESPONSIVE_BASE_URL=<Preview URL> npx playwright test tests/e2e/contact.spec.ts
```

固定したversionのbrowserを取得できない環境では、`design:capture` に限り、`CHROMIUM_PATH` で手元のheadless shellを指定できる。

失敗したら `test-results/` の画面とtraceを見る。CIでは `browser-evidence-<shard>` に14日残る。

## 比較（`npm run compare`）

本番から撮った基準と、DOM、計算済みstyle、画面、通信を比べる。必須ではない。

- **使う**：見た目を変えないつもりのrefactor、依存の更新、`src/inherited/` や `src/shared/` の変更。
- **使わない**：見た目を意図して変える変更、文書、テストだけの変更。

```sh
npm run compare -- check http://127.0.0.1:8798
```

- 基準（`tests/compare/baseline/`）は、使う前に本番から撮り直す。撮り直しだけのPRは作らない。差の原因を調べる前に更新しない。
- 5つの幅、DPR 1、日本語、動きを減らした状態で撮る。3Dのcanvasは対象外なので、操作テストと目視で確かめる。
- 許している差は、ENの390×844にある1画素の揺れと、言語切替とContactのリンク先だけ。条件はscriptにある。

## CI

`build`（browserのいらない検査）と `e2e` が並んで走り、両方が通ると `verify` が成功する。

| PRの変更 | E2E |
|---|---|
| Markdown、`.claude/`、PR templateだけ | 省く |
| Contactの範囲だけ | Contactと管理画面 |
| それ以外、mainへのpush | 全件を3分割 |

## 実機で見るもの

- 写真や本文の描画、transformを変えたときは、触る前の画面を撮る。画像の読み込み完了だけでは、3Dの合成で隠れた内容に気づけない。
- Safariに影響する変更は、WebKitかiPhoneでも見る。
- 画面の報告には、URL、CSSの幅と高さ、DPR、commitを書く。
