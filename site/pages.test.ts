// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true,"disableCSSFileLoading":true,"disableJavaScriptFileLoading":true}}
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { Catalog } from './term';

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
