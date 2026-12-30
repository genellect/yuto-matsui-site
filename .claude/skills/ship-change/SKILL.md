---
name: ship-change
description: yuto-matsui-siteで変更を始めてからPRを出すまでの手順。コード・文書・設定を変更する依頼、commit・push・PR作成、CIやPreviewの確認、mergeの準備をするときに最初に使う。変更レベル（T0〜T3）を判定し、それに見合う確認だけを行って小さいPRを速く出す。
---

# ship-change

変更レベルとGitの規則は `AGENTS.md`、mainの取り込みや依存するPRの手順は `docs/CONTRIBUTING.md`、コマンドは `docs/development.md` が定義元。

## 1. 始める

1. `git status` で未コミットの作業を確かめ、残す。
2. mainの最新から短命ブランチを切る。環境がブランチ名を指定していれば、それに従う。
3. 触るファイルから変更レベルを決める。
   - T2なら `portfolio-design`、新しいページなら `add-page` も使う。
   - T3で、オーナーの明示した範囲にないものは、止めて確認する。
4. `AGENTS.md` の「参照するドキュメント」から、該当するものだけを読む。

## 2. 確認する

変更レベルごとに必要な確認を行う。加えて：

- Contact：`node --test tests/contact-function.test.ts`
- 計測、管理画面：`node --test tests/admin-metrics.test.ts tests/admin-function.test.ts`
- 見た目を変えないつもりで `src/shared/` や `src/inherited/` に触れた：`npm run compare`

失敗したら原因を直す。

挙動や設定を変えたら、対応する文書を今の状態に直す。残す価値のある判断は `docs/decisions/` に1行加える。

## 3. PRを出す

1. mainが進んでいれば `docs/CONTRIBUTING.md` の手順で取り込み、コミットしてプッシュし、テンプレートに沿ってドラフトPRを作る。
2. 確認したことと、確認していないことを分けて書く。
3. CI `verify` が通ったらReadyにする。T2はデザインレビューの結果も条件にし、プレビューのURLと画面を添えてオーナーの承認を待つ。

マージは、オーナーがchatで明示したときだけ行う。

## 4. マージ後

`Production verification` の成功と、変えた画面を本番で確かめる。local・CI・プレビュー・本番のどこで何を確かめたかを分けて報告する。
