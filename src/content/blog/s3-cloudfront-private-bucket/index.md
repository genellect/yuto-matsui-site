---
title: S3とCloudFrontで、バケットを公開せずに静的サイトを配信する
date: 2026-12-20
category: 技術
summary: 読み取りをCloudFrontだけに許可する構成と、つまずきやすい点をまとめます。
coverAlt: 青い壁に開いた1つの丸い穴と、そこを通る赤い球
---
> レイアウトを確認するための見本記事です。

静的サイトをAWSで配信するとき、S3のバケットそのものを公開する必要はありません。読み取りをCloudFrontだけに許可する構成と、つまずきやすい点をまとめます。

## 構成

閲覧者のリクエストはCloudFrontが受け取り、キャッシュがないときだけS3へ取りに行きます。S3は、パブリックアクセスをすべてブロックしたままにします。

```flow
閲覧者 | ブラウザ
-> HTTPS
CloudFront | キャッシュと証明書
-> 署名付き
S3 | 非公開のバケット
```

## バケットポリシー

OAC（Origin Access Control）を作成してオリジンに設定したら、バケット側では、対象のディストリビューションからの読み取りだけを許可します。

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::example-site/*",
    "Condition": {
      "StringEquals": {
        "AWS:SourceArn":
          "arn:aws:cloudfront::111122223333:distribution/EXAMPLE"
      }
    }
  }]
}
```

`Condition`を省くと、ほかのアカウントのCloudFrontからも読み取れる状態になります。必ず指定します。

## つまずきやすい点

| 症状 | 原因 | 対処 |
|---|---|---|
| `/about/`が403になる | S3は、下の階層の`index.html`を補わない | CloudFront Functionsで、URLに補う |
| 存在しないページも403になる | 一覧の権限がないと、S3は404を返さない | カスタムエラーレスポンスで404を返す |
| 証明書を選べない | 証明書が別のリージョンにある | ACMの証明書を、バージニア北部で発行する |

## 更新を反映する

ファイル名にハッシュを含む画像やスクリプトは長く、HTMLは短くキャッシュします。HTMLだけを無効化すれば、配信のたびに全体のキャッシュを消す必要はありません。
