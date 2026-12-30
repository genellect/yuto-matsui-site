---
name: portfolio-design
description: yuto-matsui.comの見た目に触る作業の入口。JP/ENページやContactのlayout、CSS、色、書体、余白、画像、写真、動き、3D、レスポンシブ、新しいセクションやカードを作る・直す・見直すときは、コードを書く前に必ず使う。狙いを決め、「改善」か「再設計」かを選び、制作、検査、独立したレビューまで進める。
---

# portfolio-design

基準の定義元は `docs/design/`。ここには進め方だけを書く。

## 1. 読む

`docs/product.md`、`docs/design/principles.md`、`docs/design/system.md`。続けて、対象のcomponent、CSS、関係するE2E。

## 2. 決める

次の3つを書き出してから始める。

- **狙い**：誰の、どの印象や行動を変えるか
- **進め方**：改善、または再設計
- **変えない範囲**：言語、ビューポート、隣のセクション

依頼が「もっと良く」のように広いときは、今の画面を `docs/design/review.md` の観点で見て、最も効く1〜3点に絞る。

## 3. 撮る

`npm run build && npm run serve` で配信し、`npm run design:capture -- http://127.0.0.1:8798 design-review/before` で変更前を撮る。390×844と1280×720は必ず、ほかは変更が効く幅だけを `--sizes` で足す。変更後は同じ条件で `design-review/after` に撮る。

## 4. 作る

- **改善**：既存の値と部品で直す。
- **再設計**：方向の違う2〜3案を実際の文言と写真で作り、画面を並べてオーナーに選んでもらう。選ばれるまで、仕上げに進まない。`frontend-design` があれば案出しに使う。
- 焦点の表示、タッチ、動きを減らした状態は、最初から作る。
- 文言が必要なら案を出し、確定はオーナーに任せる。

## 5. 確かめる

1. 自分で画面を見て、明らかな粗を直す。
2. `npx playwright test tests/e2e/accessibility.spec.ts` と、関係するE2Eを通す。`report.json` で、対比、はみ出し、文字サイズの種類が変更前より悪くなっていないことを確かめる。
3. `design-reviewer` エージェントに、狙い、変えない範囲、変更前後の画面と `report.json` のパスだけを渡す。実装の説明は渡さない。
4. 「必須」を直して再確認する。2周で残るなら、オーナーに相談する。

エージェントを使えない環境では、`docs/design/review.md` で自分で判定し、PRに「自己判定」と書く。

## 6. 渡す

PRに、狙い、レビューの判定と対応、プレビューのURLを書く。変更前後の画面は、2倍の解像度でオーナーに見せる。新しい値や部品は、同じPRで `docs/design/system.md` に加える。
