# Contact

`/contact/` のフォームと、受付の仕組み。受付の実装は `functions/api/contact.ts`、入力の規則は `src/contact/schema.ts` が正本。

## 約束

- **受付完了は、問い合わせを履歴（D1）に保存できたときだけ返す。** メール通知に失敗しても、問い合わせは失われない。
- **黙って捨てない。** 自動投稿とみなした送信も、印を付けて残す。
- **個人データは、D1と通知メールだけに置く。** repo、log、PR、解析には出さない。
- COMPASSへの案内や分岐を、画面に出さない。

## 流れ

```text
/contact/（静的なフォーム）
  └─ POST /api/contact（Pages Function）
       1. method、Content-Type、設定、Origin、bodyの大きさ（16 KiB）、入力の検証
       2. Turnstileの検証
       3. D1に保存 ── 失敗 ─▶ 503
       4. 200 { ok: true }          ← ここで受付が確定する
       5. 応答のあとでメールを送り、結果を同じ行に書く
```

## 入力

| 項目 | 規則 |
|---|---|
| 種類 `topic` | `work`（お仕事のご依頼）、`student`（学生からの相談） |
| 所属 | 必須、50文字まで。仕事は会社名・所属、学生は大学名 |
| 学年 `grade` | 学生だけ必須 |
| お名前 | 必須、50文字まで |
| メールアドレス | 必須、254文字まで。通知の返信先になる |
| 本文 | 必須、1000文字まで |

画面とFunctionは同じ検証を使う。知らない項目を含む送信は拒否する。種類を切り替えても、入力した内容は残す。

## 応答と記録

| 状況 | 応答 | 履歴（`disposition` / `notify_status`） |
|---|---|---|
| POST以外 / JSON以外 | 405 / 415 | — |
| 設定の不足 | 503 `configuration` | — |
| 許可していないOrigin | 403 `origin` | — |
| 本文が大きすぎる / 壊れている | 413 / 400 | — |
| 入力の誤り、Turnstileの失敗 | 422 | — |
| D1に保存できない | 503 `storage` | — |
| 受付完了、通知も成功 | 200 | `accepted` / `sent` |
| 受付完了、通知は失敗 | 200 | `accepted` / `failed`（`notify_detail` に分類） |
| 受付完了、通知の結果を書けない | 200 | `accepted` / `pending` |
| 自動投稿とみなした送信 | 200 | `spam` / `skipped` |
| Previewでの送信 | 200 | `accepted` / `skipped` |

- 同じ `requestId` が再び届いても1行のままで、通知も1回だけ。
- 失敗のあとで押し直すと、同じ内容が2行残ることがある。失うより安全なので許している。
- logに出すのは、結果、所要時間、ランダムなidだけ。

表の定義は [`migrations/`](../../migrations/0001_contact_inquiries.sql) が正本。IP、Turnstileのtoken、User-Agentは保存しない。保存期間は無期限。

## 設定

| 名前 | Production | Preview |
|---|---|---|
| `CONTACT_DB`（D1 binding） | `yuto-matsui-contact` | `yuto-matsui-contact-preview` |
| `CONTACT_MODE` | `send` | `mock`（保存だけ行い、メールは送らない） |
| `CONTACT_TURNSTILE_SECRET_KEY`、`NEXT_PUBLIC_CONTACT_TURNSTILE_SITE_KEY` | 専用のwidget | Cloudflareのテスト用の鍵 |
| `CONTACT_ALLOWED_HOST` | `yuto-matsui.com` | なし |
| `CONTACT_ACCOUNT_ID`、`CONTACT_FROM`、`CONTACT_TO`、`CONTACT_EMAIL_API_TOKEN` | あり | なし |

- メールはCloudflare Email Serviceで、確認済みの受信先1件にだけ送る。
- 本番用のTurnstileの鍵がないと、mainのbuildは失敗する。
- `/api/contact` には、WAFの連続アクセス制限が1本かかっている。閾値は公開の文書に書かない。
- bindingがないと受付は503になる。新しいbindingを要求するコードは、bindingを付けてからmergeする。

## 履歴を見る

Cloudflareの管理画面 → D1 → `yuto-matsui-contact` → Console。

```sql
-- 新しい順
SELECT received_at, topic, name, email, affiliation, grade, details, notify_status
FROM inquiries WHERE disposition = 'accepted' ORDER BY received_at DESC LIMIT 50;

-- 通知が届いていない可能性があるもの
SELECT received_at, name, email, notify_status, notify_detail
FROM inquiries WHERE disposition = 'accepted' AND notify_status <> 'sent' ORDER BY received_at DESC;

-- 自動投稿とみなしたもの
SELECT received_at, name, email, details
FROM inquiries WHERE disposition = 'spam' ORDER BY received_at DESC LIMIT 50;
```

**通知の失敗は、自動では知らされない。** 2つ目のSQLを定期的に見る。

agentが確かめるときは、件数と状態だけを読み、本文と返信先を報告に書かない。

## 不具合を調べる

コードを読む前に、[本番の状態](delivery.md#本番の状態を読む) を確かめる。

| 外からの確認（メールは送られない） | 正常 | 異常 |
|---|---|---|
| Origin `https://yuto-matsui.com` で空のJSONをPOST | 422 `validation` | 503 `configuration` は設定の不足 |
| `yuto-matsui-site.pages.dev` に、同じoriginから空のJSONをPOST | 403 `origin` | 422なら `mock` で動いている |

届かないときは、GraphQL `pagesFunctionsInvocationsAdaptiveGroups` で、本番のFunctionの呼び出し数とsubrequest数を見る。

- 呼び出しがない：画面で止まっている。
- subrequestが0回：Turnstileの前で拒否された。
- subrequestが2回以上：Turnstileを通り、メールの送信まで進んだ。
- `emailSendingAdaptive` は、届いた送信も0件と返すので使わない。

## テスト

- `node --test tests/contact-function.test.ts`：検証、応答、保存、通知、logに個人データが出ないこと。
- `npx playwright test tests/e2e/contact.spec.ts`：入力、失敗時に入力が残ること、`contact_submit` の送信。
- 本番のフォームから実際に送るのは、オーナーの指示があるときだけ。

## 切り戻し

受付のコードは、直前の正常なdeploymentへ戻す。D1とbindingは残してよく、履歴も残る。
