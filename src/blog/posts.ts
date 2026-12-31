import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Categories in the order the filter shows them. `key` is used in markup and styles. */
export const categories = [
  { key: "tech", label: "技術" },
  { key: "ideas", label: "考え方" },
  { key: "life", label: "日々" }
] as const;
export type Category = (typeof categories)[number];

export type Post = {
  slug: string;
  title: string;
  /** Day of publication, YYYY-MM-DD. */
  date: string;
  category: Category;
  summary: string;
  /** Alternative text of cover.webp, which every article needs. */
  coverAlt: string;
  /** Markdown after the front matter. */
  body: string;
};

const fields = ["title", "date", "category", "summary", "coverAlt"] as const;
const directory = join(process.cwd(), "src/content/blog");

/** Reads one article. Throws with the slug and the field, so that a mistake stops the build. */
export function parsePost(slug: string, source: string): Post {
  const fail = (reason: string): never => { throw new Error(`src/content/blog/${slug}: ${reason}`); };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail("the directory name must be lower-case words joined by hyphens");
  const [, head, body] = source.replaceAll("\r\n", "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? fail("front matter is missing");
  const data = new Map<string, string>();
  for (const line of head.split("\n")) {
    const [, key, value] = line.match(/^(\w+):\s*(.+?)\s*$/) ?? fail(`cannot read "${line}"`);
    if (!(fields as readonly string[]).includes(key) || data.has(key)) fail(`unexpected field "${key}"`);
    data.set(key, value);
  }
  const [title, date, label, summary, coverAlt] = fields.map((field) => data.get(field) ?? fail(`${field} is missing`));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toJSON()?.slice(0, 10) !== date) fail(`date "${date}" is not a day`);
  const category = categories.find((item) => item.label === label) ?? fail(`unknown category "${label}"`);
  return { slug, title, date, category, summary, coverAlt, body };
}

/** Every article, newest first. */
export function readPosts(): Post[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => parsePost(name, readFileSync(join(directory, name, "index.md"), "utf8")))
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}
