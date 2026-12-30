import {readFile,readdir,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {pages} from '../src/pages.ts';
import {site} from '../src/site.ts';
import {checkPages} from './page-contract.mjs';
async function files(dir){return (await Promise.all((await readdir(dir,{withFileTypes:true})).map(e=>e.isDirectory()?files(`${dir}/${e.name}`):`${dir}/${e.name}`))).flat();}
const missing=new Set();let references=0;
for(const path of [...await files('src'),...await files('out')].filter(p=>/\.(tsx?|css|html)$/.test(p))){
 const text=await readFile(path,'utf8');
 for(const match of text.matchAll(/(?:["'`(]|&quot;)(\/images\/[^\s"'`)<>&]+?\.(?:webp|png|jpe?g|svg|mp4|webm))(?:[?#][^\s"'`)<>&]*)?/g)){
  const ref=match[1];if(ref.includes('${'))continue;
  references++;try{assert((await stat(resolve('public','.'+ref))).isFile());}catch{missing.add(ref);}
 }
}
assert.deepEqual([...missing],[],`Missing literal assets: ${[...missing]}`);
// Language, h1, metadata, analytics, translations and the sitemap of every page follow src/pages.ts.
await checkPages(pages,site);
for(const {path} of pages){
 const html=await readFile('out'+path+'index.html','utf8');
 assert(!html.includes('/habitat/night-v1/top.webp'),'COMPASS image dependency removed');
 for(const m of html.matchAll(/(?:src|href)="(\/_next\/[^"?#]+)[^"]*"/g))assert((await stat('out'+m[1])).isFile(),m[1]);
}
// Exactly two Pages Functions (Contact and the admin page's); every other path stays static.
assert.deepEqual((await files('functions')).sort(),['functions/admin/api.ts','functions/api/contact.ts'],'only the two known Functions exist');
assert.deepEqual(JSON.parse(await readFile('out/_routes.json','utf8')),{version:1,include:['/api/contact','/admin/api'],exclude:[]},'Functions run only for their own paths');
{let exists=false;try{await stat('out/_worker.js');exists=true;}catch{}assert(!exists,'out/_worker.js: no advanced-mode worker');}
{
 const html=await readFile('out/contact/index.html','utf8');
 assert(!/compass-official\.pages\.dev|COMPASS|代表/.test(html),'contact carries no COMPASS routing or representative wording');
}
{
 // The admin page is public HTML without numbers: outside Preview it must be free of the sample.
 const html=await readFile('out/admin/index.html','utf8');
 if(!process.env.CF_PAGES_BRANCH||process.env.CF_PAGES_BRANCH==='main')assert(!html.includes('見本データ'),'admin carries no sample numbers');
}
// The stylesheets moved from COMPASS serve the two portfolio pages only.
for(const path of (await files('src/app')).filter(p=>p.endsWith('.tsx'))){
 if(['src/app/(ja)/layout.tsx','src/app/(en)/en/layout.tsx'].includes(path))continue;
 assert(!/inherited\/styles\//.test(await readFile(path,'utf8')),`${path}: new pages do not load src/inherited/styles`);
}
// A production build must carry its own Turnstile site key, never the public test key.
if(process.env.CF_PAGES_BRANCH==='main'){const key=process.env.NEXT_PUBLIC_CONTACT_TURNSTILE_SITE_KEY?.trim()??'';assert(key&&!key.startsWith('1x000000')&&!key.startsWith('2x000000')&&!key.startsWith('3x000000'),'production Turnstile site key');}
for(const path of ['robots.txt','sitemap.xml','1692e67b895d46c0b6124bd047f73fcd.txt','_headers'])await stat('out/'+path);
console.log(`Verified ${pages.length} pages against src/pages.ts, ${references} literal image references, exported assets, and the two-Function boundary. Runtime-composed paths are checked by network E2E.`);

const deliveryHeaders=await readFile('out/_headers','utf8');
assert(/X-Portfolio-Commit: [a-f0-9]{40}/.test(deliveryHeaders),'deployment identity header');
// Static routes keep HSTS and refuse to be framed by other sites. The max-age value is not fixed
// here, so that HSTS can be withdrawn by publishing max-age=0 without this check stopping the build.
const globalHeaders=deliveryHeaders.split(/\n\s*\n/).find(block=>block.split('\n')[0]==='/*')??'';
for(const [name,pattern]of [['Strict-Transport-Security',/^  Strict-Transport-Security: max-age=\d+$/m],['X-Frame-Options',/^  X-Frame-Options: DENY$/m]])assert(pattern.test(globalHeaders),'security header: '+name);
for(const [source,target]of [['index.html','founder/index.html'],['robots.txt','founder-robots.txt'],['sitemap.xml','founder-sitemap.xml']])assert((await readFile('out/'+source)).equals(await readFile('out/'+target)),'cutover compatibility: '+target);
