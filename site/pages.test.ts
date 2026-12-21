// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true,"disableCSSFileLoading":true,"disableJavaScriptFileLoading":true}}
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { Catalog, frameText } from './term';

// CI builds before running Vitest. Exercise the actual published files with scripts disabled.
const dist = resolve(__dirname, '../site-dist/tui');
const root = 'https://www.2lab.ai/tui';
const read = (file: string) => readFileSync(resolve(dist, file), 'utf8');
const page = (path: string) => new DOMParser().parseFromString(read(path ? `${path}.html` : 'index.html'), 'text/html');

describe.skipIf(!existsSync(resolve(dist, 'index.html')))('static catalog', () => {
  let widgets: { slug: string; name: string; summary: string; usage: string }[];
  let paths: string[];
  beforeAll(async () => {
    const catalog = await Catalog.load(readFileSync(resolve(__dirname, 'catalog.wasm')));
    widgets = catalog.json<{ components: typeof widgets }>().components;
    paths = [
      '',
      'components',
      'docs/installation',
      'docs/theming',
      'docs/research',
      'docs/herdr-audit',
      'docs/llmux-audit',
      'docs/licences',
      ...widgets.map((w) => `components/${w.slug}`),
    ];
  });

  it('lets readers reach all docs and see every widget summary before WebAssembly loads', () => {
    const home = page('');
    const links = Array.from(home.querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(home.querySelector('link[rel=icon]')?.getAttribute('href')).toBe('/tui/favicon.svg');
    for (const path of paths) expect(links).toContain(path ? `/tui/${path}` : '/tui');
    for (const widget of widgets) {
      expect(home.querySelector('main')?.textContent).toContain(widget.summary);
      const detail = page(`components/${widget.slug}`);
      expect(detail.querySelector('h1')?.textContent).toBe(widget.name);
      expect(detail.querySelector('#usage')?.textContent).toBe(widget.usage);
    }
  });

  it('gives each route its own canonical URL, preview and structured data', () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const path of paths) {
      const url = path ? `${root}/${path}` : root;
      const doc = page(path);
      const content = (selector: string) => doc.querySelector(selector)?.getAttribute('content');
      const description = content('meta[name=description]');
      expect(doc.querySelectorAll('main h1'), url).toHaveLength(1);
      expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(url);
      expect(doc.querySelector(`a[data-link][href="${new URL(url).pathname}"]`), url).not.toBeNull();
      expect(content('meta[property="og:url"]')).toBe(url);
      expect(content('meta[property="og:title"]')).toBe(doc.title);
      expect(content('meta[property="og:description"]')).toBe(description);
      expect(content('meta[name="twitter:title"]')).toBe(doc.title);
      expect(content('meta[property="og:image"]')).toBe(`${root}/catalog.png`);
      const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
      expect(schema).toMatchObject({ '@context': 'https://schema.org', url, description });
      expect(schema['@type']).toBe(path === '' || path === 'components' ? 'CollectionPage' : 'TechArticle');
      expect(description).toBeTruthy();
      titles.add(doc.title);
      descriptions.add(description!);
    }
    expect(titles.size).toBe(paths.length);
    expect(descriptions.size).toBe(paths.length);
    expect(existsSync(resolve(dist, 'catalog.png'))).toBe(true);
  });

  // Avoid echoing addresses in failures. The audit includes truncated IDs without a domain suffix.
  function checkAccounts(text: string, route: string) {
    const identifiers = text.replaceAll(/actions\/checkout@v\d+/g, '').matchAll(/[\w.+-]+@([\w.-]+)/g);
    for (const [, domain] of identifiers) {
      const reserved = /^(?:example\.(?:com|org|net)|[\w.-]+\.invalid)$/i.test(domain.replace(/\.$/, ''));
      expect(reserved, `non-example address in ${route}`).toBe(true);
    }
  }

  it('only publishes reserved addresses in HTML and the captured audit', () => {
    for (const path of paths) checkAccounts(page(path).querySelector('main')!.textContent!, path);
  });

  it('only uses reserved addresses in the live widget examples', async () => {
    const catalog = await Catalog.load(readFileSync(resolve(__dirname, 'catalog.wasm')));
    const data = catalog.json<{ components: { slug: string; demos: { id: string; rows: number }[] }[] }>();
    for (const widget of data.components) {
      for (const demo of widget.demos) {
        const path = `${widget.slug}/${demo.id}`;
        const handle = catalog.open(path);
        const frame = catalog.render(handle, 160, demo.rows, 0, 0, true)!;
        catalog.close(handle);
        checkAccounts(frameText(frame), path);
      }
    }
  });

  it('lets long Rust type names wrap at module boundaries without changing the copied text', () => {
    const type = page('components/completion-menu').querySelector('.chip code')!;
    expect(type.textContent).toBe('twolab_tui::completion_menu::CompletionMenu');
    expect(type.querySelectorAll('wbr')).toHaveLength(2);
  });

  it('makes the research contents links resolve to headings', () => {
    const doc = page('docs/research');
    const anchors = doc.querySelectorAll('article a[href^="#"]');
    expect(anchors.length).toBeGreaterThan(0);
    for (const link of anchors) expect(doc.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull();
  });

  it('lists only pages below /tui/ once each, leaving /tui itself to the parent sitemap', () => {
    const xml = new DOMParser().parseFromString(read('sitemap.xml'), 'application/xml');
    const urls = Array.from(xml.querySelectorAll('loc'), (node) => node.textContent);
    expect(urls.sort()).toEqual(
      paths
        .slice(1)
        .map((path) => `${root}/${path}`)
        .sort(),
    );
  });
});
