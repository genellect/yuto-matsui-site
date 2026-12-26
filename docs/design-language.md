# デザイン言語

yuto-matsui.com の見た目を変えるときの判断基準です。正本は本番の表示で、この文書はそれを読み取れるようにまとめたものです。値はsourceから転記しています。食い違う場合はsourceと本番が正しく、この文書を直します。

## 原則

1. **既存を延長する**：新しい色・書体・動きを足す前に、同じ言語の既存の値と部品を再利用する。
2. **JPとENは別の紙面**：同じ内容でも、テーマ・書体・セクション順は言語ごとに異なる。片方の変更をもう片方へ機械的に写さない。
3. **写真と本文が主役**：装飾的な常時アニメーション、hoverでの拡大、カード全体の傾きは足さない（[カードの情報設計](portfolio-card-design.md)）。FRAGMENTSとProductsの既存3Dは保持する。例外としてENのheroの光は流れ続ける（オーナーの指示、2026-11-18）。heroの一時停止ボタンとreduced motionで止まり、静止時の写真には重ねない。
4. **静けさと可読性**：reduced motionでも本文とCTAが消えないこと、keyboardとタッチで同じことができることを最初から満たす。
5. **生物の図像を描かない**：新しいUI・3D・背景・装飾に、細胞・神経・DNA・分子など生物学のモチーフを描かない。生成・イラスト・3D・パーティクルのどれでも同じ。ENはTech起業家のUIとして設計する。（オーナーの指示、2026-11-18）
6. **デザインの提案で文言と写真を差し替えない**：刷新や試作で変えるのはlayout・書体・色・余白・動き・3Dなどの設計だけ。既存のUI文言（大文字・小文字、記号、語順を含む）と写真は、削除・置き換え・書き換えをしない。変える場合は、別の提案としてオーナーの承認を得る。（オーナーの指示、2026-11-18）

## JP（`/`、`src/ja/founder.module.css`）

- テーマ：明るい紙面。`--paper #f7fbff`、`--ink #101c2b`、`--ink-soft #45566a`、`--line rgba(22,47,76,.14)`。
- アクセント：分野ごとに固定。`--bio #38a77f`（生命科学）、`--ai #4d72ed`（AI）、`--education #d28a38`（教育）。Expertiseでは、Heroの3本の線に対応させて、`--education` を「AIインテグレーション」の色にも使う（2026-12-01）。カードでは `data-accent` で切り替え、文字用には濃い色（例 `#24775d`、`#3458bd`、`#8d5922`）を使う。
- 補助色：`--cyan #19bad0`、`--blue #486ff0`、`--violet #8b69e8`。
- 受賞の金：Productsカードの実績で、最優秀賞の結果の語だけに使う（JP・EN共通、`src/shared/products/products-equal.module.css` の `.honor`）。`#f1dba0 → #dcb767 → #cfa553` の幅の狭いグラデーションで、文字の大きさ・太さ・行間は他の行と同じにする。他の場所には広げない。（オーナーの指示、2026-11-22）JPのProductsは白いカードなので、同じ規則のまま白地で読める濃さ `#8c6200 → #7d5700 → #6f4e0c` を使い、銀は `#4a5566 → #3a4452 → #2f3946`（大会名と同じ強さで読める濃さ。大会名の色は変えない）、トロフィーも同じ系統の濃い色にする（白に対して文字4.5:1以上、トロフィー3:1以上）。ENは元の色のまま。（オーナーの指示、2026-12-06）
- 受賞の銀：同じ実績で、最優秀賞以外の入賞（企業賞・準優勝など）の結果の語に使う（`.honor[data-tier="silver"]`）。`#f4f6fa → #c9ced8 → #a9b0bd`。金と銀の行は、行頭に同じ色の小さなトロフィー（`Trophy`、読み上げない）を置く。（オーナーの指示、2026-11-28）
- 書体：Inter と日本語のsystem font（Desktop、901px以上では Noto Sans JP を優先）。
- focus：`outline: 3px solid #316fd7; outline-offset: 4px`。
- セクション順：Hero → Expertise → FRAGMENTS → Products → Work → Credentials → Media → Story（essay） → Off hours → Contact CTA。Storyは長文なので後半に置く。Workは分野とFocusだけを示し、経験年数は載せない。（オーナーの指示、2026-12-06）
- 小さな文字の組み：Productsの受賞歴とWorkのFocusは、大きさ・色を変えずに和文の字間を詰める（`palt`）。受賞歴の大会名は太さを600にする（iPhoneのヒラギノは細字W3と太字W6・W7しかなく、500では細字になるため。結果と同じ強さで読ませる）。Workの「AREA」「FOCUS」は色を `#56707f`（白に対して5.2:1）にし、大きさは変えない。（オーナーの指示、2026-12-07）
- Products（プロダクト紹介）：カードは白基調（白地、Workカードと同じ縁の線と影、文字は `--ink`）。画像は元の色のまま。1001px以上では、cytellectを主役として1段目の全幅に横向きで置き（文字の列を左にして受賞歴を読み始めの位置に置き、画像は元の2:1で右）、Topos・COMPASS Interactive・COMPASSを2段目に3列で並べる。2段目の3つは画像を2:1にして縦幅を縮める。カードの見た目・文字の大きさ・余白は従来のまま変えない。1000px以下は従来どおり1列。Toposには実績の行（チームとProject Managerの役割表記、DevFestの出展）を載せない。JPのProductsの一時停止は、Interactiveの画像の右下の隅に文字なしのアイコンとして置く（押せる範囲44px、ENはカードの下のボタンのまま）。セクションの地はCredentialsと同じ淡い地にし、カードの縁は画像の上にも通す。リンクの行は全幅で「GitHub → 矢印」の順。（オーナーの指示、2026-12-06）
- Media（掲載）：第三者の記事を、1件を1段にした記事として示す。主役は写真ではなく記事で、写真の横に媒体名・日付・見出しを見出しの大きさで置く。置くのは写真、媒体名、日付、見出しだけで、説明文は書かない。写真は幅をそろえ、切り抜かず元の縦横比のまま見せる。写真の板・影・遠近はExpertiseと同じ（`DepthCard depth="expertise"`）。分野色は媒体名と段を締める線の2か所だけ。線は写真の下端にそろえ、矢印はその線の右端に置く。pointerを置いたときの反応は矢印だけで、見出しに下線は出さない。900px以下は横に並べる幅がないので、写真の下に文字を置く。撮影者の表記は写真の右下に置く。

## EN（`/en/`、`src/en/english-founder.module.css`）

- テーマ：光の舞台。黒（`--void #000`）を舞台とし、光で奥行きを作る。文字は `--chalk #f4f4f6`（見出し）、`--body #c8c8d2`（本文）、`--steel #a4a4b2`（補足）。線は `--line rgba(244,244,246,.1)`。
- 光のスペクトル：`--signal #8b78f0`（紫）→ `--blue #4d7cff` → `--cyan #42d9ff`、ハイライトは `--halo #d9d4ff`。使う場所は、heroの光、各セクション冒頭の光の線、見出しの末尾、パネルの縁、進行中の表示に限る。
- 書体：Geist（`--font-en-sans`）を見出しと本文に、Geist Mono（`--font-en-mono`）を番号・座標・ラベルに使う。見出しは字間を詰め（-0.055em前後）、本文は1.6前後の行送り。見出しは `text-wrap: balance`、段落は `pretty`。氏名は1行で組み、改行しない。
- 奥行き：遠景（各セクションの背後の光。スクロールで内容より遅く動く）、中景（ガラスのパネルと写真の3D枠）、近景（文字と、その背後の光）の3層。
- hero：WebGLの光の場（`src/en/hero-light-engine.ts`）と、portraitを載せるガラスのプリズムの壁（`src/en/hero-prism-engine.ts`）。プリズムは写真の切り替え時にだけ回り、静止時の写真は無加工で表示する。pointerで写真を動かしたり切ったりしない。
- focus：`outline: 2px solid var(--signal); outline-offset: 4px`。
- セクション順：Hero → Expertise → FRAGMENTS → Statement → Work → Experience（Credentialsを含む） → Media → Off hours → Contact。各セクションに番号つきの見出し（`07 / Featured in` と `MEDIA` など）を置き、Desktopのheaderとmobileのmenuの両方から、すべてのセクションに移れる。
- Expertise：JPと同じ3分野（Molecular Biology Research、Software Engineering、AI Integration）を、JPと同じ写真で3列に並べる。900px以下は1列。
- Media：第三者の記事を、JPと同じく1件を1段にして示す。写真（切り抜かない）の横に、媒体名・日付・見出しを見出しの大きさで置く。段の下端は線で締め、矢印はその右端に置く。pointerやfocusへの反応は矢印だけ。背後の光は、写真の色を邪魔しない淡い光（`--halo` から `--signal`）にする。900px以下は写真の下に文字を置く。

## Contact（`/contact/`、`src/contact/`）

JPの紙面と同じ値を使う（`contact.module.css` の変数に、JPのどの値から来たかを注記している）。角丸は `--radius: 12px`、エラーは `--error #b3263b`。

## 管理画面（`/admin/`、`src/admin/`）

JPトップの世界観で作る（オーナーの指示、2026-12-26）。`admin.module.css` に、値がJPのどの規則から来たかを注記している。

- ヘッダー・フッターはContactと同じ共通部品。地は、heroの方眼と淡い光、Media・Credentials・Workの地、Contactの地を順に使う。見出しはセクション見出しの組み、ボタンは右上だけを丸めたContactのCTAの形。カードは使わず、線と余白で区切る。
- heroの「1点に集まる3本の線」を、3サイトの記録が届く様子に使う。色は分野色で、yuto-matsui.comが `--ai`、Cytellectが `--bio`、COMPASSが `--education`。記録が止まったサイトの線は、エラー色の点線にする。同じことを必ず文でも示す。
- 線が伸びる動きは、数字が届いたときの1回だけ。reduced motionでは動かさない。
- 文言は項目名と値だけにする。使い方の説明、言い換え、念押し、「〜してください」の案内は画面に書かず、[管理画面の文書](admin/metrics.md) に書く。読むのはオーナーだけで、意味は知っている。（オーナーの指摘、2026-12-26）
- 棒の色は、小さな面でも見えるよう分野色の濃い方（`#3458bd`、`#24775d`、`#8d5922`）を使う。1サイト1色で、色だけで区別させない。

## Layoutとbreakpoint

- 主な切り替えは `max-width: 900px`（Desktop→1列）と `640px`（Mobile）。補助に `1100px`、`700px`、`360px` と、高さの条件（`max-height: 720px`、`600px`）がある。
- 比較・確認に使うCSS viewport：390×844、1024×768、1280×720、1275×553（Windowsの拡大率＋browser chrome）、1536×672。
- 横方向のはみ出しは1px以内。iOSのsafe areaは `env(safe-area-inset-*)` で扱う。

## 動き

- `prefers-reduced-motion: reduce` で動きを止め、内容は表示したままにする。
- 3Dや映像は、読み込み前・失敗時の静止画（poster、fallback）を必ず持つ。

## 変更しない場所

`src/inherited/` のCSSは本番の見た目を支える移植元のままです。内容と読み込み順を変えず、上書きが必要なら言語ごとのmodule CSS側で行います。
