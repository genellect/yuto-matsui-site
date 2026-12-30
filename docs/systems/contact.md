# お問い合わせ

`/contact/`のフォームと、問い合わせAPIの仕様です。

| | 実装 |
|---|---|
| フォーム | `src/contact/ContactForm.tsx` |
| API | `functions/api/contact.ts` |
| 入力検証 | `src/contact/schema.ts` |
| データベース | `migrations/` |

## 目次

- [設計方針](#設計方針)
- [処理の流れ](#処理の流れ)
- [APIリファレンス](#apiリファレンス)
- [データモデル](#データモデル)
- [環境変数](#環境変数)
- [運用](#運用)
- [トラブルシューティング](#トラブルシューティング)
- [テスト](#テスト)

## 設計方針

- 問い合わせをD1に保存できた場合にのみ、受付完了を返します。メール通知の失敗は、受付の結果に影響しません。
- ボットと判定した送信も破棄せず、`spam`として保存します。
- 個人情報はD1と通知メールにのみ保存し、ログや計測データには出力しません。
- 画面には、COMPASSへの案内を表示しません。

## 処理の流れ

1. リクエストのメソッド、Content-Type、設定、Origin、サイズ、入力内容を検証します。
2. Turnstileのトークンを検証します。
3. 問い合わせをD1に保存します。
4. `200`を返します。
5. レスポンスの返却後に通知メールを送信し、結果を同じ行に記録します。

## APIリファレンス

### `POST /api/contact`

#### リクエスト

| フィールド | 必須 | 説明 |
|---|---|---|
| `topic` | ○ | `work`（お仕事のご依頼）または`student`（学生からの相談） |
| `affiliation` | ○ | 会社名・所属、または大学名。50文字以内 |
| `grade` | `student`のみ | 学年 |
| `name` | ○ | 氏名。50文字以内 |
| `email` | ○ | 返信先。254文字以内 |
| `details` | ○ | 本文。1,000文字以内 |
| `requestId` | ○ | 送信ごとに生成するUUID。重複の検出に使用 |
| `turnstileToken` | ○ | Turnstileのトークン |
| `website` | ○ | ハニーポット。通常は空文字 |

すべてのフィールドを文字列で送信します。`topic`が`work`の場合、`grade`は空文字とします。未定義のフィールドを含むリクエストは拒否します。リクエストの上限は16KiBです。

#### レスポンス

| ステータス | `code` | 原因 |
|---|---|---|
| `200` | — | 受付完了 |
| `400` | `json`、`body` | リクエストの形式が不正 |
| `403` | `origin` | 許可されていないOrigin |
| `405` | — | `POST`以外のメソッド |
| `413` | `body_too_large` | サイズの超過 |
| `415` | `content_type` | JSON以外のContent-Type |
| `422` | `validation` | 入力内容の誤り。`fieldErrors`に詳細を格納 |
| `422` | `turnstile` | Turnstileの検証に失敗 |
| `503` | `configuration` | 環境変数またはバインディングの不足 |
| `503` | `storage` | D1への保存に失敗 |

`/api/contact`には、WAFのレート制限を設定しています。

## データモデル

テーブル定義は[`migrations/0001_contact_inquiries.sql`](../../migrations/0001_contact_inquiries.sql)を参照してください。

| `disposition` | `notify_status` | 状態 |
|---|---|---|
| `accepted` | `sent` | 受付、通知ともに成功 |
| `accepted` | `failed` | 受付は成功、通知は失敗。原因を`notify_detail`に記録 |
| `accepted` | `pending` | 通知の処理中、または結果の記録に失敗 |
| `accepted` | `skipped` | プレビュー環境での受付 |
| `spam` | `skipped` | ボットと判定 |

- 同じ`requestId`のリクエストは1件として扱い、通知は1回だけ送信します。
- エラー後に再送信した場合は新しい`requestId`になるため、同じ内容が重複することがあります。
- IPアドレス、User-Agent、Turnstileのトークンは保存しません。
- 保存期間は無期限です。

## 環境変数

| 名前 | 種類 | 本番 | プレビュー |
|---|---|---|---|
| `CONTACT_DB` | D1バインディング | `yuto-matsui-contact` | `yuto-matsui-contact-preview` |
| `CONTACT_MODE` | 変数 | `send` | `mock`（保存のみ） |
| `CONTACT_ALLOWED_HOST` | 変数 | `yuto-matsui.com` | — |
| `CONTACT_ACCOUNT_ID` | 変数 | 設定済み | — |
| `CONTACT_FROM`、`CONTACT_TO` | 変数 | 設定済み | — |
| `CONTACT_EMAIL_API_TOKEN` | シークレット | 設定済み | — |
| `CONTACT_TURNSTILE_SECRET_KEY` | シークレット | 本番用キー | テスト用キー |
| `NEXT_PUBLIC_CONTACT_TURNSTILE_SITE_KEY` | ビルド変数 | 本番用キー | テスト用キー |

> [!IMPORTANT]
> `CONTACT_DB`が設定されていない環境では、APIが`503`を返します。バインディングを追加してから、コードをデプロイしてください。

`CONTACT_TO`には、Email Routingで確認済みのアドレスを指定します。本番ビルドは、Turnstileの本番用キーが未設定の場合に失敗します。

## 運用

### 問い合わせの確認

Cloudflareダッシュボードの**D1** > **yuto-matsui-contact** > **Console**で、次のSQLを実行します。

```sql
SELECT received_at, topic, name, email, affiliation, grade, details, notify_status
FROM inquiries
WHERE disposition = 'accepted'
ORDER BY received_at DESC
LIMIT 50;
```

### 通知失敗の確認

> [!WARNING]
> 通知の失敗を知らせる仕組みはありません。次のSQLを定期的に実行してください。

```sql
SELECT received_at, name, email, notify_status, notify_detail
FROM inquiries
WHERE disposition = 'accepted' AND notify_status <> 'sent'
ORDER BY received_at DESC;
```

### 誤判定の確認

```sql
SELECT received_at, name, email, details
FROM inquiries
WHERE disposition = 'spam'
ORDER BY received_at DESC
LIMIT 50;
```

## トラブルシューティング

調査の前に、[本番環境の設定](delivery.md#設定の確認)を確認します。

### 疎通確認

次のリクエストは、問い合わせの保存やメールの送信を行いません。

```sh
curl -i -X POST https://yuto-matsui.com/api/contact \
  -H 'Origin: https://yuto-matsui.com' \
  -H 'Content-Type: application/json' \
  -d '{}'
```

| 応答 | 状態 |
|---|---|
| `422 validation` | 正常 |
| `503 configuration` | 環境変数またはバインディングが不足 |

### 通知メールが届かない

1. [通知失敗の確認](#通知失敗の確認)のSQLを実行し、`notify_status`と`notify_detail`を確認します。
2. 履歴に該当する行がない場合は、GraphQL Analytics APIの`pagesFunctionsInvocationsAdaptiveGroups`で、Functionの呼び出し回数を確認します。
3. 呼び出しがない場合は、フォーム側の問題です。ブラウザのコンソールとTurnstileの表示を確認します。

`emailSendingAdaptive`は、送信に成功した場合も0件を返すため、判断には使用しません。

## テスト

```sh
node --test tests/contact-function.test.ts
npx playwright test tests/e2e/contact.spec.ts
```

本番環境のフォームからのテスト送信は、オーナーの承認を得て実施します。
