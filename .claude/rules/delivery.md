---
paths:
  - "public/_headers"
  - "public/_routes.json"
  - "public/sitemap.xml"
  - "public/robots.txt"
  - "scripts/*.mjs"
  - ".github/workflows/**"
---

- 仕様は `docs/systems/delivery.md`。
- `_headers` と `_routes.json` はT3。復旧手順をPRに書く。
- 検査が落ちたら、条件を緩めずに原因を直す。境界そのものを変えるときは、検査と文書を同じPRで直す。
