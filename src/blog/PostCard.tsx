import type { Post } from "./posts";
import { postImage } from "./images";
import { Phrases } from "./Phrases";
import styles from "./blog.module.css";

export function PostMeta({ post }: { post: Post }) {
  return (
    <p className={styles.meta}>
      <b>{post.category.label}</b>
      <time dateTime={post.date}>{post.date.replaceAll("-", ".")}</time>
    </p>
  );
}

export async function Cover({ post, eager = false }: { post: Post; eager?: boolean }) {
  const { src, width, height } = await postImage(post.slug, "cover.webp");
  return <img className={styles.cover} src={src} width={width} height={height} alt={post.coverAlt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />;
}

export function PostCard({ post, heading: Heading }: { post: Post; heading: "h2" | "h3" }) {
  return (
    <a className={styles.card} href={`/blog/${post.slug}/`} data-category={post.category.key}>
      <Cover post={post} />
      <PostMeta post={post} />
      <Heading><Phrases>{post.title}</Phrases></Heading>
    </a>
  );
}
