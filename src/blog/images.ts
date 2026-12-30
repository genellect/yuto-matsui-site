import type { StaticImageData } from "next/image";

/** An image stored next to an article. Only images of generated pages reach the build output. */
export async function postImage(slug: string, file: string): Promise<StaticImageData> {
  const name = file.match(/^(?:\.\/)?([\w-]+)\.webp$/)?.[1];
  if (!name) throw new Error(`src/content/blog/${slug}: "${file}" must be a WebP file in the article's directory`);
  return (await import(`../content/blog/${slug}/${name}.webp`)).default;
}
