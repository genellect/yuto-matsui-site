# 開発の流れ

branchを切ってから本番で確かめるまでの手順。守る規則（段階、branch名、commit、mergeの権限）は [AGENTS.md](../AGENTS.md) が正本で、ここには進め方を書く。

## 前提

- **mainは、いつでも公開できる状態に保つ。** mergeは、そのまま本番への公開になる。
- mainは保護されている。変更はPRで行い、CI `verify` の成功、mainの最新を含むこと、レビューの会話の解決が、mergeの条件になる。
- release branchやdevelop branchは作らない。まとめて出すより、小さく出して早く確かめる。

## 始める

```sh
git fetch origin main
git switch -c <type>/<topic> origin/main
```

- 1つのbranchは1つの目的に絞る。途中で別の問題を見つけたら、別のbranchにする。
- 1つのbranchで作業するのは、1人か1つのagentだけにする。ほかの人のbranchには、頼まれずにpushしない。

## mainを取り込む

### いつ

- mainが進んでいて、mergeする前。
- mainとconflictしたとき。
- 自分が触っている部分が、mainで変わったと分かったとき。

それ以外では、こまめに取り込まなくてよい。取り込むたびにCIが走り直す。

### どうやって

push済みのbranchにはmergeで取り込む。squash mergeするので、取り込みのcommitはmainの履歴に残らない。

```sh
git fetch origin main
git merge origin/main
```

まだpushしていないcommitだけなら、`git rebase origin/main` でもよい。push済みのbranchをrebaseして強制pushするのは、mergeされたPRの続きを作り直すときだけにする。

### conflictしたとき

両方の変更の目的を読んでから直す。片方を機械的に選ばない。次のfileは手で混ぜず、作り直す。

| file | 直し方 |
|---|---|
| `package-lock.json` | mainの版を採り、`package.json` を直してから `npm install` |
| `public/sitemap.xml` | `src/pages.ts` を直してから `npm run sitemap` |
| `src/inherited/` | mainの版を採る |
| `tests/compare/baseline/` | mainの版を採る。必要なら、比較を使う前に撮り直す |

### 取り込んだあと

段階に合った確認をやり直す。見た目を変えるPRで、mainの変更が同じ画面に及ぶときは、Previewをもう一度見る。

## 前のPRに依存するとき

できるだけ、前のPRがmergeされてから始める。待てないときは、前のbranchから切り、PRの本文に依存先を書く。

前のPRがsquash mergeされたら、自分のcommitだけをmainへ載せ替える。そのままにすると、前のPRの変更がもう一度差分に出る。

```sh
git fetch origin main
git rebase --onto origin/main <前のbranchの最後のcommit>
git push --force-with-lease
```

## PRからmergeまで

1. Draft PRを出す。CIとPreviewが始まる。
2. 段階に合った確認を終え、結果と、確認していないことをPRに書く。
3. CIが通ったらReadyにする。Codexの自動レビューが始まる。
4. 指摘は、事実かどうかをコードで確かめてから直す。直さないものには理由を返す。どちらも会話を解決済みにする。
5. オーナーが、squash mergeする。

CIが落ちたら、先に原因を調べる。変更と関係のない一時的な失敗だと確かめられたときだけ、落ちたjobを1回再実行する。

## mergeしたあと

1. `Production verification` の成功を確かめる。変えた画面は、本番でも見る。
2. branchを消す。**merge済みのbranchは使い続けない。** squash mergeのあとも古いcommitが残り、次のPRに混ざる。同じ名前を使うときは、mainから切り直す。

```sh
git fetch origin main
git switch -C <branch> origin/main
```

## 緊急の修正

本番が壊れたら、原因を直すより先に元へ戻す。

1. Cloudflare Pagesで、直前の正常な本番deploymentへ戻す。
2. `/`、`/en/`、`/contact/` と、問い合わせの受付を確かめる。
3. 原因のPRをrevertするPRを出してmergeし、mainを本番と一致させる。戻しただけでは、次のmergeで不具合がまた公開される。
4. 原因を直したPRを、普段の流れで出す。

急いでいても、mainへの直接pushや、CIの省略はしない。状況ごとの戻し方は [配信](systems/delivery.md#復元) にある。

## 設定やDBを変えるとき

Cloudflare、secret、`functions/`、`migrations/`、転送の変更はT3。コードと設定は別々に反映されるので、途中のどの時点でも本番が動く順序にする。

1. **先に、増やす。** 新しい設定、binding、表や列を用意する。今のコードは、それを使わずに動く。
2. **次に、コードをmergeする。**
3. **最後に、減らす。** 使われなくなった設定や列は、本番で問題がないことを確かめてから、別のPRで消す。

- DBの変更は、`migrations/` に番号順の新しいfileで加える。適用したfileは書き換えない。Preview用のDBで確かめてから、本番に適用する。
- 終わったら、結果を `docs/records/deployments/` に残し、`docs/systems/` を今の状態に直す。

## 依存を更新するとき

- 脆弱性の修正はすぐに、それ以外は必要なときに、ほかの変更と分けて行う。
- versionは範囲ではなく固定値で書く。
- Next.js、React、Three.jsの更新では `npm run compare` を使い、見た目が変わらないことを確かめる。
- Playwrightを更新すると、必要なbrowserも変わる。`scripts/dev-bootstrap.sh` をもう一度実行する。
