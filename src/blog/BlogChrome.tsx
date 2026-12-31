import type { ReactNode } from "react";
import styles from "./blog.module.css";

export function BlogPage({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#main">本文へ移動</a>
      <header className={styles.header}>
        <a className={styles.wordmark} href="/blog/">Yuto Matsui</a>
        <nav className={styles.navigation} aria-label="メインナビゲーション">
          <a href="/">Portfolio</a>
          <a href="/blog/" aria-current="true">Blog</a>
          <a href="/contact/">Contact</a>
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className={styles.footer}>
        <span>Yuto Matsui / 松井優知</span>
        <span>© 2026 Yuto Matsui</span>
      </footer>
    </div>
  );
}
