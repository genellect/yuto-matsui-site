# 仕組みと運用の決定

| 日付 | 決定 | 理由 |
|---|---|---|
| 2026-12-26 | 管理画面のGoogleログインは本人確認だけに使い、GA4はサーバーで読む（[#55](https://github.com/genellect/yuto-matsui-site/pull/55)） | GA4の権限をログインで求めると、審査前のアプリとして警告が出る |
| 2026-12-26 | 計測はGA4に一本化し、`/admin/` で3サイトをまとめて見る（[#54](https://github.com/genellect/yuto-matsui-site/pull/54)） | 新しい記録の仕組みを増やさず、費用をかけない |
| 2026-12-26 | 自前のイベントは `contact_submit` だけにする（[#53](https://github.com/genellect/yuto-matsui-site/pull/53)） | 成果として見る数字は、受付の完了だけ |
| 2026-12-25 | 自動操作のブラウザーとPreviewでは、GA4を動かさない（[#51](https://github.com/genellect/yuto-matsui-site/pull/51)） | テストのアクセスが人数に混ざっていた |
| 2026-12-22 | HSTSに `includeSubDomains` と `preload` を付けない（[#49](https://github.com/genellect/yuto-matsui-site/pull/49)） | あとから外しにくい |
| 2026-11-19 | 見た目の比較を必須から外す（[#31](https://github.com/genellect/yuto-matsui-site/pull/31)） | 意図した変更のたびに基準を撮り直すのは無駄で、目視の方が確か |
| 2026-11-18 | 問い合わせをD1に保存してから受付完了を返す（[#24](https://github.com/genellect/yuto-matsui-site/pull/24)） | メールだけでは、通知に失敗した問い合わせが何も残らない |
| 2026-11-18 | 問い合わせの保存期間は無期限とし、Cloudflareの管理画面で見る | 運用を増やさない |
| 2026-11-17 | Contactを個人サイトで完結させる（[#8](https://github.com/genellect/yuto-matsui-site/pull/8)、[設計の記録](../records/contact/2026-11-17-implementation-plan.md)） | COMPASSの窓口とは別の、個人の連絡先にする |
| 2026-11-15 | COMPASSから独立したrepositoryとPages projectで配信する（[切替記録](../records/deployments/2026-11-15-cutover.md)） | ポートフォリオを単独で開発し、公開できるようにする |
| 2026-11-15 | 移植したCSSは、内容と順序を変えずに `src/inherited/` に残す | 本番の見た目が、この順序に依存している |
