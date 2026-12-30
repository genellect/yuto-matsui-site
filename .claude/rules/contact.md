---
paths:
  - "src/contact/**"
  - "src/app/(contact)/**"
  - "functions/api/**"
  - "migrations/**"
---

- 仕様は `docs/systems/contact.md`。作業の前に、本番の状態を読み取りで確かめる。
- 受付完了を返すのは、D1に保存できたあとだけ。
- 名前、メールアドレス、本文を、log、解析、テストの出力、報告に出さない。
- `functions/` と `migrations/` はT3。オーナーの明示した範囲だけで変える。
- 変えたら `node --test tests/contact-function.test.ts` と `tests/e2e/contact.spec.ts` を通す。
