// Checks that every relative link and anchor in the tracked Markdown files resolves, and that
// each docs/ path named in source comments and agent settings exists. Runs in CI, not in the
// Cloudflare build, so a broken document can never hold back a release.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' });
const files = listed.split('\0').filter((path) => path && existsSync(path) && statSync(path).isFile());
// README.md is a copy of the GitHub profile and links to that repository, not to this one.
const documents = files.filter((path) => path.endsWith('.md') && path !== 'README.md');
const withoutCode = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
// GitHub's heading anchors: lower case, punctuation removed, spaces to hyphens.
const slug = (heading) => heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');
const anchors = (path) => new Set([...readFileSync(path, 'utf8').replace(/^(```|~~~)[\s\S]*?^\1/gm, '').matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => slug(match[1])));

const problems = [];
let links = 0;
for (const path of documents) {
  for (const [, target] of withoutCode(readFileSync(path, 'utf8')).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z][a-z+.-]*:/i.test(target)) continue;
    links++;
    const [file, hash] = target.split('#');
    // GitHub also shows this file on the repository's front page, where relative links resolve from the root.
    if (file && !file.startsWith('/') && path === 'docs/CONTRIBUTING.md') problems.push(`${path}: ${target} must start from the repository root (/...)`);
    const from = file.startsWith('/') ? '.' : dirname(path);
    const destination = file ? relative('.', resolve(from, decodeURIComponent(file).replace(/^\//, ''))) || '.' : path;
    if (!existsSync(destination)) problems.push(`${path}: missing ${target}`);
    else if (hash && destination.endsWith('.md') && !anchors(destination).has(decodeURIComponent(hash))) problems.push(`${path}: no heading for ${target}`);
  }
}
let mentions = 0;
// docs/records/ keeps the paths of its own time.
for (const path of files.filter((name) => /^(src|functions|scripts|tests|migrations|\.claude|\.github)\/|^(AGENTS|CLAUDE)\.md$/.test(name) && /\.(tsx?|mjs|css|sql|sh|yml|md)$/.test(name))) {
  for (const [mention] of readFileSync(path, 'utf8').matchAll(/(?<![\w/.-])docs\/[\w./-]*\.(?:md|json)\b/g)) {
    mentions++;
    if (!existsSync(mention)) problems.push(`${path}: missing ${mention}`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Verified ${links} links in ${documents.length} documents and ${mentions} document paths named elsewhere.`);
