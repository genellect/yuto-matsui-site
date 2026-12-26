# アクセス計測と管理画面 詳細設計

2026-12-26作成。要件は、オーナーの「アクセス計測と管理画面の要件定義書」（2026-12-26）と、同日のchatでの決定による。この文書は実装前の設計で、サイト・Cloudflare・GA4の設定はまだ変更していない。

このrepositoryは公開なので、実際のアクセス数、問い合わせの内容、受信先、制限の閾値はここに書かない。

## 1. 決まっていること

| # | 決定 | 出典 |
|---|---|---|
| D1 | 自前の記録と、GA4のBigQueryへの書き出しを、両方入れる | オーナー |
| D2 | COMPASSの問い合わせは、管理画面で本文を扱わない。保存処理も足さない | オーナー |
| D3 | Microsoft Storeの数字は保留。この設計には表も画面も作らない | オーナー |
| D4 | 無料枠だけで動かす。Workers Paidも、Google Cloudの課金アカウントも使わない | オーナー |
| D5 | 問い合わせ（Contact）は管理画面に表示しない。要件の「届いた問い合わせ」は取り下げ。確認は、これまでどおり通知メールとD1のconsoleで行う | オーナー |
| D6 | **既存の仕組み、特にContactの受付に影響を与えない。** 計測に何が起きても、Contactが止まる・遅くなる・枠を失うことがない | オーナー |
| D7 | GA4のタグ（`G-EHKJ8B8N0Y`）は3サイトで動かし続ける | 要件 |

まだ決まっていない点は、推奨案で書いたうえで[§15](#15-オーナーに決めていただくこと)に集めた。

### 1.1 要件を満たすか

| 要件 | 判定 | 説明 |
|---|---|---|
| 3段階の評価、3サイトの一覧、リンクの順位 | 満たす | |
| 実際の人数 | おおむね満たす | 自動アクセスと自分の端末を既定で除く。新しい種類の自動アクセスなど、見分けられないものは残りうる |
| いま見ている人 | 満たす | 2分以内に動きのあった人を出す |
| 訪問ごとの記録、サイト間の流れ、読まれた場所 | 満たす | 導入後の訪問だけ。計測を拒む設定の人と、広告ブロッカーが止めた人は入らない |
| 検索された言葉 | 一部 | 検索した人が少ない言葉は、Googleが公開しない |
| 成果につながった経路 | 満たす | SNSのアプリは来た元を渡さないことがあり、「直接」に入る。専用リンクなら分かる |
| 専用リンクとQRコード | 満たす | 印刷したあとで行き先は変えられない |
| 推移グラフ、期間の比較、急増の知らせ、週のまとめ、計測の停止 | 満たす | |
| GitHubの反応 | 満たす | 過去は14日前まで |
| yuto-matsui.comの管理画面で見る | **変更** | 見る場所は別のURL（`workers.dev`）になる。Contactと無料枠を分けるため。GA4を開かずに見られる点は変わらない |
| 届いた問い合わせ | 取り下げ | D5 |
| Cytellectのインストール数 | 保留 | D3 |

## 2. 2つの記録の役割

同じ数字を2か所で作ると、どちらが正しいか分からなくなる。役割を次のように分ける。

| | 自前の記録（D1） | GA4 → BigQuery |
|---|---|---|
| 役割 | **管理画面の正式な数字** | 照合、GA4だけが持つ情報、直近60日の自由な分析 |
| 得意なこと | 訪問の順路、サイト間の流れ、いまの訪問、自分の除外 | Googleの流入元の判定、広告やSNSの分類、SQLでの深掘り |
| 反映 | 数秒 | 翌日。日次の書き出しは午後が多く、遅れると翌日になる |
| 残る期間 | 14か月 | 生データは60日で自動的に消える（無料のため）。集計はD1に残す |
| 過去 | 導入後だけ | 連携後だけ。[過去分は書き出されない](https://support.google.com/analytics/answer/9358801) |
| 画面での位置 | 全画面 | 「照合」画面と、推移グラフの導入前の参考線 |

2つをつなぐ鍵として、自前の訪問ID（`sid`）をGA4にも `ym_sid` という名前で送る。乱数なので個人は特定できない。これで次の2つができる。

- 「自前にはあるがGA4にない訪問」を1件ずつ突き合わせる。
- GA4のデータでも、3サイトを同じ訪問としてつなぐ。Cytellectは、GA4標準のサイト間の引き継ぎ（`_gl`）を受け取らない作りのため、これが代わりになる。

2つの数字は一致しない。広告ブロッカーはGA4を止めることが多く、人数の数え方も違う。照合では一致ではなく、**比率が急に変わらないこと**を見る。

## 3. 現状と、設計に効く制約

| 確認したこと | 影響 | 出典 |
|---|---|---|
| Cytellectは、URLのqueryを捨てた固定のURLをGA4に送る | `utm_` 付きのリンクの効果が残らない | cytellect `apps/web/public/lp-metrics.js` |
| Cytellectは全ページで `Referrer-Policy: no-referrer` | 問い合わせ側では、Cytellectから来たと分からない。リンクに印が要る | cytellect `apps/web/next.config.ts` |
| Cytellectの計測は、GoogleのタグをiframeのCSPに閉じ込めている | 自前の記録も同じiframeに置けば、本体のCSPを変えずに済む | 同上 |
| CytellectのLPの3つのデモボタンが、デモ内の操作と同じ名前を使う | 名前を分ける。過去分はページ（`/` と `/demo`）で分けられる | cytellect `LandingExperience.tsx` |
| JP・ENからCytellectへのリンクが旧URL（`cytellect.vercel.app`）を指す | 308転送で届くが、直接 `cytellect.app` を指すように直す | `src/content/ja.ts`、`src/content/en.ts` |
| 未来戦略ライブラリの登録ボタンは `dataLayer.push({event})` で送る | GTM用の書き方。サイトにGTMはなく、GA4に届かない原因とみられる | compass `RegistrationCTA.client.tsx`、`SiteHeader.tsx` |
| COMPASSの登録ページ（`/library-registration/`）は計測なし、CSPも厳格 | 個人情報を扱うので、計測しない方針を保つ。成果は「登録ボタンを押した」まで | compass `_headers` |
| `yuto-matsui.com` の未知のpathは、COMPASSへ301で転送される | 転送規則は変えない。記録の入口は `yuto-matsui.com` の外に、プライバシーのページは除外済みの `/en` の下に置く | [切替後の設定](../deployments/2026-11-15-after.json) `returnRule` |
| GA4は、クロスドメイン設定に入れたサイトへのクリックを外部クリックとして[記録しない](https://support.google.com/analytics/answer/10071811?hl=en) | 製品リンクのクリックは、専用のイベントで送る | Google公式 |
| 無料プランの1日の枠（リクエスト10万件、D1の読み書き）は[アカウント単位](https://developers.cloudflare.com/workers/platform/limits)で、Pages Functionsも[同じ枠を使う](https://developers.cloudflare.com/pages/functions/pricing/) | Contactと同じアカウントに記録の入口を置くと、大量のアクセスでContactまで止まる。**アカウントを分ける** | Cloudflare公式 |
| 無料プランのD1は、[1回の実行で50問い合わせ、1つのDBで500MBまで](https://developers.cloudflare.com/d1/platform/limits)。定期実行は[アカウントで5つまで](https://developers.cloudflare.com/workers/platform/limits)とみられる | まとめて1文で書き込む。定期実行は1つだけ使い、時刻で仕事を分ける | Cloudflare公式 |

## 4. 全体構成

```text
[3サイトのブラウザー]
  ├─ GA4タグ ────────────▶ GA4 ──日次──▶ BigQuery（sandbox）
  │    （ym_sid を付ける）                    │ 1日1回、集計だけを取り込む
  └─ 自前の記録                               │
       │                                      │
┌──────┼───── 計測専用のCloudflareアカウント（新設・無料） ─────┐
│      ▼                                      ▼                 │
│  Worker「ym-edge」                  Worker「ym-admin」          │
│    記録の受付（公開）                 管理画面とAPI（Access）   │
│      │                                定期実行（取り込み・知らせ）│
│      └────▶ D1「ym-analytics」◀────────┘                       │
└────────────────────────────────────────────────────────────────┘
         外部：GitHub API、Search Console API、BigQuery API、メール送信（Apps Script）

┌───── 既存のCloudflareアカウント（変更しない） ─────────────────┐
│  Pages「yuto-matsui-site」、/api/contact、                     │
│  D1「yuto-matsui-contact」、WAF、メール                        │
└────────────────────────────────────────────────────────────────┘
```

**アカウントを分ける理由**：1日の無料枠はアカウントごとに別々に数えられる。分けておけば、記録の入口にどれだけアクセスが来ても、Contactの枠は1件も減らない。止まるのは計測だけになる。2つのアカウントの間には、通信も、共有する鍵やDBもない。

**Workerを2つに分ける理由**：公開の入口（edge）に、GoogleやGitHubの鍵を持たせないため。

| | `ym-edge` | `ym-admin` |
|---|---|---|
| URL | `https://ym-edge.<名前>.workers.dev` | `https://ym-admin.<名前>.workers.dev` |
| 公開範囲 | 誰でも | オーナーだけ |
| binding | `ANALYTICS_DB` | `ANALYTICS_DB` |
| secret | なし | `GOOGLE_SA_KEY`、`GITHUB_TOKEN`、`MAIL_HOOK_URL`、`MAIL_HOOK_SECRET` |
| 定期実行 | なし | あり（§10） |

- 計測専用のアカウントには、ドメインも支払い方法も登録しない。URLは無料で付く `workers.dev` を使う。`yuto-matsui.com` のDNSには何も足さない。
- どちらのWorkerも `preview_urls = false` にする。
- ソースはこのrepositoryの `workers/edge/` と `workers/admin/`、migrationは `workers/migrations/` に置く。Pagesのbuild（`functions/` は1本だけ、という検査を含む）には影響させない。
- 配信はGitHub Actionsから行う。`workers/**` が変わったmainのpushだけで動かし、計測専用アカウントのtokenだけを持たせる。
- 既存のPages、`functions/api/contact.ts`、`public/_routes.json`、Contactの表、WAF、メールの設定は変えない。

## 5. 言葉の定義

| 言葉 | 定義 |
|---|---|
| 人（閲覧者） | ブラウザーごとの乱数ID（`vid`）の数。同じ人がPCとスマートフォンで見れば2人になる |
| 訪問 | `sid` の数。30分操作がなければ、次は新しい訪問。3サイトを移っても、サイト間リンクで進めば1つの訪問 |
| 国内 | Cloudflareが判定した国が日本。画面の初期値は国内、切り替えで全世界 |
| 実際の人数 | `class = 'human'` だけの数。自分・自動アクセス・疑わしいアクセス・テストを除く |
| 終わり近くまで読んだ | 最後のセクションを1秒以上表示し、**かつ**全セクションの半分以上を1秒以上表示した。目次リンクで末尾へ飛んだだけの人は数えない |
| 成果の経路 | その訪問の入口。別の日に戻ってきた人の成果は、戻ってきた日の入口に付く |

Safariは、7日間使わないサイトのブラウザー内の保存を[消す](https://webkit.org/?p=10218)。久しぶりに来たSafariの人は、新しい人として数えられる。

### 5.1 3段階と行動の対応

| サイト | 段階 | 行動（イベント名） |
|---|---|---|
| yuto-matsui.com | 閲覧 | `read_end`（`/`、`/en/`） |
| | 興味 | `product_open` のうち `cytellect`、`topos` |
| | 成果 | `contact_submit` |
| | 補助 | `link_click`（`github`、`instagram`、`press_*`）、`product_open` の `interactive`、`compass` |
| Cytellect | 閲覧 | `read_end`（`/`） |
| | 興味 | `demo_open`、`demo_step`、`consult_click` |
| | 成果 | `store_click`、`download_click`、Cytellect経由の `contact_submit` |
| COMPASS | 閲覧 | `page_view` |
| | 興味 | `interactive_demo_open` |
| | 成果 | `library_register_click`、`join_submit`、`contact_submit` |

- 要件からの変更が1つある。Cytellectの「導入相談を押した」を成果から**興味**へ移し、実際に送信されたときを成果にする。押しただけの人と送信した人を、二重に成果と数えないため（§15の1）。
- `demo_open` は、押したボタンではなく `/demo` が開いたときに記録する。検索などから直接デモに来た人も含めるため。
- Cytellect経由の問い合わせは、yuto-matsui.comとCytellectの両方の行に出る（`visit_stages` に両サイトの行を足す）。3サイトの合計では1人と数える。Cytellectから来たことは、リンクに付ける印 `https://yuto-matsui.com/contact/?from=cytellect` で見分ける。
- Contactについて管理画面に出るのは、成果としての**送信の人数だけ**。どの問い合わせがどこから来たかは分からない。
- 段階は順番を強制しない。読まずにStoreへ進んだ人も成果に入る。割合の分母は、そのサイトに来た人数。
- 画面では**人数を主**にする。分母が20人未満のときは割合を出さず、「参考」と表示する。

## 6. ブラウザー側の記録

### 6.1 置き方

約100行の小さい部品を、3つのrepositoryにそれぞれ置く。共通のscriptを外から読み込む形は、COMPASSとCytellectのCSPを広げるうえ、1か所の不具合が3サイトに及ぶので採らない。送る形式（§6.3）を契約とし、各repositoryのテストで守る。

| サイト | 置き場所 | CSPの変更 |
|---|---|---|
| yuto-matsui.com | `src/shared/analytics/` に追加し、3つのlayoutから読む | なし（CSPを使っていない） |
| Cytellect | 既存の `lp-metrics.js` のiframe内。**Googleのタグの成否に関係なく動く**ように、準備完了の合図をタグの読み込みから切り離す | iframe用のCSPの `connect-src` に `ym-edge` のoriginを足す。本体は変えない |
| COMPASS | official・interactiveのlayout | `/community/join/*` と `/contact/*` の `connect-src` に足す |

### 6.2 動かさない条件

- hostnameが本番でない（Preview、local、旧URL）。
- `navigator.webdriver` がtrue。ただし監視用の `?ym_test=1` が付いたときは、自前の記録だけをテストとして送る（§11.3）。
- ブラウザーが「追跡しない」（GPCまたはDNT）を示している。いまCytellectだけが守っている扱いを、3サイトにそろえる（§15の2）。
- 訪問者がプライバシーのページで計測を止めた（`ym_off`）。

自分の端末（`ym_self`）ではGA4を起動せず、自前の記録は `self` として送る。

### 6.3 送る形式（契約 v1）

`fetch(url, { method: 'POST', keepalive: true, credentials: 'omit', mode: 'cors' })` で、`Content-Type: text/plain` のJSONを送る。text/plainにするのは、余分な事前確認の通信（preflight）を起こさないため。

```json
{
  "v": 1,
  "site": "yuto",
  "vid": "6f1c…（UUID）",
  "sid": "0b7e…（UUID）",
  "pv": "c2aa…（UUID、ページ表示ごと）",
  "self": false,
  "entry": { "ref": "https://www.google.com", "utm_source": "", "utm_medium": "", "utm_campaign": "" },
  "events": [
    { "q": 1, "n": "page_view", "p": "/", "ago": 5200 },
    { "q": 2, "n": "section", "p": "/", "t": "top", "ms": 4100, "ago": 900 },
    { "q": 3, "n": "product_open", "p": "/", "t": "cytellect", "ago": 0 }
  ]
}
```

- `ago` は「送信の何ミリ秒前か」。端末の時計のずれに影響されないよう、時刻はサーバーで決める。
- `entry` は訪問の最初の送信だけに付ける。参照元はoriginだけで、pathとqueryは送らない。
- 送るタイミングは、ページを開いたとき、10秒ごと（たまっているときだけ）、クリックしたとき、タブを隠したとき。
- 画面が見えていて操作が続いている間だけ、60秒ごとに `ping` を送る。「いま見ている人」に使い、イベントの行は作らない。
- **送らないもの**：入力した文字、フォームの内容、リンクのURL、URLのquery、画面の文字、画像、マウスの動き。クリックは、あらかじめ決めた名前だけを送る。Cytellectの解析画面（`/workspace`）とCOMPASSの登録ページは、これまでどおり計測しない。

### 6.4 セクションの測り方

画面の中央の線が入っているセクションを「いま読んでいる場所」とし、切り替わったときに、そこにいた時間を送る。どの高さのセクションでも同時に1つに決まり、最後に送ったセクションが「離れた場所」になる。

| ページ | 上からの順番（最後が終点） |
|---|---|
| JP `/` | `top` `expertise` `fragments` `products` `work` `credentials` `media` `story` `off-hours` `contact-cta` |
| EN `/en/` | `top` `expertise` `fragments` `statement` `work` `experience` `media` `off-hours` `contact` |
| Cytellect `/` | `top` `mission` `workflow` `reasons` `start` `download`（`mission` と `reasons` は `data-stage` で特定する） |
| COMPASS `/` ほか | `top` `vision` `experience` `technology` `resources` `community` `founder` `contact` のうち、そのページにあるもの |

順番は各repositoryの定数に置き、build後のHTMLに全部のidがあることをテストで確かめる。Cytellectの `start` と `download` の順は、実装時に描画後の画面で確かめる。

### 6.5 サイト間の引き継ぎ

3サイト間のリンクは、押した瞬間に `?_ym=<vid>.<sid>.<時刻>.<selfか>` を足す。

1. 受け取った側は、時刻が2分以内なら `vid` と `sid` を引き継ぎ、同じ訪問として続ける。
2. 受け取ったら、すぐURLから `_ym` を消す。コピーして共有されたURLで、別の人が同じ人にならないようにするため。
3. 2分を過ぎたもの、形の違うものは無視する。

自分の端末の印も一緒に渡るので、自分のサイトから進めばCytellectとCOMPASSでも自動で除かれる。

yuto-matsui.comでは、既存の `LinkerUrlCleanup` と同じ「元の `replaceState` を使い、余分なpage_viewを出さない」方式で消す。`_gl` の扱いは変えない。

### 6.6 GA4に足すイベント

GA4には、次を `gtag('event', …)` で送る。既存の名前は変えず、過去とつながるようにする。

| サイト | 追加・変更 |
|---|---|
| 共通 | すべてのイベントに `ym_sid` を付ける（`gtag('config', …)` のパラメーター） |
| yuto-matsui.com | `read_end`、`product_open`（`content_id`）、`contact_submit` |
| Cytellect | `read_end`。LPの3つのデモボタンは `demo_step_click` から `example_click` に移し、`content_id` を `example_image` などに分ける。`utm_source`・`utm_medium`・`utm_campaign` だけを、英小文字・数字・`-`・`_` に限って通す |
| COMPASS | `fsl_cta_click` を `gtag('event')` で送る。`join_submit`、`contact_submit` を追加。`navigator.webdriver` と本番以外を除く |

送信完了のイベントは、サーバーが成功を返して完了画面に切り替わったときだけ送る。氏名・メール・本文は、GA4にも自前の記録にも送らない。

## 7. 受付（ym-edge）

### 7.1 `POST /v1/e` の処理順

1. POST以外は405。本文は8KBまで。1回のイベントは30件まで。
2. `Origin` が3サイトのどれかで、`site` と組が合うこと。合わなければ403。
3. 形式を検証する。IDはUUID、イベント名とpathは**サイトごとの許可リスト**、`t` は英小文字・数字・`_`・`-` の40文字まで。リストにないpathは `other` に置き換える。URLに個人情報が混ざっても保存されない。
4. `class` を決める（§7.2）。`bot` は件数だけを数えて終わる。
5. D1へまとめて書く。`(pv, q)` が同じ行は無視するので、再送しても二重にならない。イベントが何件あっても1文で入れる（§8.1）。
6. 204を返す。失敗しても、サイトの表示や操作には影響しない。

IPアドレスとUser-Agentは**保存しない**。判定に使うだけで捨てる。

### 7.2 アクセスの分類

| class | 条件 | 保存 | 画面 |
|---|---|---|---|
| `human` | 下のどれにも当たらない | する | 初期表示 |
| `self` | `ym_self` の印がある、または管理画面で「自分」にした | する | 切り替えで表示 |
| `suspect` | クラウド事業者のネットワークから来た、または1秒も表示されていない | する | 件数だけ表示。中身を見て人に戻せる |
| `bot` | 自動巡回を名乗るUser-Agent | 件数だけ | 件数だけ表示 |
| `test` | 監視用のアクセス | する（7日で消す） | 状態の画面だけ |

- 人が使う中継網（iCloudプライベートリレーなど）は `suspect` にしない。クラウド事業者の一覧はコードに持ち、誤判定が見つかれば直す。
- 新しい訪問は `suspect` で始まり、1秒以上の表示が届いた時点で `human` に上がる。クラウド事業者から来たものは上がらない。

### 7.3 入口（経路）の判定

上から順に当てはめ、最初に当たったものにする。

1. 専用リンク（`utm_campaign` が `links` の番号と一致）
2. その他の `utm_`
3. 参照元のホスト：検索、SNS、AI（ChatGPT、Perplexityなど）、記事（note、Qiita、Zenn、報道）、GitHub、自分の3サイト、その他のサイト
4. 直接（参照元なし。アプリ内のリンク、ブックマーク、URLの直接入力が混ざる）

SNSのアプリは参照元を渡さないことが多く、「直接」に入る。正確に知りたい発信には専用リンクを使う。

### 7.4 専用リンク

- 管理画面で名前・種類・行き先を入れると、`utm_source`（媒体）・`utm_medium`（種類）・`utm_campaign`（番号）を付けた**行き先そのもののURL**と、そのQRコードを作る。
- 途中に転送のサーバーを挟まない。印刷したQRは、計測が止まっていても、計測をやめたあとでも、必ず目的のページを開く。
- 引き換えに、印刷したあとで行き先は変えられない。URLは長くなるので、名刺にはQRコードだけを載せる。
- 行き先は3サイトのURLだけを許す。番号は使い回さず、使い終わったら「終了」にする。

## 8. データの形（D1 `ym-analytics`）

時刻はUTCのミリ秒、`day` は日本時間の `YYYY-MM-DD`。

```sql
CREATE TABLE visits (
  sid           TEXT PRIMARY KEY,
  vid           TEXT NOT NULL,
  class         TEXT NOT NULL CHECK (class IN ('human','self','suspect','test')),
  class_reason  TEXT,
  started_at    INTEGER NOT NULL,
  last_at       INTEGER NOT NULL,
  day           TEXT NOT NULL,
  entry_site    TEXT NOT NULL CHECK (entry_site IN ('yuto','cytellect','compass')),
  entry_path    TEXT NOT NULL,
  channel       TEXT NOT NULL,
  referrer_host TEXT,
  utm_source    TEXT,
  utm_medium    TEXT,
  link_code     TEXT,
  country       TEXT,
  region        TEXT,
  device        TEXT CHECK (device IN ('mobile','tablet','desktop')),
  cur_site      TEXT NOT NULL,
  cur_path      TEXT NOT NULL,
  cur_section   TEXT
) WITHOUT ROWID;
CREATE INDEX visits_day  ON visits (day, class);
CREATE INDEX visits_vid  ON visits (vid);
CREATE INDEX visits_last ON visits (last_at);

CREATE TABLE events (
  pv     TEXT NOT NULL,
  q      INTEGER NOT NULL,
  sid    TEXT NOT NULL,
  at     INTEGER NOT NULL,
  site   TEXT NOT NULL,
  path   TEXT NOT NULL,
  name   TEXT NOT NULL,
  target TEXT,
  ms     INTEGER,
  PRIMARY KEY (pv, q)
) WITHOUT ROWID;
CREATE INDEX events_sid ON events (sid, at);

-- 訪問ごと・サイトごとに到達した段階。一覧と経路の画面はこの表だけで描ける。
CREATE TABLE visit_stages (
  sid      TEXT NOT NULL,
  site     TEXT NOT NULL,
  stage    TEXT NOT NULL CHECK (stage IN ('visit','read','interest','result')),
  action   TEXT NOT NULL,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (sid, site, stage, action)
) WITHOUT ROWID;

CREATE TABLE excluded_daily (
  day TEXT NOT NULL, site TEXT NOT NULL, reason TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (day, site, reason)
) WITHOUT ROWID;

CREATE TABLE links (
  code        TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  medium      TEXT NOT NULL CHECK (medium IN ('card','talk','sns','article','mail','other')),
  source      TEXT NOT NULL,
  dest_url    TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  archived_at INTEGER
) WITHOUT ROWID;

CREATE TABLE annotations (
  id      TEXT PRIMARY KEY,
  day     TEXT NOT NULL,
  site    TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('release','article','talk','other')),
  title   TEXT NOT NULL,
  url     TEXT,
  origin  TEXT NOT NULL CHECK (origin IN ('manual','github')),
  hidden  INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX annotations_day ON annotations (day);

CREATE TABLE github_daily (
  repo TEXT NOT NULL, day TEXT NOT NULL,
  views INTEGER, view_uniques INTEGER, clones INTEGER, clone_uniques INTEGER, stars INTEGER,
  PRIMARY KEY (repo, day)
) WITHOUT ROWID;
CREATE TABLE search_daily (
  property TEXT NOT NULL, day TEXT NOT NULL, query TEXT NOT NULL,
  clicks INTEGER NOT NULL, impressions INTEGER NOT NULL, position REAL NOT NULL,
  PRIMARY KEY (property, day, query)
) WITHOUT ROWID;
-- query を分けない合計。search_daily との差が「非公開の言葉」になる。
CREATE TABLE search_totals (
  property TEXT NOT NULL, day TEXT NOT NULL,
  clicks INTEGER NOT NULL, impressions INTEGER NOT NULL,
  PRIMARY KEY (property, day)
) WITHOUT ROWID;
CREATE TABLE ga4_daily (
  site TEXT NOT NULL, day TEXT NOT NULL, country TEXT NOT NULL,
  event TEXT NOT NULL, events INTEGER NOT NULL, users INTEGER NOT NULL, visits INTEGER NOT NULL,
  PRIMARY KEY (site, day, country, event)
) WITHOUT ROWID;

-- 閲覧の記録を消したあとも残す、人を特定しない月ごとの合計。
CREATE TABLE monthly_totals (
  month TEXT NOT NULL, site TEXT NOT NULL, scope TEXT NOT NULL,
  metric TEXT NOT NULL, item TEXT NOT NULL, value INTEGER NOT NULL,
  PRIMARY KEY (month, site, scope, metric, item)
) WITHOUT ROWID;

-- GA4の流入元の判定。BigQueryの生データは60日で消えるので、集計をここに残す。
CREATE TABLE ga4_sources_daily (
  site TEXT NOT NULL, day TEXT NOT NULL, country TEXT NOT NULL,
  channel TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL,
  visits INTEGER NOT NULL, users INTEGER NOT NULL,
  PRIMARY KEY (site, day, country, channel, source, medium)
) WITHOUT ROWID;
CREATE TABLE job_runs (
  job TEXT NOT NULL, day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','failed','partial')),
  detail TEXT, finished_at INTEGER NOT NULL,
  PRIMARY KEY (job, day)
) WITHOUT ROWID;
CREATE TABLE alerts (
  key TEXT PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL,
  created_at INTEGER NOT NULL, sent_at INTEGER, resolved_at INTEGER
) WITHOUT ROWID;
```

### 8.1 代表的な問い合わせ

毎日見る画面の一覧（期間・国内・人だけ）：

```sql
SELECT s.site, s.stage, COUNT(DISTINCT v.vid) AS people
FROM visits v JOIN visit_stages s ON s.sid = v.sid
WHERE v.day BETWEEN ?1 AND ?2 AND v.class = 'human' AND (?3 = 'all' OR v.country = 'JP')
GROUP BY s.site, s.stage;
```

成果につながった経路：

```sql
SELECT v.channel, COUNT(DISTINCT v.vid) AS people,
       COUNT(DISTINCT CASE WHEN r.sid IS NOT NULL THEN v.vid END) AS result_people
FROM visits v LEFT JOIN visit_stages r ON r.sid = v.sid AND r.stage = 'result'
WHERE v.day BETWEEN ?1 AND ?2 AND v.class = 'human' AND (?3 = 'all' OR v.country = 'JP')
GROUP BY v.channel ORDER BY people DESC;
```

yuto-matsui.comからCytellectへ進んだ人の、その先：

```sql
SELECT COUNT(DISTINCT v.vid) AS moved,
       COUNT(DISTINCT CASE WHEN d.sid IS NOT NULL THEN v.vid END) AS opened_demo,
       COUNT(DISTINCT CASE WHEN t.sid IS NOT NULL THEN v.vid END) AS went_to_store
FROM visits v
JOIN visit_stages y ON y.sid = v.sid AND y.site = 'yuto' AND y.stage = 'visit'
JOIN visit_stages c ON c.sid = v.sid AND c.site = 'cytellect' AND c.stage = 'visit' AND c.first_at >= y.first_at
LEFT JOIN visit_stages d ON d.sid = v.sid AND d.site = 'cytellect' AND d.action = 'demo_open' AND d.first_at >= c.first_at
LEFT JOIN visit_stages t ON t.sid = v.sid AND t.site = 'cytellect' AND t.action = 'store_click' AND t.first_at >= c.first_at
WHERE v.day BETWEEN ?1 AND ?2 AND v.class = 'human' AND (?3 = 'all' OR v.country = 'JP');
```

イベントの保存（`?5` は検証を終えたイベントのJSON配列）：

```sql
INSERT OR IGNORE INTO events (pv, q, sid, at, site, path, name, target, ms)
SELECT ?1, json_extract(value, '$.q'), ?2, ?3 - json_extract(value, '$.ago'), ?4,
       json_extract(value, '$.p'), json_extract(value, '$.n'), json_extract(value, '$.t'), json_extract(value, '$.ms')
FROM json_each(?5);
```

### 8.2 保存期間

| 対象 | 期間 |
|---|---|
| `visits`、`events`、`visit_stages` | 14か月。前年の同じ月と比べられる長さ。消す前に `monthly_totals` へ合計を残す |
| BigQueryのGA4の生データ | 60日。無料の環境（sandbox）の固定値で、延ばせない |
| `monthly_totals`、`github_daily`、`search_*`、`ga4_daily`、`ga4_sources_daily`、`links`、`annotations` | 無期限（人を特定しない数字と、自分で書いた記録） |
| 問い合わせ | 既存のまま（無期限） |

## 9. 管理画面（ym-admin）

### 9.1 入口の守り

- `ym-admin` 全体をCloudflare Accessで守り（[`workers.dev` のままで使える](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)）、オーナーのメールアドレス1つだけを許す。[50人まで無料](https://www.cloudflare.com/plans/sase-zero-trust.md)。
- Worker側でも、`Cf-Access-Jwt-Assertion` の署名・発行元・対象（aud）を毎回[検証する](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)。Accessの設定を誤って外しても、中身は出ない。画面のファイルも検証のあとに返す（`run_worker_first`）。
- 書き込みのAPIは、`Origin` が自分自身で、JSONであることも条件にする。
- 応答には `Cache-Control: no-store`、`X-Robots-Tag: noindex`、外部を一切読まないCSPを付ける。
- 専用リンクの名前や参照元など、外から入る文字は文字としてだけ描き、HTMLとして解釈しない。

### 9.2 画面

| 画面 | 内容 | 要件 |
|---|---|---|
| 今日 | 3サイトの一覧（来た人、閲覧、興味、成果の人数と割合）。直近30分の訪問と、2分以内に動きのあった「いま見ている人」のサイト・ページ・セクション。押されたリンクの順位。除いた件数（自分・自動・疑わしい）。期間は今日・7日・30日 | 3サイトの一覧、実際の人数、いま見ている人、リンクの順位 |
| 訪問 | 訪問の一覧。1件を開くと、入口 → ページ → セクションと滞在 → 押したもの、を時刻順に出す。「自分として除く」「人に戻す」 | 訪問ごとの記録 |
| 流れ | yuto-matsui.com → Cytellect → デモ → Storeの人数と、間で離れた人数。3サイト間の行き来 | サイト間の流れ |
| 読まれた場所 | ページごとに、各セクションに着いた人の割合、平均の滞在、離れた人数 | 読まれた場所 |
| 経路 | 経路ごとの人数・興味・成果。検索の言葉（表示回数・クリック・順位）と「非公開の言葉」の合計 | 検索された言葉、成果につながった経路 |
| リンク | 専用リンクの作成・終了、QRコード（SVG・PNG）、リンクごとの人数と成果 | 専用リンクとQRコード |
| 推移 | 日・週・月のグラフに出来事を重ねる。今週と先週、今月と先月の差。GitHubの閲覧数とスター | 推移グラフ、期間の比較、GitHubの反応 |
| 状態 | 定期実行の結果、最後に届いた記録、GA4との照合、自分の端末の登録 | 計測の停止 |

- 期間の比較は、途中の週や月では**同じ曜日・同じ日まで**で比べる。
- 検索の言葉は、サイト全体の集計だけを出す。訪問や成果とは結び付けられない。[検索した人が少ない言葉は、Googleが非公開にする](https://developers.google.com/search/blog/2022/10/performance-data-deep-dive)。
- 画面はReactの静的なファイルとJSONのAPIで作る。グラフは自前のSVGで描き、外部のグラフ部品は使わない。スマートフォンの幅を先に作る。

### 9.3 自分の端末の登録

1. 「状態」画面のボタンから、3サイトを `?ym_self=1` で一度ずつ開く。以後、そのブラウザーは除かれる。
2. Safariは7日間使わないサイトの印を消す。消えたときは押し直す。
3. 登録前の訪問や、印が消えたときの訪問は、訪問の画面で「自分として除く」を押す。そのブラウザーの過去と今後の訪問がまとめて除かれる。

GA4の過去の数字からは、正確には除けない。

## 10. 定期実行と取り込み

定期実行の設定は `*/10 * * * *`（10分ごと）の1つだけにする。起動のたびに `job_runs` を見て、時刻が来ていてまだ終わっていない仕事を**1つだけ**行う。無料枠の「1回の実行でできる量」に収め、失敗した仕事は次の起動でやり直すため。時刻は日本時間。

| 仕事 | 内容 |
|---|---|
| 毎時 | 急増の判定、計測の停止の判定 |
| 毎日05時台 | GitHub（閲覧・複製・スター）、Search Console（直近5日を取り直す）、サイトの更新を出来事に追加、期限切れの削除（1回5,000行まで） |
| 毎日21時台 | BigQueryから前日と前々日のGA4の集計を取り込む |
| 月曜08時台 | 週のまとめを送る |

### 10.1 BigQuery

- Google Cloudのprojectに**課金アカウントを付けない**（BigQueryのsandbox）。GA4は[sandboxにも無料で書き出せる](https://support.google.com/analytics/answer/9823238)。支払い方法がないので、使いすぎても請求は起きず、処理が止まるだけになる。
- 引き換えに、表は[60日で消える](https://docs.cloud.google.com/bigquery/docs/sandbox)。残したい数字は、毎日の取り込みでD1の `ga4_daily` と `ga4_sources_daily` に移す。1訪問ずつの突き合わせができるのは直近60日まで。
- 取り込みは段階2の最初に動かし、連携から60日以内に初回を終える。最初の1回は、残っている日をすべて取り込む。
- 取り込みに失敗しても60日以内ならやり直せる。3日続けて失敗したら知らせる。
- 使える量は[毎月、保存10GiB・読み取り1TiB](https://docs.cloud.google.com/free/docs/free-cloud-features)。1回の読み取り量にも `maximumBytesBilled` で上限をかける。
- 使うのは `SELECT` だけ。sandboxでは、行の追加や更新（DML）とストリーミングが使えない。
- 書き出しは「毎日」だけにする。すぐ見る用途は自前の記録が受け持つ。
- データの場所は `asia-northeast1`。あとから変えられない。
- 取り込み用のservice accountには、projectの `BigQuery Job User` と、GA4のdatasetだけの `BigQuery Data Viewer` を付ける。

```sql
SELECT
  CASE device.web_info.hostname
    WHEN 'yuto-matsui.com' THEN 'yuto'
    WHEN 'cytellect.app' THEN 'cytellect'
    WHEN 'compass-official.pages.dev' THEN 'compass' END AS site,
  event_date AS day,
  IF(geo.country = 'Japan', 'JP', 'other') AS country,
  event_name AS event,
  COUNT(*) AS events,
  COUNT(DISTINCT user_pseudo_id) AS users,
  COUNT(DISTINCT (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'ym_sid')) AS visits
FROM `<project>.analytics_<property>.events_*`
WHERE _TABLE_SUFFIX IN (@d1, @d2)
  AND device.web_info.hostname IN ('yuto-matsui.com', 'cytellect.app', 'compass-official.pages.dev')
GROUP BY site, day, country, event;
```

`ga4_sources_daily` 用のSQLは、書き出しが始まってから実際の列を見て書く。

照合の画面は、日ごと・サイトごとに「GA4の人数 ÷ 自前の人数」を出す。訪問を1件ずつ突き合わせる分析はBigQueryで直接行う。突き合わせ用のSQLは、実装時に `docs/analytics/` へ置く。

### 10.2 Search Console

- 3サイトのプロパティ：`sc-domain:yuto-matsui.com`、`sc-domain:cytellect.app`、`https://compass-official.pages.dev/`。
- 同じservice accountを、各プロパティの「制限付き」のユーザーに足す。画面で拒まれる場合は、オーナーのOAuthの更新トークンに切り替える。

### 10.3 GitHub

- 閲覧数と複製数は[直近14日分しか取れない](https://docs.github.com/en/rest/metrics/traffic)。**早く始めるほど残る**ので、段階2の最初に動かす。
- 対象：`cytellect`、`yuto-matsui-site`、`compass`、`compass-interactive`、`devfest2026-t167`（Topos）。
- fine-grained tokenに、対象repositoryの `Administration: Read` だけを付ける。期限が切れると取り込みが失敗し、「状態」画面とメールで分かる。
- サイトの更新は、各repositoryのmainの履歴から `feat` と `content` のcommitを拾い、`release` の出来事として足す。不要なものは画面で隠せる。

## 11. 知らせ

計測専用のアカウントにはドメインがなく、Cloudflareのメール送信は使えない。COMPASSの通知と同じ方式で、オーナーのGoogle Apps Scriptからオーナー自身に送る。Contactの送信とは、鍵も経路も別にする。

- 計測専用のscriptを新しく作り、宛先はscriptの中に固定する。共有の鍵が合わない要求は無視する。
- 送るのは、急増・週のまとめ・計測の停止の3種類。

### 11.1 アクセスの急増

- 条件：直近24時間の人数が**20人以上**で、かつ過去28日の1日あたり人数の中央値の**3倍以上**。サイトごとに判定し、同じサイトは24時間に1通まで。
- 中身：人数、経路と参照元の上位、都道府県の上位、入口のページ、専用リンク、その人たちの興味と成果。

### 11.2 週のまとめ

- 月曜の朝に、先週の人数・段階・経路を先々週と並べて送る。
- 「次に直すとよい場所」は規則で選ぶ。候補は、離れた人が最も多いセクション、押されていない主要ボタン、来た人は多いのに興味へ進まない経路。
- **根拠が20人未満の候補は出さない**。1つもなければ「人数が少なく、まだ判断できません」と書く。
- 最初は規則と定型文だけで作る。少ない人数の数字をAIに説明させると、偶然の増減に理由を付けてしまうため。

### 11.3 計測の停止

問い合わせなどは0件の週が普通なので、「途絶えた」だけでは故障と区別できない。次の2つで見分ける。

1. **毎日の試し操作**：GitHub Actionsから、3サイトを `?ym_test=1` で開き、最後まで読み、主要なボタンを押す（移動は止める）。フォームは送信しない。朝までに、決めた一覧のイベントがそろっていなければ知らせる。この実行自体が止まったときも「届かない」として気付ける。公開repositoryの定期実行は[60日動きがないと止まる](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)ため、この性質が要る。
2. **GA4との突き合わせ**：自前にはあるのにGA4では7日続けて0件のイベント、またはその逆があれば知らせる。

フォームの送信完了（yuto-matsui.comとCOMPASS）は、本番で試し操作ができない。CIの模擬送信で守り、「状態」画面に最後に記録された日を出す。通知メールが届いたのに日付が変わっていなければ、計測の故障と分かる。

## 12. 既存の仕組みへの影響

### 12.1 Contactが変わらないこと

| Contactの部分 | この設計での扱い |
|---|---|
| 受付の処理（`functions/api/contact.ts`）、入力の検査、Turnstile | 変えない |
| 保存先のD1、通知メール、WAFの連続アクセス制限 | 変えない |
| 1日の無料枠 | 計測は1件も使わない（アカウントが別） |
| 画面 | 見た目・文言・操作は変えない。**受付が完了したあと**に、計測へ「送信された」と伝える処理だけを足す |

足す処理は次の形に限る。

- 完了画面に切り替わったあとに動かす。送信の前や途中には何も挟まない。
- 結果を待たず、失敗しても無視する。計測の通信が遅い・止まっている・広告ブロッカーで消えている、のどれでもContactの動きは同じになる。
- 氏名・メール・本文は渡さない。

確かめ方：計測の通信が「遮断」「エラー」「応答なし」の3通りの状態で、既存のContactのE2Eが変更なしで全部通ること。

### 12.2 計測が止まったとき

- 記録の入口が無料枠を使い切ると、記録と管理画面が日本時間9時まで止まる。サイトの表示、リンク、Contact、専用リンクのQRは何も変わらない。
- 止まっていた間の数字は失われ、管理画面のグラフにその時間帯を示す。GA4は別に動いているので、人数の目安は残る。
- 費用は、D1、Access、BigQuery（sandbox）、Search Console、GitHub、Apps Scriptのすべてを無料の範囲で使う。上限に達したときは、課金ではなく停止になる。

## 13. プライバシー

[GA4の規約](https://support.google.com/analytics/answer/7124332?hl=en)は、計測していることとcookieの利用をプライバシーポリシーで示すよう求めている。いま3サイトのソースに、サイトの計測についての説明は見つからない。自前の記録を**公開する前に**、説明を先に出す。

- `https://yuto-matsui.com/en/privacy/` を新しく作り（1ページに日本語と英語を並べる）、3サイトの計測をまとめて説明する。CytellectとCOMPASSからはリンクする。
- 書くこと：集めるもの（見たページとセクション、押したボタン、来た経路、国と都道府県、端末の種類、乱数のID）、集めないもの、GA4・BigQuery・Cloudflareを使うこと、3サイトをつないで見ること、保存期間、問い合わせを送ったという事実（内容は含まない）を記録すること、止め方。
- 「計測を止める」ボタンを置く（サイトごと）。
- `/en` で始まるpathは、COMPASSへの転送規則からすでに除外されている。このpathに置けば、Cloudflareの設定を変えずに公開できる。
- Cytellectの `docs/security.md` には「サイト間で利用者をつながない」「queryを送らない」という趣旨の記述がある。この設計はそれを変えるので、同じPRで書き換える。既存の `/privacy` ページも直す。
- 文面はオーナーが確定する。電気通信事業法の外部送信の規律や個人情報保護法に当たるかどうかは、この設計では判断していない。

## 14. 進め方

実装は、段階ごとに小さいPRに分ける。段階の後ろの表記はAGENTS.mdの区分。

### 段階0：連携だけ先に（オーナーの操作）

過去にさかのぼれないものから始める。

- [ ] Google Cloudのprojectを作る。**課金アカウントは付けない**
- [ ] GA4の管理画面でBigQueryにリンクする（毎日の書き出し、`asia-northeast1`）
- [ ] GA4の「拡張計測機能」と「クロスドメイン測定」の現在の設定を控える

### 段階1：GA4の計測を直す

| PR | repository | 内容 | 区分 |
|---|---|---|---|
| 1-1 | yuto-matsui-site | `/en/privacy/` のページ（Cloudflareの設定は変えない） | T2 |
| 1-2 | yuto-matsui-site | `contact_submit`・`product_open`・`read_end`、Cytellectのリンク先、GPC/DNT | T3 |
| 1-3 | compass | 登録ボタンの送り方、`join_submit`・`contact_submit`、自動アクセスとPreviewの除外 | COMPASSの規則 |
| 1-4 | cytellect | デモボタンの名前、`utm_`、自動アクセスの除外、`read_end`、`docs/security.md` | Cytellectの規則 |

完了の条件：3サイトの各イベントが、テストではGoogleへの通信を止めた状態で1回ずつ出ること。本番では、オーナーがGA4のリアルタイム画面で受信を確かめること。

### 段階2：自前の記録と毎日見る画面

| PR | 内容 | 区分 |
|---|---|---|
| 2-1 | 計測専用アカウントのD1、`ym-admin` の骨組み、Access、**GitHubとBigQueryの毎日の取り込み**（どちらも元のデータが消えるので最初に動かす） | T3 |
| 2-2 | `ym-edge` の受付と分類 | T3 |
| 2-3 | yuto-matsui.comの記録（サイト間の引き継ぎ、自分の端末、`ym_sid`、Contactの `from`） | T3 |
| 2-4 | cytellect・compassの記録とCSP、Cytellectの問い合わせリンクの印 | 各repositoryの規則 |
| 2-5 | 今日・訪問・状態の画面 | T3 |

完了の条件：
- yuto-matsui.com → Cytellect → デモ → Storeと進む操作が、訪問1件に順番どおり並ぶ。
- 自分の端末、`webdriver`、Preview、GPCの各条件で、`human` が増えない。
- Accessを通らない要求と、偽のJWTの要求が、画面・API・ファイルのすべてで403になる。
- 記録用のWorkerを止めても、3サイトの表示・リンク・Contactの送信が変わらない。
- §12.1の確かめ方をすべて満たす。既存のCloudflareアカウントの設定が、作業の前後で変わっていない。
- オーナーが実際の数字を1週間見て、画面の人数に納得する。

### 段階3：発信の効果と知らせ

流れ・読まれた場所・経路・リンク（QR）・推移の画面、出来事、急増の知らせ、毎日の試し操作、計測の停止の知らせ。

完了の条件：印刷したQRをスマートフォンで読み、リンクごとの人数に1人増えること。1つのイベントをわざと止めた環境で、停止の知らせが出ること。

### 段階4：外の数字と照合

GA4との照合の画面、Search Console、週のまとめ。

完了の条件：GA4の人数が、BigQueryで直接数えた値と一致すること。Search Consoleの合計が、同じ期間の公式画面と一致すること。

### 変更が必要な既存の決まり

| 決まり | 変更 |
|---|---|
| AGENTS.md「ブラウザーテストから解析送信を行わない」 | 毎日の試し操作だけを例外にする。送り先は自前の記録で、`test` として分ける。GA4には送らない |
| `.github/workflows/ci.yml` | `workers/` だけの変更は、E2Eの代わりにWorkerの単体テストを走らせる |
| `tsconfig.json` | `workers/` をサイトの型検査から外し、専用の設定で検査する |
| E2Eの通信遮断（`tests/support/responsive-fixture.ts`） | `ym-edge` のhostを遮断の対象に足す |

### 復元手順

| 起きたこと | 戻し方 |
|---|---|
| 記録用Workerの不具合 | `ym-edge` を止める。サイト側は送信に失敗しても何も起きない |
| サイト側の記録の不具合 | 該当のPRをrevertする。GA4の計測は残る |
| 管理画面からの漏れの疑い | `ym-admin` を止め、Google・GitHub・Apps Scriptの鍵を無効にする |
| 専用リンク | 行き先のURLそのものなので、計測を止めても影響はない |

## 15. オーナーに決めていただくこと

費用と問い合わせの扱いは決まった（§1）。残りは次の4つで、返事がなければ推奨案で進める。

| # | 決めること | 推奨 | 期限 |
|---|---|---|---|
| 1 | Cytellectの「導入相談を押した」を興味に移すか | 移す。送信されたら成果 | 段階2 |
| 2 | 「追跡しない」設定の人を、3サイトとも計測から外すか | 外す。人数は少し減る | 段階1 |
| 3 | 自前の閲覧の記録の保存期間 | 14か月 | 段階2 |
| 4 | 毎日の試し操作を、テストの決まりの例外にするか | する | 段階3 |

オーナーにしかできない操作：段階0の一式、計測専用のCloudflareアカウントの作成（支払い方法は登録しない）、Apps Scriptの作成と承認、Search Consoleへのservice accountの追加、GitHubのtokenの作成、Access（Zero Trust）の開始と許可するアドレスの登録。

既存のCloudflareのtokenには、権限を足さない。計測専用アカウントには、そのアカウントだけに効くtokenを新しく作る（Workersの配信とD1の編集）。

## 16. まだ確かめていないこと

| 項目 | 確かめ方 | 外れた場合 |
|---|---|---|
| GA4の現在の管理設定（拡張計測、クロスドメイン） | 段階0でオーナーが控える | 外部クリックと `product_open` の重複を、どちらかに寄せる |
| service accountがSearch Consoleに登録できるか | 段階4の最初に1件試す | OAuthの更新トークンに切り替える |
| GA4のconfigに付けた `ym_sid` が、自動のイベントにも付くか | 段階1のあと、BigQueryで割合を見る | イベントごとに付ける |
| **段階2の前提。** Cloudflareの規約で、用途を分けるために無料アカウントを2つ持ってよいか | アカウントを作る前に、オーナーが利用規約を確かめる（規約の原文は、この環境から開けず確認できていない） | 記録と管理画面を、Cloudflare以外の無料サービスに置く。既存のアカウントには戻さない |
| 広告ブロッカーが `workers.dev` への送信を止める割合 | 段階2のあと、GA4との照合で見る | 数字の目安として注記する |
| Access（Zero Trust）の無料プランの開始に、支払い方法の登録が要るか | 開始の画面で見る | 登録を求められたら、登録せずに、管理画面のログインを自作（Googleログイン）に切り替える |
| クラウド事業者の判定で、学校や会社の人を誤って除かないか | 最初の2週間、`suspect` を目で見る | 一覧から外す |
| 本番サイトとCloudflareの現在の状態 | 段階1の前に確かめる。この設計はrepositoryのソースと過去の記録に基づく | 差分をこの文書に反映する |

Microsoft Storeの数字を再開するときは、`store_daily` の表と、1日1回の取り込みを足す。ほかの部分は変えなくてよい。
