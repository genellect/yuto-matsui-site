---
name: add-page
description: yuto-matsui.comに新しいページ、記事の一覧、技術ブログなどのrouteを足すときに使う。目的と導線を決め、独立したlayout、metadata、sitemap、検査、転送の除外まで、公開に必要な手順を漏れなく進める。
---

# add-page

手順の正本は `docs/architecture.md` の「ページを足す」。

## 1. 決める

作り始める前に、次を書き出す。決まっていないものは、案を添えてオーナーに聞く。

- 誰が、何を知るためのページか（`docs/product.md` の読者から選ぶ）
- path、言語（JPだけ、ENだけ、両方）、検索に出すか
- どこから入り、読み終えた人をどこへ案内するか
- 1ページだけか、同じ形で増えていくか。増えるなら、内容を画面から分けて置く

## 2. 作る

`docs/architecture.md` の手順を上から進める。見た目は新しいUIなので、`portfolio-design` の「刷新」で作る。

## 3. 公開の準備

- 段階はT2。転送の除外とPages FunctionはT3なので、オーナーの明示した範囲で行う。
- apex直下のpathは、mergeの前に転送の除外を済ませる。順序と復元手順を `docs/systems/delivery.md` で確かめる。
- PRに、path、検索の扱い、転送の状態を書く。
- `docs/architecture.md` のページの表に加える。
