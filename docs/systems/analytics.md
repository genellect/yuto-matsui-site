# 計測

GA4で3サイト（yuto-matsui.com、Cytellect、COMPASS）の利用を記録し、オーナーは `/admin/` でまとめて見る。測定IDは `src/site.ts`、画面の項目と集計の条件は `src/admin/metrics.ts` が正本。

## 約束

- 個人を特定できる情報、フォームの内容、入力の途中経過を送らない。
- テスト、Preview、オーナー自身のアクセスを数えない。
- GA4の鍵をブラウザーに渡さない。`/admin/` の画面にも、数字を埋め込まない。

## 記録するもの

GA4は `src/shared/analytics/PortfolioAnalytics.tsx` が起動する。次のときは、タグを実行しない。

- 自動操作のブラウザー（`navigator.webdriver`）
- hostnameが `yuto-matsui.com` 以外
- `https://yuto-matsui.com/?measure=off` を開いて、計測から外したブラウザー（`?measure=on` で戻す）。設定はサイトとブラウザーごと

| イベント | 送るとき | 引数 |
|---|---|---|
| `contact_submit` | `/api/contact` が受付完了を返したとき。自動投稿とみなした送信は除く | なし |
| ページの閲覧、90%のスクロール、外部リンク | GA4の拡張計測が自動で記録する | GA4の標準 |

### イベントを足すとき

1. 「この数字で何を決めるか」を言えるものだけを足す。
2. `src/shared/analytics/track-event.ts` の型に名前を加え、この表に書く。名前は `対象_動作` の形にする。
3. 送る場合と送らない場合をE2Eで確かめる。
4. `/admin/` に出すなら、`src/admin/metrics.ts` に1項目加える。記録を始める前の期間は、0ではなく「未計測」とする。

解析の設定を変えるのはT3。

## サイトをまたぐ計測

COMPASSとの間は、GA4がURLに付ける `_gl` で同じ訪問としてつなぐ。`LinkerUrlCleanup` は、GA4が `client_id` と `session_id` を受け取ったあとで、URLから `_gl` だけを消す。

- 受け取る前には消さない。タグが止められたときは残す。
- ほかのquery、hash、履歴は変えない。URLの整理で閲覧数を増やさない。

## 管理画面

```text
/admin/（静的なHTML。数字は含まない）
  1. Googleでログイン ── 本人確認だけ。GA4の権限は求めない
  2. /admin/api（Pages Function）── オーナーなら30日有効なcookieを渡す
  3. 画面 ──▶ /admin/api ──▶ GA4 Data API（サービスアカウント、閲覧専用）
  4. 画面で、1日・7日・30日・90日・全期間を集計する
```

- 入れるのは `ADMIN_EMAIL` のGoogleアカウント1つだけ。Functionは、決まったプロパティの読み取りしか取り次がない。
- cookieは `__Secure-admin`（HttpOnly、Secure、SameSite=Strict、`/admin` だけ）。`ADMIN_EMAIL` か `GA4_SERVICE_ACCOUNT` を替えると、すべてのログインが無効になる。
- 前回の数字をlocalStorageに残し、次に開いたときに先に出す。ログアウトか期限切れで消す。
- Previewでは、「見本データ」と表示して見本の数字を出す。本番のbuildには含めない。

### 数字の読み方

- **人数**は `totalUsers`。期間ごとにGA4へ数えさせるので、日別の合計とは一致しない。
- **期間**は昨日まで。前期は、直前の同じ長さ。
- **国内**が標準。海外からの自動アクセスとみられる閲覧が多いため。
- **足してよいのは、hostの違う行だけ。** ページやリンクの違う行には、同じ人が重なる。
- **Cytellectのデモ**は、`/demo` の閲覧を「開いた」、`/demo` での `demo_step_click` を「操作した」とする。
- 2026-12-26より前は、オーナーと自動操作のアクセスを含む。
- 国内の閲覧が、yuto-matsui.comで3日、Cytellectで7日、COMPASSで14日ないと、記録が途絶えたことを画面に出す。

### 設定

Pagesの本番のsecretに、次の2つを置く。鍵の中身は、chat、PR、文書に貼らない。

| 名前 | 内容 |
|---|---|
| `ADMIN_EMAIL` | ログインに使うGoogleアカウント |
| `GA4_SERVICE_ACCOUNT` | サービスアカウントの鍵（JSON全体） |

鍵を作り直す手順：

1. Google Cloudのプロジェクト `yuto-matsui-site` → IAM → サービスアカウント → 鍵 → 新しい鍵（JSON）。
2. サービスアカウントが、GA4のプロパティで「閲覧者」になっていることを確かめる。
3. Cloudflare Pagesの本番のsecretを差し替え、deployし直す。
4. `/admin/` で数字が出ることを確かめ、古い鍵と手元のfileを消す。

### うまく出ないとき

| 画面 | 直し方 |
|---|---|
| サーバーの設定が未登録 | 表示された名前のsecretを登録し、deployし直す |
| ログインの失敗 | もう一度ログインする。続くときは、端末の時刻を確かめる |
| 許可されていないアカウント | `ADMIN_EMAIL` のアカウントで入る |
| GA4の鍵が無効 | 鍵を作り直す |
| GA4の閲覧権限なし | GA4で、サービスアカウントに閲覧者を付ける |
| Google Analytics Data API が無効 | Google Cloudで有効にする |
| GA4の利用上限 | 1時間ほど待つ |
| GA4の取得エラー | 時間をおいて更新する。続くときは、表示された理由を調べる |
| 接続エラー | 通信を確かめる。`accounts.google.com` と出るときは、広告ブロックを確かめる |

## テスト

- `node --test tests/admin-metrics.test.ts tests/admin-function.test.ts`：集計、本人確認、取り次ぎの範囲。
- `tests/e2e/analytics-scope.spec.ts`：タグを動かす条件と、計測から外す設定。
- `tests/e2e/linker-url.spec.ts`：`_gl` の整理と、履歴の保持。
- `tests/e2e/admin.spec.ts`：管理画面。
- `node scripts/verify-live-linker.mjs`：実際のGoogleタグでの受け渡し。収集の送信は止める。
