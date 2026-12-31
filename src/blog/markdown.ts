import { Marked, type Tokens } from "marked";
import { createHighlighter } from "shiki";
import { postImage } from "./images";

export type Heading = { id: string; text: string };

const languages = ["bash", "css", "diff", "dockerfile", "hcl", "html", "javascript", "json", "python", "sql", "tsx", "typescript", "yaml"];
let highlighter: ReturnType<typeof createHighlighter> | undefined;

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/**
 * A ```flow block: one box per line as "name | note", joined by "-> label" lines.
 * Drawn as an ordered list, so that it stacks on phones and reads in order.
 */
function flow(source: string): string {
  let label = "";
  const steps = source.trim().split("\n").flatMap((line) => {
    if (line.startsWith("->")) { label = line.slice(2).trim(); return []; }
    const [name, note = ""] = line.split("|").map((part) => escape(part.trim()));
    const step = `<li>${label && `<span data-flow-label>${escape(label)}</span>`}<span data-flow-box><b>${name}</b>${note && `<span>${note}</span>`}</span></li>`;
    label = "";
    return [step];
  });
  return `<ol data-flow>${steps.join("")}</ol>`;
}

/** Turns an article into HTML at build time. Articles are written by the owner, so raw HTML is kept. */
export async function renderMarkdown(slug: string, source: string): Promise<{ html: string; headings: Heading[] }> {
  const { codeToHtml } = await (highlighter ??= createHighlighter({ themes: ["github-dark-default"], langs: languages }));
  const headings: Heading[] = [];
  const images = new Map<string, { src: string; width: number; height: number }>();
  const marked = new Marked({
    gfm: true,
    async: true,
    async walkTokens(token) {
      if (token.type === "image") images.set(token.href, await postImage(slug, token.href));
    },
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading) {
        if (depth !== 2 && depth !== 3) throw new Error(`src/content/blog/${slug}: "${text}" must be a ## or ### heading`);
        const inner = this.parser.parseInline(tokens);
        if (depth === 3) return `<h3>${inner}</h3>`;
        const id = `section-${headings.length + 1}`;
        headings.push({ id, text: this.parser.parseInline(tokens, this.parser.textRenderer) });
        return `<h2 id="${id}">${inner}</h2>`;
      },
      paragraph({ tokens }: Tokens.Paragraph) {
        const inner = this.parser.parseInline(tokens);
        // An image on its own line becomes a figure, which cannot sit inside a paragraph.
        return tokens.length === 1 && tokens[0].type === "image" ? inner : `<p>${inner}</p>`;
      },
      image({ href, title, text }: Tokens.Image) {
        const { src, width, height } = images.get(href)!;
        return `<figure><img src="${src}" width="${width}" height="${height}" alt="${escape(text)}" loading="lazy" decoding="async">${title ? `<figcaption>${escape(title)}</figcaption>` : ""}</figure>`;
      },
      code({ text, lang = "" }: Tokens.Code) {
        if (lang === "flow") return flow(text);
        if (lang && !languages.includes(lang)) throw new Error(`src/content/blog/${slug}: add "${lang}" to the languages in src/blog/markdown.ts`);
        return codeToHtml(text, { lang: lang || "text", theme: "github-dark-default" });
      },
      table(token: Tokens.Table) {
        const cells = (row: Tokens.TableCell[], tag: string) => row.map((cell) => `<${tag}${tag === "th" ? ' scope="col"' : ""}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("");
        return `<div data-table role="region" aria-label="表" tabindex="0"><table><thead><tr>${cells(token.header, "th")}</tr></thead><tbody>${token.rows.map((row) => `<tr>${cells(row, "td")}</tr>`).join("")}</tbody></table></div>`;
      }
    }
  });
  return { html: await marked.parse(source), headings };
}
