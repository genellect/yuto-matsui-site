---
paths:
  - "src/**/*.css"
  - "src/app/**/*.tsx"
  - "src/ja/**/*.tsx"
  - "src/en/**/*.tsx"
  - "src/shared/**/*.tsx"
  - "src/contact/**/*.tsx"
  - "src/admin/**/*.tsx"
  - "src/blog/**/*.tsx"
---

- 見た目が変わるなら、`portfolio-design` skillの流れで進める。
- 新しい色、文字サイズ、角丸、影を書く前に、`docs/design/system.md` と同じファイルの変数から選ぶ。
- `src/shared/` は両方の言語に効く。変えるつもりのない言語も確かめる。
- `src/ja/founder.module.css` は、Contactと管理画面のヘッダーとフッターにも効く。
- `src/inherited/` は変えない。
