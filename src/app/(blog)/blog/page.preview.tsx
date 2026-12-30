import type { Metadata } from "next";
import { BlogPage } from "../../../blog/BlogChrome";
import { Cover, PostCard, PostMeta } from "../../../blog/PostCard";
import { Phrases } from "../../../blog/Phrases";
import { postImage } from "../../../blog/images";
import { blogMetadata } from "../../../blog/metadata";
import { categories, readPosts } from "../../../blog/posts";
import styles from "../../../blog/blog.module.css";

const GRID = 6;

export async function generateMetadata(): Promise<Metadata> {
  const [latest] = readPosts();
  return blogMetadata({ path: "/blog/", title: "Blog", description: "松井優知のブログ。開発の記録、考えていること、日々の出来事。", image: (await postImage(latest.slug, "cover.webp")).src });
}

export default function BlogIndex() {
  const [feature, ...rest] = readPosts();
  const older = rest.slice(GRID);
  return (
    <BlogPage>
      <section className={styles.index} aria-label="記事の一覧">
        <div className={styles.top}>
          <h1>Blog</h1>
          {/* Radio buttons and CSS: the filter needs no script. */}
          <fieldset className={styles.filter}>
            <legend>種別で絞り込む</legend>
            {[{ key: "all", label: "すべて" }, ...categories].map(({ key, label }) => (
              <label key={key}><input type="radio" name="category" value={key} defaultChecked={key === "all"} />{label}</label>
            ))}
          </fieldset>
        </div>
        <a className={styles.feature} href={`/blog/${feature.slug}/`} data-category={feature.category.key}>
          <Cover post={feature} eager />
          <div>
            <PostMeta post={feature} />
            <h2><Phrases>{feature.title}</Phrases></h2>
            <p><Phrases>{feature.summary}</Phrases></p>
          </div>
        </a>
        <div className={styles.grid}>{rest.slice(0, GRID).map((post) => <PostCard key={post.slug} post={post} heading="h2" />)}</div>
        {older.length > 0 && (
          <section className={styles.older} aria-labelledby="older">
            <h2 id="older">以前の記事</h2>
            <ul>
              {older.map((post) => (
                <li key={post.slug} data-category={post.category.key}>
                  <a href={`/blog/${post.slug}/`}>
                    <time dateTime={post.date}>{post.date.replaceAll("-", ".")}</time>
                    <h3><Phrases>{post.title}</Phrases></h3>
                    <span>{post.category.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </BlogPage>
  );
}
