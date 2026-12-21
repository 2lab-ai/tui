import herdrAudit from '../docs/research/herdr-inventory.md?raw';
import llmuxAudit from '../docs/research/llmux-audit.md?raw';
import research from '../docs/research.md?raw';
import notice from '../NOTICE?raw';
import wasmUrl from './catalog.wasm?url';
import { trackPublicPage } from './ga4';
import { type CatalogDoc, type CompDoc, catalogPages, type DemoDoc } from './pages';
import { Catalog, DARK, type Frame, LIGHT, paint, type TermPalette, type ThemeCode } from './term';
import './style.css';

const app = document.getElementById('app')!;
const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
function sitePath(pathname: string): string {
  const root = BASE.replace(/\/+$/, '');
  const rest = root && (pathname === root || pathname.startsWith(`${root}/`)) ? pathname.slice(root.length) : pathname;
  return rest.replace(/\/+$/, '') || '/';
}

// ── view state (kept across pages) ──

type TermBg = 'dark' | 'light';
type Colour = 'ansi' | 'true' | 'mono';
/** localStorage that never throws (it does when storage is blocked). */
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const view = {
  get theme() {
    return siteTheme();
  },
  bg: (stored('2lab-tui-term') as TermBg) || 'dark',
  colour: (stored('2lab-tui-colour') as Colour) || 'ansi',
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  width: 'fit' as 'narrow' | 'fit' | 'wide',
};
const palette = (): TermPalette => (view.bg === 'dark' ? DARK : LIGHT);
function themeCode(): ThemeCode {
  if (view.colour === 'mono') return 3;
  if (view.colour === 'true') return view.bg === 'dark' ? 1 : 2;
  return 0;
}

function siteTheme(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

// ── terminals on the page ──

interface Term {
  el: HTMLElement;
  handle: number;
  cols: number;
  rows: number;
  start: number;
  animated: boolean;
  /** ms between frames: the stage runs smooth, tiles run calm. */
  every: number;
  last: number;
  visible: boolean;
}

/** Widest a home-page tile renders a demo, in cells. */
const THUMB_COLS = 56;

let cat: Catalog;
let doc: CatalogDoc;
let pages: ReturnType<typeof catalogPages>;
let terms: Term[] = [];
let tileObserver: IntersectionObserver | null = null;

function drop(): void {
  for (const t of terms) cat.close(t.handle);
  terms = [];
  tileObserver?.disconnect();
  tileObserver = null;
}

function draw(t: Term, now: number): void {
  let frame: Frame | null;
  try {
    frame = cat.render(t.handle, t.cols, t.rows, now - t.start, themeCode(), view.reduced);
  } catch (e) {
    // A panicking demo stops animating and shows why, instead of taking the page down.
    t.animated = false;
    t.el.textContent = `This demo stopped: ${(e as Error).message}`;
    console.error(e);
    return;
  }
  if (!frame) return;
  paint(t.el, frame, palette());
  t.last = now;
}

function mount(
  el: HTMLElement,
  path: string,
  cols: number,
  rows: number,
  animated: boolean,
  every: number,
): Term | null {
  const handle = cat.open(path);
  if (!handle) {
    el.textContent = `unknown demo ${path}`;
    return null;
  }
  const t: Term = { el, handle, cols, rows, start: performance.now(), animated, every, last: 0, visible: true };
  el.style.setProperty('--cols', String(cols));
  el.style.setProperty('--rows', String(rows));
  applyTermColours(el);
  terms.push(t);
  draw(t, performance.now());
  return t;
}

function applyTermColours(el: HTMLElement): void {
  const p = palette();
  el.style.setProperty('--t-fg', p.fg);
  el.style.setProperty('--t-bg', p.bg);
}

function redrawAll(): void {
  const now = performance.now();
  for (const t of terms) {
    applyTermColours(t.el);
    draw(t, now);
  }
}

function loop(now: number): void {
  for (const t of terms) if (t.animated && t.visible && now - t.last >= t.every) draw(t, now);
  requestAnimationFrame(loop);
}

let current: { comp: CompDoc; demo: DemoDoc } | null = null;

function demoCols(d: DemoDoc): number {
  return view.width === 'narrow' ? 40 : view.width === 'wide' ? 120 : d.cols;
}

function mountStage(): void {
  if (!current) return;
  for (const t of terms) cat.close(t.handle);
  terms = [];
  const el = document.getElementById('term');
  const label = document.getElementById('term-label');
  const note = document.getElementById('note');
  if (!el) return;
  const d = current.demo;
  const cols = demoCols(d);
  mount(el, `${current.comp.slug}/${d.id}`, cols, d.rows, d.animated, 33);
  if (label) label.textContent = `${current.comp.slug} — ${cols}×${d.rows}`;
  if (note) {
    const keys = d.interactive
      ? ' Click the terminal, then use the keys listed below; Shift+Tab always leaves it.'
      : '';
    note.textContent = `${d.description}${keys}`;
    note.hidden = !note.textContent;
  }
  document.getElementById('stage')?.setAttribute('data-bg', view.bg);
}

function mountThumbs(): void {
  tileObserver =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            const t = terms.find((x) => x.el === e.target);
            if (t) t.visible = e.isIntersecting;
          }
        })
      : null;
  for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-thumb]'))) {
    const c = doc.components.find((x) => x.slug === box.dataset.thumb);
    const pre = box.querySelector<HTMLElement>('pre.term');
    if (!c || !pre || !c.demos[0]) continue;
    const d = c.demos[0];
    // Tiles stay legible: a wide demo renders at tile width, which also shows how the widget gives way.
    const t = mount(pre, `${c.slug}/${d.id}`, Math.min(d.cols, THUMB_COLS), d.rows, d.animated, 150);
    if (!t) continue;
    fitThumb(box, pre);
    tileObserver?.observe(pre);
  }
}

/** Scale a tile's terminal to fit its box. */
function fitThumb(box: HTMLElement, pre: HTMLElement): void {
  const s = Math.min(
    1,
    (box.clientWidth - 16) / Math.max(1, pre.offsetWidth),
    (box.clientHeight - 16) / Math.max(1, pre.offsetHeight),
  );
  pre.style.transform = `translate(-50%, -50%) scale(${s.toFixed(3)})`;
}

function route(): void {
  if (!pages) {
    trackPublicPage(entryPage);
    return;
  }
  drop();
  const path = sitePath(location.pathname);
  const page = pages.get(path);
  current = page?.comp ? { comp: page.comp, demo: page.comp.demos[0] } : null;
  for (const node of document.head.querySelectorAll('[data-page]')) node.remove();
  document.head.insertAdjacentHTML(
    'beforeend',
    page?.head ??
      '<title data-page>Page not found — twolab-tui</title><meta data-page name="robots" content="noindex">',
  );
  app.innerHTML = page?.body() ?? `<main><h1>Page not found</h1><a href="${BASE}">Browse the catalog</a></main>`;
  trackPublicPage(page);
  document.body.classList.remove('nav-open');
  if (current) mountStage();
  else mountThumbs();
}

function setPressed(attr: string, el: Element): void {
  for (const b of Array.from(document.querySelectorAll(`[${attr}]`))) b.setAttribute('aria-pressed', String(b === el));
}

document.addEventListener('click', (e) => {
  if (!pages) return; // Follow normal links while wasm loads, or if it failed.
  const t = e.target as Element;
  const a = t.closest('a[data-link]') as HTMLAnchorElement | null;
  if (a && !(e as MouseEvent).metaKey && !(e as MouseEvent).ctrlKey && a.origin === location.origin) {
    e.preventDefault();
    if (a.pathname !== location.pathname) {
      history.pushState(null, '', a.pathname);
      route();
      window.scrollTo(0, 0);
      (document.getElementById('main') as HTMLElement | null)?.focus({ preventScroll: true });
    }
    return;
  }
  if (t.closest('#theme')) {
    const next = siteTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('2lab-tui-theme', next);
    } catch {}
    route();
    return;
  }
  if (t.closest('#menu')) {
    document.body.classList.toggle('nav-open');
    return;
  }
  const demoBtn = t.closest('[data-demo]') as HTMLElement | null;
  if (demoBtn && current) {
    const demo = current.comp.demos.find((x) => x.id === demoBtn.dataset.demo);
    if (demo) {
      current.demo = demo;
      for (const b of Array.from(document.querySelectorAll('[data-demo]')))
        b.setAttribute('aria-selected', String(b === demoBtn));
      mountStage();
    }
    return;
  }
  const w = t.closest('[data-width]') as HTMLElement | null;
  if (w) {
    view.width = w.dataset.width as typeof view.width;
    setPressed('data-width', w);
    mountStage();
    return;
  }
  const bg = t.closest('[data-bg]') as HTMLElement | null;
  if (bg && bg.tagName === 'BUTTON') {
    view.bg = bg.dataset.bg as TermBg;
    store('2lab-tui-term', view.bg);
    setPressed('data-bg', bg);
    document.getElementById('stage')?.setAttribute('data-bg', view.bg);
    redrawAll();
    return;
  }
  const col = t.closest('[data-colour]') as HTMLElement | null;
  if (col) {
    view.colour = col.dataset.colour as Colour;
    store('2lab-tui-colour', view.colour);
    setPressed('data-colour', col);
    redrawAll();
    return;
  }
  const mo = t.closest('#motion') as HTMLElement | null;
  if (mo) {
    view.reduced = !view.reduced;
    mo.setAttribute('aria-pressed', String(view.reduced));
    mo.classList.toggle('on', view.reduced);
    redrawAll();
    return;
  }
  if (t.closest('#replay')) {
    mountStage();
    return;
  }
  const cp = t.closest('[data-copy]') as HTMLElement | null;
  if (cp) {
    const pre = document.getElementById(cp.dataset.copy!);
    if (pre)
      void navigator.clipboard?.writeText(pre.textContent ?? '').then(() => {
        cp.textContent = 'Copied';
        setTimeout(() => {
          cp.textContent = 'Copy';
        }, 1200);
      });
  }
});

/** Keys go to the stage's demo while the terminal has focus. Tab leaves the terminal unless the demo takes it. */
document.addEventListener('keydown', (e) => {
  const el = document.activeElement;
  if (!current || !el || el.id !== 'term-input' || !current.demo.interactive) return;
  const t = stageTerm();
  if (!t) return;
  // Shift+Tab always leaves (a demo may use Tab and Esc itself); Tab leaves unless the demo lists it.
  if (e.key === 'Tab' && (e.shiftKey || !current.comp.keyboard.some(([k]) => /tab/i.test(k)))) return;
  // Korean, Japanese and Chinese input: wait for the committed text, never send a half-composed syllable.
  if (e.metaKey || e.isComposing || e.key === 'Process') return;
  let changed: boolean;
  try {
    changed = cat.key(t.handle, e);
  } catch (err) {
    t.animated = false;
    t.el.textContent = `This demo stopped: ${cat.panicMessage() || String(err)}`;
    return;
  }
  // Never a keyboard trap: Tab moves focus on unless the demo used it, and an Esc the demo did not use leaves.
  if (!changed && e.key === 'Escape') {
    (el as HTMLElement).blur();
    return;
  }
  if (e.key === 'Tab' ? changed : changed || SCROLL_KEYS.includes(e.key)) e.preventDefault();
  if (changed) draw(t, performance.now());
});

/** Keys that would scroll the page while the terminal has focus. */
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'PageUp', 'PageDown', 'Home', 'End'];

/** The stage's terminal (the one the keys go to). */
function stageTerm(): Term | undefined {
  const pre = document.getElementById('term');
  return terms.find((x) => x.el === pre);
}

/**
 * Text input goes through a hidden textarea over the terminal: a `<pre>` gets no IME composition, so Korean,
 * Japanese and Chinese input would never arrive. Keys are forwarded on keydown; a composed syllable is sent
 * when the IME commits it.
 */
document.addEventListener('compositionend', (e) => {
  const input = e.target as HTMLTextAreaElement;
  if (input.id !== 'term-input' || !current?.demo.interactive) return;
  const t = stageTerm();
  if (!t) return;
  let changed = false;
  for (const ch of Array.from(e.data ?? '')) {
    try {
      changed = cat.key(t.handle, { key: ch, ctrlKey: false, altKey: false, shiftKey: false }) || changed;
    } catch {
      t.animated = false;
      t.el.textContent = `This demo stopped: ${cat.panicMessage()}`;
      return;
    }
  }
  input.value = '';
  if (changed) draw(t, performance.now());
});
document.addEventListener('input', (e) => {
  const input = e.target as HTMLTextAreaElement;
  if (input.id === 'term-input' && !(e as InputEvent).isComposing) input.value = '';
});
document.addEventListener('focusin', (e) => {
  const el = e.target as HTMLElement;
  if (el.id === 'term') document.getElementById('term-input')?.focus();
  if (el.id === 'term-input') el.closest('.term-win')?.classList.add('focused');
});
document.addEventListener('focusout', (e) => {
  const el = e.target as HTMLElement;
  if (el.id === 'term-input') el.closest('.term-win')?.classList.remove('focused');
});
document.addEventListener('mousedown', (e) => {
  if ((e.target as Element).closest('#term')) {
    e.preventDefault();
    document.getElementById('term-input')?.focus();
  }
});

// The static page is usable before the optional WebAssembly demos load.
const entryUrl = document.head.querySelector<HTMLLinkElement>('link[data-page][rel=canonical]')?.href;
const entryTitle = document.head.querySelector<HTMLMetaElement>('meta[data-page][property="og:title"]')?.content;
// Every published route is in the generated navigation. A stray canonical alone cannot register a route.
const listed = Array.from(app.querySelectorAll<HTMLAnchorElement>('a[data-link]')).some(
  (link) => link.href === entryUrl,
);
const entryPage = listed && entryUrl && entryTitle ? { url: entryUrl, title: entryTitle } : undefined;
trackPublicPage(entryPage);
window.addEventListener('popstate', route);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) trackPublicPage(pages ? pages.get(sitePath(location.pathname)) : entryPage);
});

async function start(): Promise<void> {
  cat = await Catalog.load(fetch(wasmUrl));
  doc = cat.json<CatalogDoc>();
  pages = catalogPages(doc, BASE, { research, herdrAudit, llmuxAudit, notice }, view);
  document.documentElement.classList.remove('static');
  route();
  requestAnimationFrame(loop);
}

start().catch((err) => {
  console.error(err);
  const status = document.createElement('p');
  status.className = 'desc';
  status.textContent = 'Live demos are unavailable. You can still browse the catalog and read the code examples.';
  (app.querySelector('.page') ?? app).prepend(status);
  document.documentElement.classList.add('static');
});
