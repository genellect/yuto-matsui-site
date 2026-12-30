# 尺度と部品

今の画面で使っている値と部品。色の正本は各CSSの先頭の変数で、この文書は選び方を示す。値が食い違うときはsourceが正しい。

## JP（`src/ja/founder.module.css`）

明るい紙面。

| 役割 | 値 |
|---|---|
| 地、面 | `--paper` `#f7fbff`、`--white` `#fff` |
| 文字、補助の文字 | `--ink` `#101c2b`、`--ink-soft` `#45566a` |
| 線 | `--line` `rgba(22,47,76,.14)` |
| 分野の色 | 生命科学 `--bio` `#38a77f`、AIとシステム開発 `--ai` `#4d72ed`、AIインテグレーション `--education` `#d28a38` |
| 小さな文字と細い面に使う分野の色 | `#24775d`、`#3458bd`、`#8d5922` |
| 焦点 | `outline: 3px solid #316fd7; outline-offset: 4px` |

- 書体はInterと日本語のsystem font。901px以上ではNoto Sans JPを優先する。
- 分野の色は、ラベルと線など小さな面に限る。影や大きな面には使わない。
- セクションの見出しは `clamp(1.8rem, 3vw, 2.65rem)`、字間 `-0.055em` が基本。
- セクションの幅は `min(1240px, 100% - clamp(44px, 8vw, 128px))`、上下の余白は `clamp(84px, 8vw, 126px)` が基本。
- セクションの順：Hero → Expertise → FRAGMENTS → Products → Work → Credentials → Media → Story → Off hours → Contact。

## EN（`src/en/english-founder.module.css`）

黒を舞台に、光で奥行きを作る。

| 役割 | 値 |
|---|---|
| 地 | `--void` `#000`、`--night` `#07070a`、`--graphite` `#131318` |
| 見出し、本文、補助 | `--chalk` `#f4f4f6`、`--body` `#c8c8d2`、`--steel` `#a4a4b2` |
| 線 | `--line` `rgba(244,244,246,.1)` |
| 光 | `--signal` `#8b78f0` → `--blue` `#4d7cff` → `--cyan` `#42d9ff`、ハイライト `--halo` `#d9d4ff` |
| 焦点 | `outline: 2px solid var(--signal); outline-offset: 4px` |

- 書体は見出しと本文にGeist、番号とラベルにGeist Mono。見出しは字間 `-0.055em` 前後、本文の行送りは1.6前後。氏名は1行で組む。
- 光を使うのは、hero、セクション冒頭の線、見出しの末尾、パネルの縁、進行中の表示だけ。
- 奥行きは3層。遠景（背後の光）、中景（パネルと写真）、近景（文字）。
- セクションには番号つきの見出しを置く。
- セクションの順：Hero → Expertise → FRAGMENTS → Statement → Work → Experience → Media → Off hours → Contact。

## Contactと管理画面

JPの紙面と同じ値を使う。各CSSの変数に、JPのどの値から来たかを注記している。

- **Contact**：角丸 `12px`、余白は8pxの倍数、入力文字16px、エラー `#b3263b`。
- **管理画面**：カードを使わず、線と余白で区切る。サイトの色は、yuto-matsui.comが `--ai`、Cytellectが `--bio`、COMPASSが `--education`。色だけで区別せず、文でも示す。

## 部品

| 部品 | 使い方 |
|---|---|
| `DepthCard`、`DepthVisual`（`src/shared/portfolio/`） | 写真に厚みのある板を付ける。板と影は無彩色で、写真と本文は傾けない |
| `FounderProducts`（`src/shared/products/`） | 作品カード。JPはcytellectを全幅、残りを3列に置く。1000px以下は1列 |
| `Trophy`（同上） | 受賞の印。最優秀賞は金、その他の入賞は銀。色は賞の名前とトロフィーだけに使い、文字の大きさは変えない |
| `FragmentFilm`、`MobileFragmentFilm`（`src/shared/fragment-film/`） | 写真フィルム。一時停止と、WebGLがないときの代替を持つ |
| Media（各ページ） | 第三者の記事を1件1段で示す。写真は切り抜かない。置くのは媒体名、日付、見出しだけ。撮影者は写真の右下に示す |
| `JapaneseMobileMenu`、`EnglishMobileMenu` | mobileの全画面メニュー。Desktopのナビと同じ行き先を持つ |

## 画面の幅

主な切り替えは `900px`（1列にする）と `640px`（Mobile）。補助に `1100px`、`700px`、`360px`、高さ `720px`、`600px` がある。

確認する幅は、390×844、1024×768、1280×720、1275×553、1536×672。1275×553は、Windowsの拡大表示とbrowserの枠で実際に起きる高さの低い画面。境界を変えたら、その前後の1pxも見る。

- 横のはみ出しは1pxまで。
- iOSの安全領域は `env(safe-area-inset-*)` で扱う。
- 押せる範囲は44pxを目安にする。

## 動き

- `prefers-reduced-motion: reduce` で止め、内容は表示したままにする。
- 自動で動くものには一時停止を付ける。

## 値を足すとき

1. 同じ役割の既存の変数を使う。
2. なければ、近い値に寄せられないかを確かめる。文字サイズ、太さ、角丸は種類が多いので、わずかに違う値を増やさない。
3. それでも要るなら、役割の分かる名前で変数を作り、この文書に加える。
