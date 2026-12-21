import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Connect, defineConfig, type Plugin } from 'vite';
import { type CatalogDoc, catalogPages } from './site/pages';
import { Catalog } from './site/term';

/**
 * Vercel serves /tui/ through the main www.2lab.ai site. SITE_BASE=/ also works for local root builds.
 */
const dir = (process.env.SITE_BASE ?? '/tui/').replace(/^\/+|\/+$/g, '');
const base = dir ? `/${dir}/` : '/';

// Vite's base middleware requires /tui/, but the public canonical URL is /tui.
function mountCatalog({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use((req, _res, next) => {
    const path = req.url?.split('?')[0];
    if (dir && path === `/${dir}`) req.url = base + req.url!.slice(path.length);
    next();
  });
}

// Render after Vite has added the hashed script and CSS URLs to the HTML template.
const prerender: Plugin = {
  name: 'prerender-catalog',
  apply: 'build',
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') throw new Error('Missing catalog HTML template');
      const template = String(index.source);
      if (!template.includes('<!-- page-head -->') || !template.includes('<!-- page-body -->')) {
        throw new Error('Missing catalog template slots');
      }
      const read = (name: string) => readFileSync(resolve(__dirname, name), 'utf8');
      const cat = await Catalog.load(readFileSync(resolve(__dirname, 'site/catalog.wasm')));
      const pages = catalogPages(cat.json<CatalogDoc>(), base, {
        research: read('docs/research.md'),
        herdrAudit: read('docs/research/herdr-inventory.md'),
        llmuxAudit: read('docs/research/llmux-audit.md'),
        notice: read('NOTICE'),
      });
      const urls: string[] = [];
      for (const [path, page] of pages) {
        const source = template.replace('<!-- page-head -->', () => page.head).replace('<!-- page-body -->', page.body);
        if (path === '/') {
          // /tui is listed by the parent sitemap, outside this sitemap's /tui/ scope.
          index.source = source;
          continue;
        }
        this.emitFile({ type: 'asset', fileName: `${path.slice(1)}.html`, source });
        urls.push(`  <url><loc>${page.url}</loc></url>`);
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
      });
    },
  },
};

export default defineConfig(({ isPreview }) => ({
  base,
  appType: isPreview ? 'mpa' : 'spa',
  plugins: [prerender, { name: 'catalog-base', configureServer: mountCatalog, configurePreviewServer: mountCatalog }],
  root: resolve(__dirname, 'site'),
  publicDir: resolve(__dirname, 'site/public'),
  build: { outDir: resolve(__dirname, 'site-dist', dir), emptyOutDir: true, target: 'es2022' },
  server: { fs: { allow: [resolve(__dirname)] } },
}));
