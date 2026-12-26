# アクセス計測の管理画面

`https://yuto-matsui.com/admin/` で、yuto-matsui.com、Cytellect、COMPASSの計測を、GA4を開かずに見る画面。2026-12-26、オーナーの指示により追加した。

数字の元は、3サイトがいま使っているGA4（測定ID `G-EHKJ8B8N0Y`、プロパティID `543532575`）そのもの。GA4のアカウント、プロパティ、タグは新しく作らない。4節のサービスアカウントは、サーバーがこのGA4を読むための鍵で、GA4のアカウントではない。

## 1. 構成

```text
ブラウザー → Cloudflare Access（本人だけ）→ /admin/（静的なHTML。数字は含まない）
           → GET /admin/api/metrics（Pages Function）
               1. Accessの署名を検証する ──失敗──▶ 403。数字は返さない
               2. サービスアカウントの鍵で、GA4の閲覧tokenを得る
               3. GA4 Data APIで、5つの期間の人数と属性、日別の人数をまとめて集計する
               4. D1（CONTACT_DB）から、受け付けた問い合わせの件数だけを数える
```

- **署名の検証**：Accessは `yuto-matsui.com` にだけ効き、`*.pages.dev` には効かない。このため、Functionが `Cf-Access-Jwt-Assertion` の署名・発行元・対象・期限を毎回確かめる。設定がないときは、誰にも数字を返さない。
- **切り替え**：1回の応答に、1日・7日・30日・90日・全期間をすべて含める。期間の切り替えに通信はしない。「国内」のあとに「全世界」も続けて読んでおく。
- **保存**：サーバーには保存しない。開いたブラウザーのlocalStorage（`admin-metrics-2-jp`・`-all`）に前回の応答を残し、次に開いたときは、それを先に出してから更新する。ログインが切れたら消す。個人の情報は含まない。
- **計測しない**：管理画面ではGA4を動かさない。
- **Preview**：GA4につながらないので、見本の数字を「見本」と表示して出す。本番のbuildには見本を含めない。

## 2. 数字の決め方

項目の一覧と条件は [`src/admin/metrics.ts`](../../src/admin/metrics.ts) が正本。項目を足すときは、ここに1行足す。

- **人数**：GA4の `totalUsers`。同じ人を二重に数えないよう、期間ごとにGA4に集計させる。日別の人数を足しても、期間の人数にはならない。CytellectはGA4の `user_engagement` が記録されないため、`activeUsers` は使わない。
- **足してよいもの**：ホストの違う行だけは足す。GA4はホストごとのcookieで人を見分けるので、ホストをまたいで同じ人が重なることはない（Cytellectの旧アドレス分）。ページやリンクの違う行は足さず、GA4に数えさせる。
- **期間**：昨日まで。「1日」は昨日。今日の分はGA4の集計が終わっていないので含めない。前期は、直前の同じ長さ。「全期間」は最初の記録から昨日までで、前期はない。
- **属性**：閲覧者の地域、流入元、端末、新規・再訪、言語を、多い順に5つまで出す。期間と対象は人数と同じ。同じ人が2つの値に入ることがある。GA4が値を持たない分（`(not set)`）は出さない。「全世界」のときは、地域の代わりに国を出す。年齢と性別は、2026-11-28〜12-25の904人のうち893人が不明だったので出さない。
- **国内**：GA4の `country` が Japan。海外からの自動アクセスとみられる閲覧が多いので、国内を標準にする。
- **Cytellectのデモ**：「開いた」は `/demo` の閲覧、「操作した」は `/demo` での `demo_step_click`。LPからデモを開くボタンも同じイベント名を送るが、ページのパスが `/` なので混ざらない。
- **2026-12-26から記録する項目**：問い合わせと参加登録の送信、COMPASSの登録ボタン、CytellectのLPの90%到達。それより前は0ではなく「未計測」として扱い、前の期間と比べない。
- **2026-12-26以前**：オーナー自身と自動操作のアクセスが含まれる。
- **割合と合計**：同じ人が複数の操作をすると、それぞれに数える。足しても閲覧者数にはならない。
- **日別のグラフ**：選んだ期間の1日ごとの人数。31日までは棒、それより長いと面で描く。高さは項目ごとの最大に合わせ、最大が5人未満の項目は、いっぱいの高さを5人とする。
- **最終記録**：期間によらず、最後に記録のあった日。途絶えの知らせ（3節）は、対象の切り替えによらず国内で判断する。
- **自分の除外**：画面には置かない。方法は [計測の対象](../analytics-url.md#計測の対象)。

## 3. 記録が途絶えたことの知らせ

- 国内の閲覧が、yuto-matsui.comで3日、Cytellectで7日、COMPASSで14日なければ知らせる。2026-11-28〜12-25で最も長かった空白（0日、2日、7日）を上回る日数にしている。
- yuto-matsui.comの問い合わせは、D1の受付件数とGA4の件数を並べて出す。受付があるのにGA4が0件なら知らせる。計測から外したブラウザーや、広告ブロックを使う人からの送信でも起こる。
- ほかの項目は件数が少なく、「止まった」と「誰も押していない」を区別できない。最後の記録の日付を見て判断する。

## 4. 設定の手順

値はrepo、PR、chatに書かない。Pagesの環境変数は**ダッシュボードで**加える。APIで変えると、送らなかったsecretが消える事例がある（[問い合わせ履歴](../contact/inquiry-history.md) の6節）。

### 手順1　GA4を読むためのサービスアカウント（Google Cloud）

1. [Google Cloud](https://console.cloud.google.com/) で、いまあるプロジェクトを1つ選び（なければ作り）、「Google Analytics Data API」を有効にする。
2. 「IAMと管理」→「サービスアカウント」で、アカウントを1つ作る。Google Cloud側のロールは付けない。
3. 作ったアカウントの「キー」→「新しい鍵を作成」→「JSON」。ファイルが1つ保存される。
4. GA4の「管理」→「プロパティのアクセス管理」で、そのサービスアカウントのメールアドレスを**閲覧者**として加える。

### 手順2　本人だけが開けるようにする（Cloudflare Access）

1. Cloudflareの「Zero Trust」を開く。初めてなら、チーム名を決めて無料プランを選ぶ。
2. 「Access」→「Applications」で、「Self-hosted」のアプリケーションを作る。ドメインは `yuto-matsui.com`、パスは `admin`。
3. ポリシーを1つ付ける。Actionは「Allow」、条件は「Emails」で、自分のメールアドレスだけを入れる。
4. 作ったアプリケーションの **Application Audience (AUD) Tag** を控える。

パスを空にすると、公開サイト全体にログインが必要になる。必ず `admin` を入れる。

### 手順3　Pagesに登録する

Pages `yuto-matsui-site` →「Settings」→「Variables and Secrets」の **Production** に、次の3つを加える。Previewには加えない。

| 名前 | 種類 | 値 |
|---|---|---|
| `ADMIN_ACCESS_TEAM_DOMAIN` | Text | `<チーム名>.cloudflareaccess.com` |
| `ADMIN_ACCESS_AUD` | Text | 手順2のAUD Tag（64文字） |
| `GA4_SERVICE_ACCOUNT` | Secret | 手順1のJSONファイルの中身すべて |

加えたあと、最新のProductionのdeploymentを「Retry deployment」で作り直すと有効になる。登録が済んだら、手元のJSONファイルは削除する。

### 手順4　確かめる

1. ログインしていないブラウザーで `https://yuto-matsui.com/admin/` を開き、Cloudflareのログイン画面が出る。`https://yuto-matsui.com/` は、ログインなしで開ける。
2. 自分のメールアドレスでログインし、3サイトの数字が出る。
3. `https://yuto-matsui-site.pages.dev/admin/api/metrics` を開くと、`{"code":"signed_out"}` が返る。

## 5. うまく出ないとき

画面の表示と、`/admin/api/metrics` の応答の `code`、直し方の対応。

| 画面 | `code` | 直し方 |
|---|---|---|
| ログインの期限切れ | `signed_out` | 再ログインする |
| Cloudflare Access 未設定 | `access_configuration` | `ADMIN_ACCESS_TEAM_DOMAIN` と `ADMIN_ACCESS_AUD` を確かめる（手順2・3） |
| GA4の鍵が未登録、または無効 | `ga4_configuration` | `GA4_SERVICE_ACCOUNT` に、JSONファイルの中身がすべて入っているか確かめる（手順1・3） |
| Google Analytics Data API が無効 | `ga4_disabled` | Google Cloudで有効にする（手順1） |
| GA4の閲覧権限なし | `ga4_permission` | サービスアカウントをGA4の閲覧者に加える（手順1） |
| GA4の利用上限 | `ga4_busy` | 1時間ほど待つ |
| GA4の取得エラー | `ga4` | Functionのlog（`event: admin_metrics`）の `detail` を見る |
| 接続エラー | なし | 通信を確かめて再読み込みする |

logには、token、鍵、メールアドレスを出さない。

## 6. 切り戻し

このPRをrevertすると、管理画面とFunctionがなくなる。計測と問い合わせの受付には影響しない。Accessのアプリケーション、Pagesの3つの値、サービスアカウントは残っていても公開サイトに影響しないが、使わないなら、鍵から順に削除する。
