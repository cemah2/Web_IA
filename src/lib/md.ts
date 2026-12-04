// Markdown of the workbooks -> HTML, at build time: GitHub math syntax, KaTeX, links rewritten to the site or GitHub.
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { chapters, url } from './data';

const RAW = { ia: 'https://raw.githubusercontent.com/cemah2/workbookIA/main', maths: 'https://raw.githubusercontent.com/cemah2/workbookMaths/main' };
const GH = { ia: 'https://github.com/cemah2/workbookIA/blob/main', maths: 'https://github.com/cemah2/workbookMaths/blob/main' };
const dirToPage = new Map<string, string>();
for (const c of chapters) if (c.kind === 'chapter') dirToPage.set(`${c.repo}:${c.dir}`, url(`chapitres/${c.repo}/${c.slug}/`));

function resolve(base: string, rel: string) {
  const parts = base.split('/').filter(Boolean);
  for (const seg of rel.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}

function rehypeLinks(opts: { repo: 'ia' | 'maths'; baseDir: string; slug?: string }) {
  return (tree: any) => {
    visit(tree, 'element', (node: any) => {
      if (node.tagName === 'img' && node.properties?.src && !/^(https?:|data:)/.test(String(node.properties.src))) {
        const src = String(node.properties.src);
        const m = src.match(/^figures\/([^/]+)$/);
        node.properties.src = m && opts.slug ? url(`wb/${opts.repo}/${opts.slug}/${m[1]}`) : `${RAW[opts.repo]}/${resolve(opts.baseDir, src)}`;
        node.properties.loading = 'lazy';
        node.properties['data-zoom'] = '';
        node.properties.className = ['md-img'];
        return;
      }
      if (node.tagName !== 'a' || !node.properties?.href) return;
      const href = String(node.properties.href);
      if (/^(https?:|mailto:|#)/.test(href)) {
        if (href.startsWith('http')) { node.properties.target = '_blank'; node.properties.rel = 'noopener'; }
        return;
      }
      const [path, hash] = href.split('#');
      const full = resolve(opts.baseDir, path);
      const m = full.match(/^(chapitres\/[\w-]+)\/01_fiche\.md$/);
      const page = m && dirToPage.get(`${opts.repo}:${m[1]}`);
      if (page) { node.properties.href = page; return; }
      node.properties.href = `${GH[opts.repo]}/${full}${hash ? '#' + hash : ''}`;
      node.properties.target = '_blank';
      node.properties.rel = 'noopener';
    });
  };
}

function preprocess(md: string) {
  return md
    .replace(/```math\n([\s\S]*?)```/g, (_, m) => `$$\n${m.trim()}\n$$`)
    .replace(/\$`([^`]+?)`\$/g, (_, m) => `$${m}$`)
    .replace(/<details>[\s\S]*?<\/details>/g, '');
}

const cache = new Map<string, string>();

export function md(src: string | undefined | null, opts: { repo?: 'ia' | 'maths'; baseDir?: string; slug?: string; inline?: boolean; lazyMath?: boolean } = {}): string {
  if (!src) return '';
  const key = `${opts.repo}|${opts.baseDir}|${opts.slug}|${opts.inline}|${opts.lazyMath}|${src}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // lazyMath: leave the TeX in <code class="math-inline|math-display"> for KaTeX in the browser (long pages).
  let proc: any = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkRehype, { allowDangerousHtml: true });
  if (!opts.lazyMath) proc = proc.use(rehypeKatex, { strict: false, throwOnError: false, output: 'html' } as any);
  proc = proc.use(rehypeLinks, { repo: opts.repo ?? 'ia', baseDir: opts.baseDir ?? '', slug: opts.slug }).use(rehypeStringify, { allowDangerousHtml: true });
  let html = String(proc.processSync(preprocess(src)));
  if (opts.inline) html = html.replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1');
  cache.set(key, html);
  return html;
}

export const mdi = (s: string | undefined | null, o: { repo?: 'ia' | 'maths'; baseDir?: string; slug?: string; lazyMath?: boolean } = {}) => md(s, { ...o, inline: true });
