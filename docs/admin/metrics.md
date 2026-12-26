# アクセス計測の管理画面

`https://yuto-matsui.com/admin/` で、yuto-matsui.com、Cytellect、COMPASSの計測を、GA4を開かずに見る画面。2026-12-26、オーナーの指示により追加した。

## 1. 構成

```text
ブラウザー → Cloudflare Access（本人だけ）→ /admin/（静的なHTML。数字は含まない）
           → GET /admin/api/metrics（Pages Function）
               1. Accessの署名を検証する ──失敗──▶ 403。数字は返さない
               2. サービスアカウントの鍵で、GA4の閲覧tokenを得る
               3. GA4 Data APIで、項目ごとの人数を集計する
               4. D1（CONTACT_DB）から、受け付けた問い合わせの件数だけを数える
```

- **署名の検証**：Accessは `yuto-matsui.com` にだけ効き、`*.pages.dev` には効かない。このため、Functionが `Cf-Access-Jwt-Assertion` の署名・発行元・対象・期限を毎回確かめる。設定がないときは、誰にも数字を返さない。
- **保存**：数字は保存しない。開くたびにGA4から読む。画面の中で切り替えた条件だけ、開いている間は覚えておく。
- **計測しない**：管理画面ではGA4を動かさない。
- **Preview**：GA4につながらないので、見本の数字を「見本」と表示して出す。本番のbuildには見本を含めない。

## 2. 数字の決め方

項目の一覧と条件は [`src/admin/metrics.ts`](../../src/admin/metrics.ts) が正本。項目を足すときは、ここに1行足す。

- **人数**：GA4の `totalUsers`。項目ごとに重複を除いた人数を取り、足し算はしない。CytellectはGA4の `user_engagement` が記録されないため、`activeUsers` は使わない。
- **期間**：昨日までの28日または90日と、その直前の同じ長さ。今日の分はGA4の集計が終わっていないので含めない。
- **国内**：GA4の `country` が Japan。海外からの自動アクセスとみられる閲覧が多いので、国内を標準にする。
- **Cytellectのデモ**：「開いた」は `/demo` の閲覧、「操作した」は `/demo` での `demo_step_click`。LPからデモを開くボタンも同じイベント名を送るが、ページのパスが `/` なので混ざらない。
- **2026-12-26から記録する項目**：問い合わせと参加登録の送信、COMPASSの登録ボタン、CytellectのLPの90%到達。それより前は0ではなく「未計測」として扱い、前の期間と比べない。
- **2026-12-26以前**：オーナー自身と自動操作のアクセスが含まれる。

## 3. 記録が途絶えたことの知らせ

- 国内の閲覧が、yuto-matsui.comで3日、Cytellectで7日、COMPASSで14日なければ知らせる。2026-11-28〜12-25で最も長かった空白（0日、2日、7日）を上回る日数にしている。
- yuto-matsui.comの問い合わせは、D1の受付件数とGA4の件数を並べて出す。受付があるのにGA4が0件なら知らせる。計測から外したブラウザーや、広告ブロックを使う人からの送信でも起こる。
- ほかの項目は件数が少なく、「止まった」と「誰も押していない」を区別できない。最後の記録の日付を見て判断する。

## 4. 設定の手順

値はrepo、PR、chatに書かない。Pagesの環境変数は**ダッシュボードで**加える。APIで変えると、送らなかったsecretが消える事例がある（[問い合わせ履歴](../contact/inquiry-history.md) の6節）。

### 手順1　GA4を読むためのサービスアカウント（Google Cloud）

1. [Google Cloud](https://console.cloud.google.com/) でプロジェクトを1つ選ぶか作り、「Google Analytics Data API」を有効にする。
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

画面に、直す場所が文で出る。`/admin/api/metrics` の応答の `code` との対応は次のとおり。

| `code` | 原因 |
|---|---|
| `signed_out` | Accessを通っていない、または期限切れ |
| `access_configuration` | `ADMIN_ACCESS_TEAM_DOMAIN` か `ADMIN_ACCESS_AUD` がない、または形が違う |
| `ga4_configuration` | `GA4_SERVICE_ACCOUNT` がない、JSONではない、または鍵が無効 |
| `ga4_disabled` | Google Analytics Data APIが有効になっていない |
| `ga4_permission` | サービスアカウントがGA4の閲覧者になっていない |
| `ga4_busy` | GA4の利用枠を使い切った |
| `ga4` | そのほかのGA4の失敗。Functionのlog（`event: admin_metrics`）の `detail` を見る |

logには、token、鍵、メールアドレスを出さない。

## 6. 切り戻し

このPRをrevertすると、管理画面とFunctionがなくなる。計測と問い合わせの受付には影響しない。Accessのアプリケーション、Pagesの3つの値、サービスアカウントは残っていても公開サイトに影響しないが、使わないなら、鍵から順に削除する。
