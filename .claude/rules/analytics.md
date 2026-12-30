---
paths:
  - "src/shared/analytics/**"
  - "src/admin/**"
  - "src/app/(admin)/**"
  - "functions/admin/**"
---

- 仕様は `docs/systems/analytics.md`。イベントを足すときは、同じ文書の手順に従う。
- 個人を特定できる情報と、フォームの内容を送らない。
- `_gl` は、GA4が受け取る前に消さない。
- `functions/admin/` と、解析の設定はT3。
