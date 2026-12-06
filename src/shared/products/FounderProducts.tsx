"use client";

import { controls as jaControls, productCopy } from "../../content/ja";
import { controls as enControls } from "../../content/en";

import { COMPASS_ORIGIN } from "../../site";
import { useId, useState, type CSSProperties } from "react";
import { ProductSculpture, type SculptureKind } from "./ProductSculpture";
import sceneStyles from "./products-cinematic.module.css";
import styles from "./products-equal.module.css";

type Product = {
  key: SculptureKind | "cytellect" | "topos";
  label: string;
  headline?: readonly [string, string];
  links: readonly { label: string; href: string }[];
  recognition?: readonly { event: string; result?: string; honor?: "gold" | "silver" }[];
};

const STILLS = {
  cytellect: { src: "/images/founder-products/cytellect/well-hero.webp", width: 1920, height: 1080, ja: "Cytellectの紹介サイトで使用している6穴プレートとピペット", en: "A six-well culture plate and pipette, from the Cytellect landing page" },
  topos: { src: "/images/founder-products/topos/readme-hero.webp", width: 1280, height: 640, ja: "Toposのプロダクト紹介画像。議論の分析画面と発言率の変化", en: "Topos product image showing its discussion analysis screens" },
  platform: { src: "/images/founder-products/compass/top.webp", width: 1920, height: 1080, ja: "COMPASS親サイトの光る円環と通路", en: "An illuminated circular gateway from the COMPASS homepage" }
} as const;

const TROPHY_STOPS = {
  gold: ["#f6e3ae", "#dcb767", "#a97c2f"],
  silver: ["#f7f8fb", "#c4cad5", "#848c9b"]
} as const;
// JP cards are white: the same metals, deep enough to keep 3:1 against white.
const PAPER_TROPHY_STOPS = {
  gold: ["#b08a3a", "#a77b22", "#8f6714"],
  silver: ["#7a818d", "#6b7280", "#5c6370"]
} as const;

// A small metal trophy: the cup and base take the tier's sheen; the handles are a hairline of the same metal.
function Trophy({ tier, paper = false }: { tier: "gold" | "silver"; paper?: boolean }) {
  const id = useId();
  const [light, mid, deep] = (paper ? PAPER_TROPHY_STOPS : TROPHY_STOPS)[tier];
  return (
    <svg className={styles.trophy} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} /><stop offset=".55" stopColor={mid} /><stop offset="1" stopColor={deep} />
        </linearGradient>
      </defs>
      <path d="M7.2 5.2H5.1a1 1 0 0 0-1 1.1c.2 2 1.4 3.4 3.5 3.9M16.8 5.2h2.1a1 1 0 0 1 1 1.1c-.2 2-1.4 3.4-3.5 3.9" fill="none" stroke={`url(#${id})`} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6.8 3h10.4v5.3a5.2 5.2 0 0 1-10.4 0Z" fill={`url(#${id})`} />
      <path d="M11 13.3h2v3.9h-2Z" fill={`url(#${id})`} />
      <path d="M8.4 17.6h7.2c.5 0 .9.4.9.9V21h-9v-2.5c0-.5.4-.9.9-.9Z" fill={`url(#${id})`} />
    </svg>
  );
}

function Arrow() {
  return <svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M8 31 31 8M9 8h22v22" stroke="currentColor" strokeWidth="1.8" /></svg>;
}

export function FounderProducts({ products, language = "ja" }: { products: readonly Product[]; language?: "ja" | "en" }) {
  const [paused, setPaused] = useState(false);
  const english = language === "en";
  // Recognition blocks in one row share the height of the longest list.
  const ledgerRows = Math.max(0, ...products.map(product => product.recognition?.length ?? 0));
  return (
    <div className={`${sceneStyles.world} ${styles.world}`} data-products-cinematic="true" data-language={language} data-paused={paused} style={{ "--ledger-rows": ledgerRows } as CSSProperties}>
      <div className={styles.grid}>
        {products.map(product => {
          const [primary, ...secondary] = product.links;
          const external = english || new URL(primary.href).origin !== COMPASS_ORIGIN;
          return (
            <article key={product.key} className={`${sceneStyles.product} ${styles.product}`} data-product={product.key}>
              <div className={styles.stage}>
                <div className={styles.media}>
                  {product.key === "cytellect" || product.key === "topos" || product.key === "platform" ? (
                    <div className={styles.still} data-scene={product.key}>
                      <img
                        src={!english && product.key === "cytellect" ? "/images/founder-products/cytellect/research-jp-20261118.png" : STILLS[product.key].src}
                        alt={!english && product.key === "cytellect" ? jaControls.cytellectImageAlt : english ? STILLS[product.key].en : STILLS[product.key].ja}
                        width={!english && product.key === "cytellect" ? 2000 : STILLS[product.key].width} height={!english && product.key === "cytellect" ? 1000 : STILLS[product.key].height} loading="lazy" decoding="async"
                      />
                    </div>
                  ) : <ProductSculpture kind={product.key} paused={paused} />}
                </div>
                <div className={styles.copy}>
                <div className={styles.identity}><span className={styles.mark} aria-hidden="true" />{product.label}</div>
                <h3 className={styles.title}>
                  {english && product.headline ? <><span>{product.headline[0]}</span><strong>{product.headline[1]}</strong></>
                    : product.key === "interactive" ? <><span>{productCopy.interactiveLead}</span><strong>{productCopy.interactiveEmphasis}</strong></>
                    : product.key === "cytellect" ? <><span>{productCopy.cytellectLead}</span><strong>{productCopy.cytellectEmphasis}</strong></>
                      : product.key === "topos" ? <><span>{productCopy.toposLead}<wbr />{productCopy.toposLeadContinuation}</span><strong>{productCopy.toposEmphasis}</strong></>
                      : product.key === "platform" ? <><span>{productCopy.compassLead}</span><strong>{productCopy.compassEmphasis}</strong></>
                      : english ? <><span>{productCopy.fallbackEnglishLead}</span><strong>{productCopy.fallbackEnglishEmphasis}</strong></>
                        : <><span>{productCopy.fallbackJapaneseLead}</span><strong>{productCopy.fallbackJapaneseEmphasis}</strong></>}
                </h3>
                {product.recognition && product.recognition.length > 0 && (
                  <ul className={styles.recognition} aria-label={english ? `${product.label} recognition` : `${product.label}の実績`}>
                    {product.recognition.map(item => (
                      <li key={item.event} data-honor={item.honor}>{item.honor && <Trophy tier={item.honor} paper={!english} />}<span>{item.event}</span>{item.result && <strong className={item.honor ? styles.honor : undefined} data-tier={item.honor}>{item.result}</strong>}</li>
                    ))}
                  </ul>
                )}
                <a className={styles.destination} href={primary.href} aria-label={`${product.label}: ${primary.label}`} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
                  <span>{primary.label}</span><Arrow />
                </a>
                {!english && (product.key === "cytellect" || product.key === "topos") && (
                  <a className={styles.repository} href={product.key === "cytellect" ? "https://github.com/genellect/cytellect" : "https://github.com/genellect/devfest2026-t167"} target="_blank" rel="noopener noreferrer" aria-label={`${product.label}のソースをGitHubで見る（新しいタブ）`} title="GitHubでソースを見る">
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.76-.24.76-.53v-2.06c-3.09.67-3.74-1.31-3.74-1.31-.5-1.28-1.24-1.62-1.24-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.14 1.71 1.14.99 1.7 2.6 1.21 3.23.92.1-.72.39-1.21.71-1.49-2.47-.28-5.07-1.24-5.07-5.49 0-1.21.43-2.2 1.14-2.98-.11-.28-.49-1.41.11-2.94 0 0 .93-.3 3.05 1.14A10.6 10.6 0 0 1 12 6.26c.94 0 1.88.13 2.77.37 2.12-1.44 3.05-1.14 3.05-1.14.6 1.53.22 2.66.11 2.94.71.78 1.14 1.77 1.14 2.98 0 4.26-2.6 5.21-5.08 5.48.4.35.75 1.02.75 2.06V22c0 .29.2.64.76.53A11.1 11.1 0 0 0 12 .9Z"/></svg>
                  </a>
                )}
                </div>
                {!english && product.key === "interactive" && (
                  <button className={styles.cornerMotion} type="button" aria-pressed={paused} aria-label={paused ? jaControls.resumeProducts : jaControls.pauseProducts} onClick={() => setPaused(!paused)}>
                    <span aria-hidden="true">{paused ? jaControls.productPlaySymbol : jaControls.productPauseSymbol}</span>
                  </button>
                )}
              </div>
              {secondary.length > 0 && <nav className={styles.secondary} aria-label={english ? `${product.label} links` : `${product.label}へのリンク`}>
                {secondary.map((link) => {
                  const opensNew = english || new URL(link.href).origin !== COMPASS_ORIGIN;
                  return <a key={link.href} href={link.href} target={opensNew ? "_blank" : undefined} rel={opensNew ? "noopener noreferrer" : undefined}>{link.label}<span aria-hidden="true">{productCopy.externalArrow}</span></a>;
                })}
              </nav>}
            </article>
          );
        })}
      </div>
      {english && <button className={styles.motion} type="button" aria-pressed={paused} aria-label={english ? (paused ? enControls.resumeProducts : enControls.pauseProducts) : (paused ? jaControls.resumeProducts : jaControls.pauseProducts)} onClick={() => setPaused(!paused)}>
        <span aria-hidden="true">{paused ? jaControls.productPlaySymbol : jaControls.productPauseSymbol}</span>{english ? (paused ? enControls.productPlay : enControls.productPause) : (paused ? jaControls.productPlay : jaControls.productPause)}
      </button>}
    </div>
  );
}
