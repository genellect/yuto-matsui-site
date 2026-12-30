import type { Metadata } from "next";
import { BlogPage } from "../../../../blog/BlogChrome";
import { Cover, PostCard, PostMeta } from "../../../../blog/PostCard";
import { Phrases } from "../../../../blog/Phrases";
import { postImage } from "../../../../blog/images";
import { renderMarkdown } from "../../../../blog/markdown";
import { blogMetadata } from "../../../../blog/metadata";
import { readPosts } from "../../../../blog/posts";
import author from "../../../../blog/author.webp";
import styles from "../../../../blog/blog.module.css";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => readPosts().map(({ slug }) => ({ slug }));

const find = async ({ params }: Props) => {
  const { slug } = await params;
  return readPosts().find((post) => post.slug === slug)!;
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, title, summary, date } = await find(props);
  return blogMetadata({ path: `/blog/${slug}/`, title, description: summary, image: (await postImage(slug, "cover.webp")).src, publishedTime: date });
}

export default async function BlogPost(props: Props) {
  const post = await find(props);
  const { html, headings } = await renderMarkdown(post.slug, post.body);
  const others = readPosts().filter(({ slug }) => slug !== post.slug);
  // The same category first, then the newest of the rest.
  const related = [...others.filter(({ category }) => category === post.category), ...others.filter(({ category }) => category !== post.category)].slice(0, 3);
  return (
    <BlogPage>
      <article className={styles.article}>
        <header>
          <PostMeta post={post} />
          <h1><Phrases>{post.title}</Phrases></h1>
        </header>
        <Cover post={post} eager />
        <aside>
          <div className={styles.author}>
            <img src={author.src} width={48} height={48} alt="" />
            <p><b>松井優知</b>Researcher &amp; Engineer</p>
          </div>
          {headings.length > 2 && (
            <nav className={styles.contents} aria-label="目次">
              {headings.map(({ id, text }) => <a key={id} href={`#${id}`}>{text}</a>)}
            </nav>
          )}
        </aside>
        <div className={styles.body} dangerouslySetInnerHTML={{ __html: html }} />
      </article>
      {related.length > 0 && (
        <section className={styles.related} aria-labelledby="related">
          <h2 id="related">ほかの記事</h2>
          <div className={styles.grid}>{related.map((other) => <PostCard key={other.slug} post={other} heading="h3" />)}</div>
        </section>
      )}
    </BlogPage>
  );
}
