// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true,"disableJavaScriptFileLoading":true}}
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogPages } from './pages';

const id = 'G-R7C8CHD45C';
const disabled = 'ga-disable-G-R7C8CHD45C';
const base = 'https://www.2lab.ai/tui';
const pages = catalogPages({ version: '1', components: [] }, '/tui/', {
  notice: '',
  research: '',
  herdrAudit: '',
  llmuxAudit: '',
});
const home = pages.get('/')!;
const docs = pages.get('/docs/installation')!;
const commands = () => Array.from(window.dataLayer ?? [], (args) => Array.from(args));
const views = () => commands().filter(([command]) => command === 'event');

function visit(url: string) {
  vi.stubGlobal('location', new URL(url));
}

describe('catalog analytics', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
    document.head.replaceChildren();
    delete window.dataLayer;
    delete window.gtag;
    delete window[disabled];
  });

  it('reports the published URL and title, with only the external referring origin', async () => {
    visit(`${base}?email=secret#secret`);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://search.example.org/private?token=secret');
    document.title = 'secret';
    const { trackPublicPage } = await import('./ga4');
    trackPublicPage(home);
    const page = {
      page_location: base,
      page_title: 'twolab-tui — Rust terminal widgets for ratatui',
      page_referrer: 'https://search.example.org',
    };
    expect(commands()).toEqual([
      ['js', expect.any(Date)],
      ['set', page],
      ['config', id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false }],
      ['event', 'page_view', { ...page, send_to: id }],
    ]);
    const script = document.querySelector('script')!;
    expect(script.src).toBe(`https://www.googletagmanager.com/gtag/js?id=${id}`);
    expect(script.referrerPolicy).toBe('no-referrer');
  });

  it('preserves a server noindex directive when the router replaces the initial head', async () => {
    visit(base);
    document.head.insertAdjacentHTML('beforeend', '<meta data-page name="robots" content="noindex">');
    const { trackPublicPage } = await import('./ga4');
    document.querySelector('[data-page]')!.remove();
    trackPublicPage(home);
    expect(commands()).toEqual([]);
    expect(window[disabled]).toBe(true);
  });

  it('does not treat the apex domain as an external referral', async () => {
    visit(base);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://2lab.ai/?utm_source=internal');
    const { trackPublicPage } = await import('./ga4');
    trackPublicPage(home);
    expect(commands().find(([command]) => command === 'event')?.[2]).toMatchObject({ page_referrer: '' });
  });

  it.each([
    'https://tui.vercel.app/tui',
    'http://localhost:5173/tui',
    'https://2lab.ai/tui',
    'https://www.2lab.ai/missing',
    `${base}/missing`,
    `${base}/`,
    `${base}/docs/installation.html`,
  ])('does not load a tag for %s even if served the home template', async (url) => {
    visit(url);
    const { trackPublicPage } = await import('./ga4');
    trackPublicPage(home);
    expect(window[disabled]).toBe(true);
    expect(commands()).toEqual([]);
    expect(document.querySelector('script')).toBeNull();
  });

  it('respects pre-existing opt-out across private and public pages', async () => {
    window[disabled] = true;
    const { trackPublicPage } = await import('./ga4');
    visit(base);
    trackPublicPage(home);
    trackPublicPage(undefined);
    trackPublicPage(home);
    expect(window[disabled]).toBe(true);
    expect(commands()).toEqual([]);
  });

  it('counts actual navigation including returns, skips redraws, and pauses on a missing page, noindex or pagehide', async () => {
    visit(base);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${base}/private?token=secret`);
    const { trackPublicPage } = await import('./ga4');
    trackPublicPage(home);
    visit(`${base}?token=secret#section`);
    trackPublicPage(home);
    visit(`${base}/docs/installation`);
    trackPublicPage(docs);
    visit(`${base}/missing`);
    trackPublicPage(undefined);
    expect(window[disabled]).toBe(true);
    visit(base);
    document.head.insertAdjacentHTML('beforeend', '<meta name="robots" content="nofollow, NOINDEX">');
    trackPublicPage(home);
    expect(window[disabled]).toBe(true);
    expect(views()).toHaveLength(2);
    document.querySelector('meta')!.remove();
    trackPublicPage(home);
    expect(window[disabled]).toBe(false);
    expect(views().map(([, , page]) => page)).toEqual([
      expect.objectContaining({ page_location: base, page_referrer: '' }),
      expect.objectContaining({ page_location: `${base}/docs/installation`, page_referrer: '' }),
      expect.objectContaining({ page_location: base, page_referrer: '' }),
    ]);
    expect(document.querySelectorAll('script')).toHaveLength(1);
    window.dispatchEvent(new Event('pagehide'));
    expect(window[disabled]).toBe(true);
  });
});
