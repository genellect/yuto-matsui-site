# システムと運用に関する決定

| 日付 | 決定 | 理由 | PR |
|---|---|---|---|
| 2026-12-30 | 公開前のページを`page.preview.tsx`とし、本番環境のビルドから除外 | 長期間の別ブランチを使用せずに、プレビュー環境で開発を続けるため | [#65](https://github.com/genellect/yuto-matsui-site/pull/65) |
| 2026-12-30 | ブログの記事を、リポジトリ内のMarkdownで管理 | 追加のサービスと管理画面を必要としないため | [#65](https://github.com/genellect/yuto-matsui-site/pull/65) |
| 2026-12-26 | 管理画面のGoogleログインを本人確認に限定し、GA4のデータはサーバー側で取得 | GA4の権限を要求すると、未審査アプリの警告が表示されるため | [#55](https://github.com/genellect/yuto-matsui-site/pull/55) |
| 2026-12-26 | 計測基盤をGA4に統一し、3サイトの管理画面を`/admin/`に集約 | 追加の基盤と費用を必要としないため | [#54](https://github.com/genellect/yuto-matsui-site/pull/54) |
| 2026-12-26 | カスタムイベントを`contact_submit`に限定 | 成果指標を、問い合わせの受付完了に絞るため | [#53](https://github.com/genellect/yuto-matsui-site/pull/53) |
| 2026-12-25 | 自動操作のブラウザとプレビュー環境を、計測対象から除外 | テストのアクセスがユーザー数に含まれていたため | [#51](https://github.com/genellect/yuto-matsui-site/pull/51) |
| 2026-12-22 | HSTSで`includeSubDomains`と`preload`を不使用 | 適用後の解除が難しいため | [#49](https://github.com/genellect/yuto-matsui-site/pull/49) |
| 2026-11-19 | 表示の比較テストを任意に変更 | 意図した変更のたびに、ベースラインの更新が必要になるため | [#31](https://github.com/genellect/yuto-matsui-site/pull/31) |
| 2026-11-18 | 問い合わせをD1に保存した時点で受付完了とする | メール通知の失敗による、問い合わせの消失を防ぐため | [#24](https://github.com/genellect/yuto-matsui-site/pull/24) |
| 2026-11-18 | 問い合わせの保存期間を無期限とし、Cloudflareダッシュボードで確認 | 運用の負担を増やさないため | [#24](https://github.com/genellect/yuto-matsui-site/pull/24) |
| 2026-11-17 | お問い合わせ機能を、COMPASSから個人サイトに移行。[設計の記録](../records/contact/2026-11-17-implementation-plan.md) | 個人宛ての連絡先として独立させるため | [#8](https://github.com/genellect/yuto-matsui-site/pull/8) |
| 2026-11-15 | COMPASSから独立したリポジトリと、Pagesのプロジェクトで配信。[切り替えの記録](../records/deployments/2026-11-15-cutover.md) | ポートフォリオを単独で開発、公開するため | [#1](https://github.com/genellect/yuto-matsui-site/pull/1) |
| 2026-11-15 | 移行元のCSSを、変更せずに`src/inherited/`で維持 | 既存の表示が、CSSの内容と読み込み順に依存しているため | [#1](https://github.com/genellect/yuto-matsui-site/pull/1) |
