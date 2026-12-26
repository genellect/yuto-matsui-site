# GA4 linkerのURL整理

移植・文言抽出とは別の、オーナーから指示された不具合修正。
従来はJPだけがlazyOnloadで `_gl` を削除し、ENには処理がなかった。またENリンクが本番の絶対URLだったためPreviewから本番へ移動していた。

両言語のheadで共通処理を読み込み、既存の `gtag('config', 'G-EHKJ8B8N0Y')` の後に `client_id` と `session_id` の取得を待つ。受け取り後にだけ `_gl` を削除する。GA4のID、config、クロスドメイン設定、外部リンクの装飾は変更しない。

ページ内リンク、同じhashの再クリック、hashchange、戻る・進む、pageshowでも処理する。消すのはqueryの `_gl` だけで、他のqueryの文字列表現、hash、history.state、履歴件数を保持する。Googleタグがhistoryを監視する前のreplaceStateを使い、URL整理だけによる追加page_viewを発生させない。言語リンクは `/` と `/en/` に統一し、Preview内に留める。canonical/OGの本番URLは保持する。

受信linkerをGA4より先に捨てないため、タグがブロックされた場合やIDを取得できない場合は削除しない。タグ読み込み前の受信URLを最初から消す実装にはしていない。

## 計測の対象

GA4は `src/shared/analytics/PortfolioAnalytics.tsx` が起動する。次のどれかに当たるときは、Googleタグを実行せず、何も送信しない。`public/_headers` の先読みはファイルを取得するだけで、タグは実行しない。

- `navigator.webdriver` がtrue（PlaywrightなどのE2E、自動操作のブラウザー）
- hostnameが `yuto-matsui.com` 以外（Cloudflare Preview、local）

- オーナーが計測から外したブラウザー。`https://yuto-matsui.com/?measure=off` を一度開くと、localStorageの `measure` に `off` を保存し、結果を画面に出す。戻すときは `?measure=on` を開く。Cytellect・COMPASSとは保存場所が別なので、サイトごと、ブラウザーごとに開く。Safariはしばらく使わないサイトの保存を消すことがあり、その場合は開き直す。

GA4を起動しない環境では、上の仕様どおり `_gl` は削除しない。`navigator.webdriver` を隠す外部の巡回は対象外。

## 送るイベント

このサイトのコードから送るイベントは `contact_submit` だけ。問い合わせの受付が完了したとき（`/api/contact` が `ok: true` を返したとき）に、`src/shared/analytics/track-event.ts` から引数なしで送る。種類、本文、連絡先は送らない。honeypotに値がある送信は数えない。

ページの閲覧、90%までのスクロール、外部リンクのクリックは、GA4の拡張計測が自動で記録する。

## 検証

- `tests/e2e/analytics-scope.spec.ts`: 自動操作のブラウザーとPreviewではGoogleタグを実行せず、本番の訪問者では1回だけ実行すること。計測から外す設定と戻す設定。
- `tests/e2e/contact.spec.ts`: `contact_submit` を、受付が完了したときだけ、引数なしで1回送ること。
- `tests/e2e/linker-url.spec.ts`: 読み込み遅延、取得失敗、query/hash/history保持、JP↔EN、PC/スマートフォンのページ内リンク、同一hash再クリック。
- `node scripts/verify-live-linker.mjs`: 実際のGoogleタグを読み込み、COMPASS→EN→JP→ENを検証。サイト自体はPlaywright内のfixtureで配信し、GA4への収集requestは全件遮断する。修正前後とも4 page_view、同じclient/sessionを維持。修正前ENは `_gl` が残り、修正後は消える。実際のGA4管理画面への受信は検証しない。
- 基準buildとの比較例: `SITE_BUILD_ROOT=/path/to/baseline/out EXPECT_LINKER_CLEANUP=persist ANALYTICS_REPORT=comparison-results/analytics-before.json node scripts/verify-live-linker.mjs`。

参照: [Google cross-domain measurement](https://developers.google.com/tag-platform/devguides/cross-domain)、[gtag get](https://developers.google.com/tag-platform/gtagjs/reference)、[GA4 cross-domain setup](https://support.google.com/analytics/answer/10071811)。
