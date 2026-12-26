# アクセス計測と管理画面 詳細設計

2026-12-26作成。要件は、オーナーの「アクセス計測と管理画面の要件定義書」（2026-12-26）と、同日のchatでの決定による。この文書は実装前の設計で、サイト・Cloudflare・GA4の設定はまだ変更していない。

このrepositoryは公開なので、実際のアクセス数、問い合わせの内容、受信先、制限の閾値はここに書かない。

## 1. 前提と結論

守る条件は4つ。

| # | 条件 | 出典 |
|---|---|---|
| C1 | 無料枠だけで動かす。追加課金はしない | オーナー |
| C2 | 既存の仕組み、特にContactの受付に影響を与えない | オーナー |
| C3 | Cloudflareのアカウントを増やさない | オーナー |
| C4 | `yuto-matsui.com` の管理画面で、GA4を開かずに見る | 要件 |

**結論：記録はGA4に一本化し、Cloudflareには静的な管理画面を1ページ足すだけにする。** 記録を受けるサーバーも、計測用のデータベースも作らない。

以前の版は、記録を受けるWorkerとD1を自前で置く構成だった。無料枠はアカウント単位で、Contactと分け合うため、C1・C2・C3を同時に満たせない。この方式は採らない。

対象外：問い合わせの内容の表示（取り下げ）、COMPASSの問い合わせの保存。保留：Microsoft Storeの数字。

### 1.1 要件を満たすか

| 要件 | 判定 | 説明 |
|---|---|---|
| 3段階の評価、3サイトの一覧、リンクの順位 | 満たす | 今日の分は速報で、数時間遅れることがある。確定値は翌日以降 |
| 実際の人数 | おおむね満たす | 自分の端末と自動操作は、記録の時点で除く。見分けられない自動アクセスは残りうる |
| いま見ている人 | 満たす | 直近30分の人数と、見ているページ |
| 訪問ごとの記録、サイト間の流れ、読まれた場所 | 満たす | **翌日以降に見られる**。その場では追えない |
| 検索された言葉 | 一部 | 検索した人が少ない言葉は、[Googleが公開しない](https://developers.google.com/search/blog/2022/10/performance-data-deep-dive) |
| 成果につながった経路 | 満たす | SNSのアプリは来た元を渡さないことがあり、「直接」に入る |
| 専用リンクとQRコード | 満たす | 印刷したあとで行き先は変えられない |
| 推移グラフ、期間の比較、週のまとめ | 満たす | |
| アクセスの急増の知らせ | 満たす | 人数はすぐ、来た元の内訳は数時間後 |
| 計測の停止の知らせ | 満たす | 毎日の点検で見つける。GA4には何も送らない |
| GitHubの反応 | 満たす | 閲覧数の過去は14日前まで |
| yuto-matsui.comの管理画面 | 満たす | |
| 届いた問い合わせ | 取り下げ | 通知メールとCloudflareの画面で、これまでどおり見る |
| Cytellectのインストール数 | 保留 | |

広告ブロッカーなどがGA4を止めた人は、どの数字にも入らない。いまの計測と同じ限界で、この設計では解消しない。

## 2. 全体構成

```text
[3サイトのブラウザー] ──GA4タグ（既存）──▶ GA4 ──日次──▶ BigQuery（sandbox、60日）
                                            │                  │
                        今日の速報・いまの人数│                  │1日1回
                                            │                  ▼
                                            │      Apps Script（オーナーのGoogleアカウント）
                                            │        取り込み・知らせ ◀── GitHub、Search Console
                                            │                  │
                                            ▼                  ▼
[オーナーのブラウザー] 管理画面 ◀───────────┴──── Googleスプレッドシート（非公開、長期保存）
   yuto-matsui.com/en/admin/（静的なファイルだけ）

[Contact]  変更しない。計測とは、受付もデータもつながない
```

| 部品 | 役割 | 費用 |
|---|---|---|
| GA4（既存） | 記録を受ける | 無料 |
| BigQuery sandbox | イベントを1件ずつ取り出す | [支払い方法の登録なしで使える](https://docs.cloud.google.com/bigquery/docs/sandbox) |
| Apps Script | 1日1回の集計、知らせのメール | 無料 |
| スプレッドシート | 集計と訪問の保存先 | 無料 |
| 管理画面 | 表示。Googleから直接読む | [静的なファイルの配信は無料で無制限](https://developers.cloudflare.com/pages/functions/pricing/) |

### 2.1 Contactに影響しない理由

- **Contactの枠を使わない。** Contactの1日の枠を使うのは `/api/contact` だけ（`public/_routes.json`）。管理画面は静的なファイルなので、この枠を消費しない。`_routes.json` も `functions/` も変えない。
- **新しい公開の受付がない。** 計測の通信はこれまでと同じくGoogleに向かう。大量のアクセスを受けても、Contactが止まる新しい原因にならない。
- **変えない：** 受付の処理、入力の検査、Turnstile、D1、通知メール、WAF、転送規則、DNS。
- **Contactの画面で変えるのは1点だけ。** 受付が完了して完了画面に切り替わった**あと**に、GA4へ `contact_submit` を送る。送信の前や途中には何も挟まない。結果を待たず、失敗しても無視する。氏名・メール・本文は渡さない。

確かめ方：GA4の通信が「遮断」「エラー」「応答なし」の3通りの状態で、既存のContactのE2Eが変更なしで全部通ること。

## 3. 現状と、設計に効く制約

| 確認したこと | 影響 | 出典 |
|---|---|---|
| Cytellectは、URLのqueryを捨てた固定のURLをGA4に送る | 専用リンクの効果が残らない。`utm_` だけを通す | cytellect `apps/web/public/lp-metrics.js` |
| Cytellectの計測は、GoogleのタグをiframeのCSPに閉じ込めている | この作りは保つ。イベントは既存の受け渡しに足す | 同上 |
| CytellectのLPの3つのデモボタンが、デモ内の操作と同じ名前を使う | 名前を分ける | cytellect `LandingExperience.tsx` |
| JP・ENからCytellectへのリンクが旧URL（`cytellect.vercel.app`）を指す | `cytellect.app` に直す | `src/content/ja.ts`、`src/content/en.ts` |
| 未来戦略ライブラリの登録ボタンは `dataLayer.push({event})` で送る | GTM用の書き方で、サイトにGTMはない。GA4に届かない原因とみられる | compass `RegistrationCTA.client.tsx`、`SiteHeader.tsx` |
| COMPASSの登録ページ（`/library-registration/`）は計測なし | 個人情報を扱うので、この方針を保つ。成果は「登録ボタンを押した」まで | compass `_headers` |
| `yuto-matsui.com` の未知のpathはCOMPASSへ転送される。`/en` で始まるpathは除外済み | 新しいページは `/en/` の下に置き、転送規則を変えない | [切替後の設定](../deployments/2026-11-15-after.json) `returnRule` |
| BigQuery sandboxの表は60日で消える。保存は累計10GiBまでで、[消しても戻らない](https://docs.cloud.google.com/bigquery/docs/sandbox) | 残すものは毎日スプレッドシートへ移す。いまの規模なら累計の上限には長く届かない。使用量を「状態」画面に出す | Google公式 |
| BigQueryへの書き出しは[連携後の分だけ](https://support.google.com/analytics/answer/9358801) | 連携を最初に行う | Google公式 |
| Googleの4つのAPI（GA4、BigQuery、スプレッドシート、Search Console）は、`https://yuto-matsui.com` のページからの読み取りを許可する | 管理画面にサーバーが要らない | 2026-12-26に事前確認の通信（CORS）で確認 |

## 4. 言葉の定義

| 言葉 | 定義 |
|---|---|
| 人（閲覧者） | GA4がブラウザーごとに付ける乱数IDの数。サイトごとに数える。PCとスマートフォンで見れば2人になる |
| 訪問 | `ym_sid` の数。30分操作がなければ次は新しい訪問。サイト間のリンクで進めば、3サイトを通して1つの訪問 |
| 3サイトの合計 | 訪問の数で出す。サイトごとの人数は足さない（同じ人を重ねて数えるため） |
| 国内 | GA4が判定した国が日本。初期表示は国内、切り替えで全世界 |
| 終わり近くまで読んだ | 最後のセクションを1秒以上表示し、**かつ**全セクションの半分以上を1秒以上表示した |
| 成果の経路 | その訪問の入口 |
| 速報／確定 | 今日と昨日はGA4の集計（速報）、それより前はBigQueryから作った値（確定）。画面に必ず表示する |

Safariは、7日間使わないサイトのブラウザー内の保存を[消す](https://webkit.org/?p=10218)。久しぶりに来たSafariの人は、新しい人として数えられることがある。

### 4.1 3段階と行動の対応

| サイト | 段階 | 行動（イベント名） |
|---|---|---|
| yuto-matsui.com | 閲覧 | `read_end`（`/`、`/en/`） |
| | 興味 | `product_open` のうち `cytellect`、`topos` |
| | 成果 | `contact_submit` |
| | 補助 | GitHub・Instagram・記事などのクリック |
| Cytellect | 閲覧 | `read_end`（`/`） |
| | 興味 | `/demo` の `page_view`、`demo_step_click` |
| | 成果 | `store_click`、`download_click`、`consult_click` |
| COMPASS | 閲覧 | `page_view` |
| | 興味 | `interactive_demo_open`（なければ追加） |
| | 成果 | `library_register_click`、`join_submit`、`contact_submit` |

- 要件どおり、「導入相談を押した」はCytellectの成果に数える。
- 段階は順番を強制しない。割合の分母は、そのサイトに来た人数。
- 画面では**人数を主**にする。分母が20人未満のときは割合を出さず、「参考」と表示する。

## 5. ブラウザー側の記録

### 5.1 動かさない条件

- hostnameが本番でない、または `navigator.webdriver` がtrue。yuto-matsui.comは対応済みで、残りの2サイトをそろえる。
- 自分の端末（`ym_self` の印がある）。GA4を起動しない。
- 「追跡しない」（GPCまたはDNT）の設定、または訪問者がプライバシーのページで止めた。

### 5.2 GA4に送るもの

| サイト | 追加・変更 |
|---|---|
| 共通 | すべてのイベントに `ym_sid`（訪問の乱数）を付ける。`section_leave`（セクションの名前と、そこにいた時間）、`read_end` |
| yuto-matsui.com | `product_open`（製品名）、`contact_submit`。Cytellectのリンク先を直す |
| Cytellect | LPの3つのデモボタンを `demo_step_click` から `example_click` に移す。`utm_source`・`utm_medium`・`utm_campaign` だけを、英小文字・数字・`-`・`_` に限って通す |
| COMPASS | `library_register_click`、`join_submit`、`contact_submit`、`interactive_demo_open` を `gtag('event')` で送る |

- 送信完了のイベントは、完了画面に切り替わったときだけ送る。
- **送らないもの**：入力した文字、フォームの内容、`utm_` 以外のquery。Cytellectの解析画面（`/workspace`）とCOMPASSの登録ページは、これまでどおり計測しない。
- 既存のイベント名は変えない（デモボタンの1件を除く）。過去の数字とつながるようにする。

### 6.3 セクションの測り方

画面の中央の線が入っているセクションを「いま読んでいる場所」とし、切り替わったときに、そこにいた時間を送る。どの高さのセクションでも同時に1つに決まり、最後に送ったセクションが「離れた場所」になる。

| ページ | 上からの順番（最後が終点） |
|---|---|
| JP `/` | `top` `expertise` `fragments` `products` `work` `credentials` `media` `story` `off-hours` `contact-cta` |
| EN `/en/` | `top` `expertise` `fragments` `statement` `work` `experience` `media` `off-hours` `contact` |
| Cytellect `/` | `top` `mission` `workflow` `reasons` `start` `download`（`mission` と `reasons` は `data-stage` で特定する） |
| COMPASS `/` ほか | `top` `vision` `experience` `technology` `resources` `community` `founder` `contact` のうち、そのページにあるもの |

順番は各repositoryの定数に置き、build後のHTMLに全部のidがあることをテストで確かめる。Cytellectの `start` と `download` の順は、実装時に描画後の画面で確かめる。

### 5.4 サイト間の引き継ぎ

3サイト間のリンクは、押した瞬間に `?_ym=<ym_sid>.<時刻>.<自分の端末か>` を足す。

1. 受け取った側は、時刻が2分以内なら同じ `ym_sid` を使い、同じ訪問として続ける。
2. 受け取ったらすぐURLから消す。共有されたURLで、別の人が同じ訪問にならないようにするため。
3. 形の違うものと、時間を過ぎたものは無視する。

yuto-matsui.comでは、既存の `LinkerUrlCleanup` と同じ方式で消し、余分なpage_viewを出さない。`_gl` の扱いは変えない。

### 5.5 自分の端末

管理画面のボタンから、3サイトを `?ym_self=1` で一度ずつ開く。以後、そのブラウザーではGA4が動かない。印はブラウザーごとなので、使うブラウザーの数だけ行う。Safariは7日間使わないと印を消すので、消えていれば押し直す。GA4の過去の数字からは正確に除けない。

## 6. 集計と保存（Apps ScriptとGoogleスプレッドシート）

### 6.1 定期実行

オーナーのGoogleアカウントで動く、計測専用のApps Scriptを1つ作る。COMPASSの通知用のscriptとは分ける。時刻は日本時間。

| いつ | 内容 |
|---|---|
| 30分ごと | いまの人数を見て、急増を判定する |
| 毎日05時台 | GitHub（閲覧・複製・スター）、Search Console（直近5日を取り直す）、サイトの更新を出来事に追加 |
| 毎日21時台 | BigQueryから、まだ取り込んでいない日の訪問を取り込む。前日の表がまだなければ翌日に回す |
| 毎日22時台 | 計測の点検の結果を確かめる（§8.3） |
| 月曜08時台 | 週のまとめを送る |

定期実行の合計は、個人のアカウントで[1日90分まで](https://developers.google.com/apps-script/guides/services/quotas)。1回を数秒から数十秒に収める。

### 6.2 スプレッドシートの表

| シート | 1行の単位 | 主な列 | 保存期間 |
|---|---|---|---|
| `visits` | 訪問 | 日付、サイトの並び、国、都道府県、端末、参照元、`utm_`、各サイトの段階、順路（時刻・ページ・セクション・押したもの） | 14か月 |
| `daily` | 日×サイト×国内外 | 人数、各段階の人数、離れたセクション、押されたリンク | 無期限 |
| `links` | 専用リンク | 名前、種類、行き先、番号、作成日、終了日 | 無期限 |
| `annotations` | 出来事 | 日付、種類、題名 | 無期限 |
| `github`、`search` | 日×repository／日×サイト×言葉 | 公式の数字 | 14か月 |
| `jobs` | 実行 | 名前、時刻、結果 | 90日 |

- 共有はしない。氏名、メール、問い合わせの内容、IPアドレスは入らない（GA4に渡していない）。
- 同じ日を取り込み直しても二重にならないよう、日付ごとに入れ替える。

### 6.3 訪問を作るSQL

1日分のイベントを、訪問ごとに時刻順に並べる。段階の判定と表への書き込みは、結果を受け取ったApps Scriptが行う。

```sql
WITH e AS (
  SELECT
    event_timestamp, event_name, user_pseudo_id, geo.country, geo.region, device.category,
    CASE device.web_info.hostname
      WHEN 'yuto-matsui.com' THEN 'yuto'
      WHEN 'cytellect.app' THEN 'cytellect'
      WHEN 'compass-official.pages.dev' THEN 'compass' END AS site,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'ym_sid') AS ym_sid,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'page_location') AS page,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'content_id') AS target,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'link_url') AS link_url,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'page_referrer') AS referrer,
    (SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'section_ms') AS section_ms,
    collected_traffic_source.manual_source AS utm_source,
    collected_traffic_source.manual_medium AS utm_medium,
    collected_traffic_source.manual_campaign_name AS utm_campaign
  FROM `<project>.analytics_<property>.events_*`
  WHERE _TABLE_SUFFIX = @day
)
SELECT
  ym_sid,
  ANY_VALUE(country) AS country, ANY_VALUE(region) AS region, ANY_VALUE(category) AS device,
  ARRAY_AGG(STRUCT(event_timestamp, site, user_pseudo_id, event_name, page, target, link_url,
                   referrer, section_ms, utm_source, utm_medium, utm_campaign)
            ORDER BY event_timestamp) AS steps
FROM e
WHERE site IS NOT NULL AND ym_sid IS NOT NULL
GROUP BY ym_sid;
```

1秒も見ていない、操作も1つもない訪問は「疑わしい」とし、人数から外して件数だけを出す。

## 7. 管理画面

### 7.1 入口の守り

- 場所は `https://yuto-matsui.com/en/admin/`。中身のない静的なページで、**誰が開いても数字は入っていない**。
- 「Googleでログイン」を押すと、オーナーのブラウザーがGoogleから直接数字を読む。読めるかどうかはGoogle側が判断する。GA4とスプレッドシートの権限を持たない人には何も返らない。
- 読み取りの許可は、GA4の閲覧（`analytics.readonly`）と、この画面が作ったファイルだけ（`drive.file`）に絞る。スプレッドシートは最初に管理画面から作り、Apps Scriptはそこへ書く。
- 許可の印（access token）は画面のメモリーだけに置き、保存しない。約1時間で切れ、もう一度押す。
- このページにはGA4を入れない。Googleのログイン以外のscriptを読まないCSPを付け、`noindex` にし、サイトマップにもリンクにも載せない。
- 参照元など外から入る文字は、文字としてだけ描く。

### 7.2 画面

| 画面 | 内容 | 数字の元 |
|---|---|---|
| 今日 | 3サイトの一覧（人数、閲覧、興味、成果）、押されたリンクの順位、直近30分の人数とページ。今日・7日・30日 | GA4の速報、`daily` |
| 訪問 | 訪問の一覧。開くと、入口 → ページ → セクションと滞在 → 押したもの、を時刻順に出す | `visits` |
| 流れ | yuto-matsui.com → Cytellect → デモ → Storeの人数と、間で離れた人数 | `visits` |
| 読まれた場所 | セクションごとに、着いた人の割合、平均の滞在、離れた人数 | `visits`、`daily` |
| 経路 | 経路ごとの人数・興味・成果。検索の言葉と「非公開の言葉」の合計 | `visits`、`search` |
| リンク | 専用リンクの作成・終了、QRコード、リンクごとの人数と成果 | `links`、`visits` |
| 推移 | 日・週・月のグラフに出来事を重ねる。今週と先週、今月と先月の差。GitHub | `daily`、`annotations`、`github` |
| 状態 | 取り込みの結果、最後に届いた行動、BigQueryの使用量、自分の端末の登録 | `jobs` |

- 期間の比較は、途中の週や月では**同じ曜日・同じ日まで**で比べる。
- グラフは自前のSVGで描く。スマートフォンの幅を先に作る。

### 7.3 経路の判定

上から順に当てはめる。

1. 専用リンク（`utm_campaign` が `links` の番号と一致）
2. その他の `utm_`
3. 参照元：検索、SNS、AI、記事、GitHub、自分の3サイト、その他
4. 直接（参照元なし）

### 7.4 専用リンク

- 名前・種類・行き先を入れると、`utm_` を付けた**行き先そのもののURL**とQRコードを作る。途中に転送のサーバーを挟まない。
- 印刷したQRは、計測が止まっていても必ず目的のページを開く。引き換えに、行き先はあとから変えられない。
- 行き先は3サイトのURLだけを許す。番号は使い回さない。

## 8. 知らせ

Apps Scriptからオーナー自身へのメールで送る。Contactの通知とは経路が別。

### 8.1 アクセスの急増

- 条件：1日の人数が**20人以上**で、かつ過去28日の中央値の**3倍以上**。直近30分の人数だけで超えた場合はすぐ送る。同じサイトは24時間に1通まで。
- 1通目は人数とページ。来た元・都道府県・その人たちの興味と成果は、GA4の集計が出てから2通目で送る。

### 8.2 週のまとめ

- 月曜の朝に、先週の人数・段階・経路を先々週と並べて送る。
- 「次に直すとよい場所」は規則で選ぶ。候補は、離れた人が最も多いセクション、押されていない主要ボタン、来た人は多いのに興味へ進まない経路。
- **根拠が20人未満の候補は出さない**。1つもなければ「人数が少なく、まだ判断できません」と書く。
- 最初は規則と定型文だけで作る。少ない人数の数字をAIに説明させると、偶然の増減に理由を付けてしまうため。

### 8.3 計測の停止

問い合わせなどは0件の週が普通なので、「途絶えた」だけでは故障と区別できない。毎日の点検で見分ける。

1. GitHub Actionsから本番の3サイトを開き、最後まで読み、主要なボタンを押す（移動は止める）。フォームは送信しない。
2. Googleへの通信は**すべて手元で止め**、「送ろうとしたイベント」だけを数える。GA4には1件も届かないので、数字を汚さない。AGENTS.mdの「解析送信を行わない」も守られる。
3. 決めた一覧のイベントがそろわなければ、失敗として記録する。
4. Apps ScriptがGitHubから結果を読み、失敗、または2日以上動いていなければメールで知らせる。公開repositoryの定期実行は[60日動きがないと止まる](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)ため、点検そのものの停止も見る。
5. GA4に届いているかは、別に見る。3サイトとも24時間 `page_view` が0件なら知らせる。

フォームの送信完了は本番で試せない。CIの模擬送信で守り、「状態」画面に最後に記録された日を出す。

## 9. GitHubとSearch Console

- GitHubの閲覧数と複製数は[直近14日分しか取れない](https://docs.github.com/en/rest/metrics/traffic)。早く始めるほど残る。対象は `cytellect`、`yuto-matsui-site`、`compass`、`compass-interactive`、`devfest2026-t167`（Topos）。
- fine-grained tokenに、対象repositoryの `Administration: Read` と `Actions: Read` だけを付け、Apps Scriptの設定値に置く。
- サイトの更新は、mainの履歴から `feat` と `content` のcommitを拾って出来事に足す。
- Search Consoleは、Apps Scriptがオーナーの権限で読む。

## 10. プライバシー

[GA4の規約](https://support.google.com/analytics/answer/7124332?hl=en)は、計測していることとcookieの利用をプライバシーポリシーで示すよう求めている。いま3サイトのソースに、サイトの計測についての説明は見つからない。計測を増やす**前に**、説明を出す。

- `https://yuto-matsui.com/en/privacy/` に、日本語と英語の1ページを作る。CytellectとCOMPASSからはリンクする。
- 書くこと：集めるもの、集めないもの、GA4・BigQuery・スプレッドシートを使うこと、3サイトをつないで見ること、保存期間、問い合わせを送ったという事実（内容は含まない）を記録すること、止め方。
- 「計測を止める」ボタンを置く（サイトごと）。
- Cytellectの `docs/security.md` には「サイト間で利用者をつながない」「queryを送らない」という趣旨の記述がある。この設計はそれを変えるので、同じPRで書き換える。既存の `/privacy` ページも直す。
- 文面はオーナーが確定する。電気通信事業法や個人情報保護法に当たるかどうかは、この設計では判断していない。

## 11. 進め方

### 段階0：連携だけ先に（オーナーの操作）

- [ ] Google Cloudのprojectを作る。**課金アカウントは付けない**
- [ ] GA4の管理画面でBigQueryにリンクする（毎日の書き出し、`asia-northeast1`）
- [ ] GA4の「拡張計測機能」「クロスドメイン測定」「Googleシグナル」の現在の設定を控える

### 段階1：計測を直す

| PR | repository | 内容 | 区分 |
|---|---|---|---|
| 1-1 | yuto-matsui-site | `/en/privacy/` のページ | T2 |
| 1-2 | yuto-matsui-site | §5のイベント、訪問の印、自分の端末、Cytellectのリンク先 | T3 |
| 1-3 | compass | 登録ボタンの送り方、送信完了、自動アクセスとPreviewの除外、§5 | COMPASSの規則 |
| 1-4 | cytellect | デモボタンの名前、`utm_`、自動アクセスの除外、§5、`docs/security.md` | Cytellectの規則 |

完了の条件：3サイトの各イベントが、Googleへの通信を止めたテストで1回ずつ出る。§2.1の確かめ方をすべて満たす。本番の受信は、オーナーがGA4のリアルタイム画面で確かめる。

### 段階2：集計と毎日見る画面

| PR | 内容 | 区分 |
|---|---|---|
| 2-1 | 管理画面の枠、Googleログイン、スプレッドシートの作成 | T2 |
| 2-2 | Apps Script：BigQueryとGitHubの取り込み（元のデータが消えるので先に動かす） | T3 |
| 2-3 | 今日・訪問・状態の画面 | T2 |

BigQueryの表は60日で消えるので、段階0の連携から60日以内に2-2を動かす。

完了の条件：
- yuto-matsui.com → Cytellect → デモ → Storeと進む操作が、翌日、訪問1件に順番どおり並ぶ。
- 権限のないGoogleアカウントでログインしても、数字が1つも出ない。
- 管理画面を開いても、`/api/contact` 以外でFunctionsの件数が増えない。
- オーナーが1週間見て、画面の人数に納得する。

### 段階3：発信の効果と知らせ

流れ・読まれた場所・経路・リンク・推移の画面、急増と計測の停止の知らせ。

### 段階4：検索と週のまとめ

Search Console、週のまとめ。完了の条件：合計が、同じ期間の公式画面と一致する。

### 復元手順

| 起きたこと | 戻し方 |
|---|---|
| サイト側の記録の不具合 | 該当のPRをrevertする |
| 管理画面の不具合 | ページを外すPRを出す。サイトとContactには影響しない |
| 権限の漏れの疑い | Googleアカウントの画面でこのアプリの許可を取り消し、GitHubのtokenを無効にする |
| 集計の誤り | 60日以内ならBigQueryから作り直す |
| 専用リンク | 行き先のURLそのものなので、何を止めても影響はない |

## 12. オーナーに決めていただくこと

返事がなければ推奨案で進める。

| # | 決めること | 推奨 | 期限 |
|---|---|---|---|
| 1 | 「追跡しない」設定の人を、3サイトとも計測から外すか（いまはCytellectだけ） | 外す。人数は少し減る | 段階1 |
| 2 | 訪問ごとの記録の保存期間 | 14か月 | 段階2 |

オーナーにしかできない操作：段階0の一式、Googleログイン用の設定（OAuthクライアント）、Apps Scriptの作成と承認、GitHubのtokenの作成。Cloudflareの操作はない。

## 13. まだ確かめていないこと

| 項目 | 確かめ方 | 外れた場合 |
|---|---|---|
| Apps Scriptから、課金なしのBigQueryを読めるか | 段階0の直後に、最小のscriptで1回試す | 管理画面のブラウザーから直接読んで保存する。取り込みは画面を開いたときになる |
| 自分用のアプリのままで、Googleログインの警告や7日ごとの再承認がどう出るか | 段階2-1の最初に試す | 週に1回、承認を押し直す |
| GA4が、少人数の数字を伏せる設定になっていないか | 段階0で「Googleシグナル」を確かめる | 確定値はBigQueryなので影響しない。速報だけ欠ける |
| 「いま見ている人」のAPIで、ページ名から3サイトを見分けられるか | 段階2-1で試す | サイトを表す印を1つ足す |
| `ym_sid` が、GA4の自動のイベントにも付くか | 段階1のあと、BigQueryで割合を見る | イベントごとに付ける |
| §6.3のSQL | 書き出しが始まったら、公式画面の数字と比べる | 実際の列に合わせて直す |
| 本番サイトとGA4の現在の状態 | 段階1の前に確かめる。この設計はソースと過去の記録に基づく | 差分をこの文書に反映する |

Microsoft Storeの数字を再開するときは、シートと1日1回の取り込みを足す。ほかの部分は変えなくてよい。
