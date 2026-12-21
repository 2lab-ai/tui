import { marked } from 'marked';

interface PropDoc {
  name: string;
  type: string;
  default: string | null;
  description: string;
}
export interface DemoDoc {
  id: string;
  title: string;
  description: string;
  cols: number;
  rows: number;
  animated: boolean;
  interactive: boolean;
}
export interface CompDoc {
  slug: string;
  name: string;
  type: string;
  summary: string;
  description: string;
  usedIn: string;
  group: 'Agent' | 'Data' | 'Input' | 'Primitives';
  usage: string;
  source: { project: string; url: string; license: string; how: string };
  props: PropDoc[];
  keyboard: [string, string][];
  a11y: string[];
  demos: DemoDoc[];
}
export interface CatalogDoc {
  version: string;
  components: CompDoc[];
}

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const GROUPS: CompDoc['group'][] = ['Agent', 'Data', 'Input', 'Primitives'];
const GROUP_NOTE: Record<CompDoc['group'], string> = {
  Agent: 'what an agent or a request is doing now',
  Data: 'quotas, charts, tables, records',
  Input: 'what the person types, picks or presses',
  Primitives: 'the pieces the others share',
};
const PROJECT: Record<string, string> = {
  llmux: 'llmux',
  codex: 'OpenAI Codex',
  fx: 'Vercel fx',
  herdr: 'herdr',
  '2lab': '2lab',
};

const origin = 'https://www.2lab.ai/tui';
const urlFor = (path: string) => (path === '/' ? origin : origin + path);

interface Articles {
  research: string;
  herdrAudit: string;
  llmuxAudit: string;
  notice: string;
}

interface View {
  bg: 'dark' | 'light';
  colour: 'ansi' | 'true' | 'mono';
  width: 'fit' | 'narrow' | 'wide';
  reduced: boolean;
  theme: 'light' | 'dark';
}

interface Page {
  url: string;
  title: string;
  head: string;
  body: () => string;
  comp?: CompDoc;
}

/** Use the same routes, widget docs and templates at build time and on in-app navigation. */
export function catalogPages(
  doc: CatalogDoc,
  base: string,
  { research, herdrAudit, llmuxAudit, notice }: Articles,
  view: View = { bg: 'dark', colour: 'ansi', width: 'fit', reduced: false, theme: 'light' },
) {
  const at = (path: string) => {
    const prefix = base.replace(/\/+$/, '');
    return path === '/' ? prefix || '/' : `${prefix}/${path.replace(/^\/+/, '')}`;
  };

  function shell(active: string, body: string): string {
    const link = (href: string, label: string, extra = '') =>
      `<a href="${at(href)}" data-link${active === href ? ' aria-current="page"' : ''}>${label}${extra}</a>`;
    const groups = GROUPS.map((g) => {
      const items = doc.components.filter((c) => c.group === g);
      if (!items.length) return '';
      return `<h4>${g}</h4>${items.map((c) => link(`/components/${c.slug}`, esc(c.name), `<small>${esc(c.source.project)}</small>`)).join('')}`;
    }).join('');
    return `<header class="top">
  <button class="icon-btn menu-btn" id="menu" aria-label="Menu">☰</button>
  <a class="brand" href="${at('/')}" data-link><img src="${at('favicon.svg')}" alt="" />2lab<span>/tui</span></a>
  <nav><a href="${at('components')}" data-link${active.startsWith('/components') ? ' aria-current="page"' : ''}>Components</a><a href="${at('docs/installation')}" data-link${active.startsWith('/docs/') ? ' aria-current="page"' : ''}>Docs</a><a href="https://www.2lab.ai/ui">ui ↗</a></nav>
  <div class="grow"></div>
  <span class="ver">v${esc(doc.version)}</span>
  <a class="icon-btn" href="https://github.com/2lab-ai/tui" aria-label="Source on GitHub">GH</a>
  <button class="icon-btn" id="theme" aria-label="Toggle site theme">${view.theme === 'dark' ? '☀' : '☾'}</button>
</header>
<div class="layout">
  <aside class="side" aria-label="Sections">
    <h4>Getting started</h4>
    ${link('/', 'Introduction')}${link('/docs/installation', 'Installation')}${link('/docs/theming', 'Theming')}
    <h4>Background</h4>
    ${link('/docs/research', 'Research', '<small>report</small>')}${link('/docs/herdr-audit', 'herdr audit')}${link('/docs/llmux-audit', 'llmux audit')}${link('/docs/licences', 'Sources and licences')}
    ${groups}
  </aside>
  <main id="main" tabindex="-1"><div class="page">${body}
    <div class="foot">twolab-tui v${esc(doc.version)} · ratatui 0.30 widgets · every demo on this site is the Rust crate itself, compiled to WebAssembly and drawn into a cell grid · widgets from <a href="https://github.com/2lab-ai/llmux">llmux</a>, <a href="https://github.com/openai/codex">OpenAI Codex</a>, <a href="https://github.com/vercel-labs/fx">Vercel fx</a> and <a href="https://github.com/herdrdev/herdr">herdr</a> (Apache-2.0) — see <a href="${at('docs/licences')}" data-link>sources and licences</a></div>
  </div></main>
</div>`;
  }

  function codeBlock(code: string, id: string): string {
    return `<div class="code-wrap"><pre class="code" id="${id}">${esc(code)}</pre><button class="copy" data-copy="${id}">Copy</button></div>`;
  }

  function table(head: string[], rows: string[][]): string {
    if (!rows.length) return '<p class="desc">None.</p>';
    return `<div class="tbl"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>`;
  }

  function cards(list: CompDoc[]): string {
    return list
      .map(
        (c) => `<a class="card" href="${at(`components/${c.slug}`)}" data-link>
      <div class="thumb term-thumb" data-thumb="${esc(c.slug)}"><pre class="term" aria-hidden="true"></pre></div>
      <div class="meta"><em>${esc(c.group)} · ${esc(PROJECT[c.source.project] ?? c.source.project)}</em><b>${esc(c.name)}</b><span>${esc(c.summary)}</span></div></a>`,
      )
      .join('');
  }

  function homePage(): string {
    const n = doc.components.length;
    const by = (p: string) => doc.components.filter((c) => c.source.project === p).length;
    return `<section class="hero">
    <div class="crumb">twolab-tui</div>
    <h1>Terminal widgets that show what the agent is doing — in the cells you have.</h1>
    <p class="lede">twolab-tui is a Rust library of ${n} widgets for ratatui 0.30. Build terminal dashboards and agent interfaces with quota meters, key hints, pickers and pagers. ${by('llmux')} come from llmux, ${by('codex')} from OpenAI Codex, ${by('fx')} from Vercel fx, ${by('herdr')} from herdr. Data in, a buffer out. 16-colour, true colour or no colour. Reduced motion. CJK-safe widths.</p>
    <div class="cta"><a class="btn primary" href="${at('components')}" data-link>Browse widgets</a><a class="btn" href="${at('docs/installation')}" data-link>Install</a><a class="btn" href="${at('docs/research')}" data-link>Read the research</a></div>
  </section>
  ${GROUPS.map((g) => {
    const list = doc.components.filter((c) => c.group === g);
    return list.length
      ? `<h2 id="${g.toLowerCase()}">${g} <span class="chip">${list.length}</span></h2><p class="desc">${esc(GROUP_NOTE[g])}</p><div class="grid">${cards(list)}</div>`
      : '';
  }).join('')}`;
  }

  function componentsPage(): string {
    return homePage().replace(
      /<section class="hero">[\s\S]*?<\/section>/,
      '<div class="crumb">Components</div><h1>Widgets</h1><p class="lede">Every widget is a ratatui <code>Widget</code> (or returns <code>Line</code>s you place yourself). Pass data and a <code>Theme</code>; get cells.</p>',
    );
  }

  function componentPage(c: CompDoc): string {
    const demos = c.demos
      .map((m, i) => `<button role="tab" data-demo="${esc(m.id)}" aria-selected="${i === 0}">${esc(m.title)}</button>`)
      .join('');
    const seg = (name: string, key: string, opts: [string, string][], cur: string) =>
      `<div class="seg" aria-label="${name}">${opts.map(([v, l]) => `<button data-${key}="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
    const props = table(
      ['Builder', 'Type', 'Default', 'What it sets'],
      c.props.map((p) => [
        `<code>${esc(p.name)}</code>`,
        `<code class="type">${esc(p.type)}</code>`,
        p.default ? `<code>${esc(p.default)}</code>` : '—',
        esc(p.description),
      ]),
    );
    const keys = table(
      ['Keys', 'Action'],
      c.keyboard.map(([k, a]) => [
        k
          .split(/\s*\/\s*/)
          .map((x) => `<kbd>${esc(x)}</kbd>`)
          .join(' '),
        esc(a),
      ]),
    );
    const how = c.source.how === 'ported' ? 'Ported from' : c.source.how === 'studied' ? 'Re-written after' : 'New in';
    return `<div class="crumb"><a href="${at('components')}" data-link>${esc(c.group)}</a> / ${esc(c.name)}</div>
  <h1>${esc(c.name)}</h1>
  <p class="lede">${esc(c.summary)}</p>
  <div class="chips"><span class="chip"><code>${esc(c.type).replaceAll('::', '::<wbr>')}</code></span><span class="chip">ratatui 0.30</span><span class="chip">16 · true colour · no colour</span>
    <a class="chip link" href="${esc(c.source.url)}" target="_blank" rel="noopener">${how} ${esc(PROJECT[c.source.project] ?? c.source.project)} · ${esc(c.source.license)} ↗</a></div>
  <section class="preview" aria-label="Live preview">
    <div class="pv-bar">
      <div class="seg pv-tabs" role="tablist" aria-label="Examples">${demos}</div>
      <div class="pv-tools">
        ${seg(
          'Width',
          'width',
          [
            ['narrow', '40 cols'],
            ['fit', 'Fit'],
            ['wide', '120 cols'],
          ],
          view.width,
        )}
        ${seg(
          'Terminal',
          'bg',
          [
            ['dark', 'Dark'],
            ['light', 'Light'],
          ],
          view.bg,
        )}
        ${seg(
          'Colour',
          'colour',
          [
            ['ansi', '16'],
            ['true', 'True colour'],
            ['mono', 'No colour'],
          ],
          view.colour,
        )}
        <button class="icon-btn${view.reduced ? ' on' : ''}" id="motion" aria-pressed="${view.reduced}" aria-label="Reduced motion" title="Reduced motion">◐</button>
        <button class="icon-btn" id="replay" aria-label="Replay example" title="Replay">↺</button>
      </div>
    </div>
    <div class="pv-stage term-stage" id="stage" data-bg="${view.bg}">
      <div class="term-win"><div class="term-title"><i></i><i></i><i></i><span id="term-label"></span></div>
      <pre class="term" id="term" tabindex="-1" aria-hidden="false" aria-label="Live terminal preview"></pre>
      <textarea id="term-input" class="term-input" aria-label="Keys for the live terminal preview" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" rows="1"></textarea></div>
    </div>
    <div class="pv-note" id="note"></div>
  </section>
  <p class="desc" style="margin-top:22px">${esc(c.description)}</p>
  <h2>Usage</h2>
  ${codeBlock(`# Cargo.toml\ntwolab-tui = { git = "https://github.com/2lab-ai/tui" }`, 'inst')}
  <div style="height:12px"></div>
  ${codeBlock(c.usage, 'usage')}
  <h2>Builder</h2>${props}
  <h2>Keyboard</h2>${keys}
  <h2>Accessibility</h2><ul class="plain">${c.a11y.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
  <h2>In 2lab apps</h2><p class="desc">${esc(c.usedIn)}</p>
  <h2>Source</h2><p class="desc">${how} <a href="${esc(c.source.url)}" target="_blank" rel="noopener">${esc(PROJECT[c.source.project] ?? c.source.project)}</a> under ${esc(c.source.license)}. ${c.source.license === 'Apache-2.0' ? 'The file keeps its Apache-2.0 notice and is listed in NOTICE.' : ''}</p>`;
  }

  function installPage(): string {
    return `<div class="crumb">Getting started</div><h1>Installation</h1>
  <p class="lede">A git dependency on <a href="https://github.com/2lab-ai/tui">2lab-ai/tui</a>. The crate needs only ratatui 0.30 — no terminal backend — so it builds for any target, the browser included.</p>
  <h2>Cargo</h2>
  ${codeBlock(`[dependencies]\ntwolab-tui = { git = "https://github.com/2lab-ai/tui" }\n# KeyInput::from_crossterm for crossterm apps:\n# twolab-tui = { git = "https://github.com/2lab-ai/tui", features = ["crossterm"] }`, 'cargo')}
  <h2>A frame</h2>
  ${codeBlock(`use twolab_tui::{Theme, spinner::{Spinner, SpinnerKind}};\n\nlet theme = Theme::from_env(); // NO_COLOR → mono\nterminal.draw(|f| {\n    let span = Spinner::new(SpinnerKind::Braille).span_at(started.elapsed(), &theme);\n    f.render_widget(ratatui::text::Line::from(vec![span, " working".into()]), area);\n})?;`, 'frame')}
  <h2>Rules every widget keeps</h2>
  <ul class="plain"><li>Data in, cells out. A widget never reads a clock or the terminal: time comes in as elapsed time or a shared tick, size as the area.</li><li>Colour comes from a <code>Theme</code>. With no colour (<code>NO_COLOR</code>) every cell keeps the terminal default and meaning moves to weight and glyphs — the catalog's tests check every demo.</li><li>Width is counted in terminal cells by grapheme, the unit ratatui renders, so Korean, Japanese and emoji line up.</li><li>Animated widgets hold one still frame under reduced motion.</li></ul>
  <h2>Features</h2>
  ${table(
    ['Feature', 'What it adds'],
    [
      ['<code>crossterm</code>', 'Converts crossterm key events into the widgets’ <code>KeyInput</code>.'],
      ['<code>catalog</code>', 'The docs and demos this site renders. Apps leave it off.'],
    ],
  )}`;
  }

  function themingPage(): string {
    const tokens: [string, string][] = [
      ['text', 'Body text'],
      ['text_secondary', 'Labels, secondary facts'],
      ['muted', 'Hints, separators, empty parts of a bar'],
      ['border', 'Frame lines'],
      ['accent', 'The one thing to look at'],
      ['run · wait · done · fail', 'The four task states, as in @2lab.ai/ui'],
      ['ok · warn · crit', 'How far into the red a value is'],
    ];
    return `<div class="crumb">Getting started</div><h1>Theming</h1>
  <p class="lede">One <code>Theme</code> carries the colours and the motion setting. The token names match <a href="https://www.2lab.ai/ui/docs/theming">@2lab.ai/ui</a>, so a dashboard and its terminal sibling say the same thing in the same colour.</p>
  <h2>Four palettes</h2>
  ${table(
    ['Constructor', 'When'],
    [
      [
        '<code>Theme::ansi()</code>',
        'Default. The 16 named colours, so the user’s terminal palette decides the hues and light or dark both work.',
      ],
      ['<code>Theme::dark()</code> / <code>Theme::light()</code>', 'True colour, when you know the background.'],
      [
        '<code>Theme::mono()</code>',
        'No colour at all — what <code>NO_COLOR</code> asks for. Meaning moves to bold, dim and reversed.',
      ],
      [
        '<code>Theme::from_env()</code>',
        '<code>mono</code> when <code>NO_COLOR</code> is set, else <code>ansi</code>.',
      ],
    ],
  )}
  <h2>Tokens</h2>
  ${table(
    ['Token', 'Means'],
    tokens.map(([k, v]) => [`<code>${esc(k)}</code>`, esc(v)]),
  )}
  <h2>Motion</h2>
  ${codeBlock(`let theme = Theme::from_env().with_motion(Motion::Reduced);`, 'motion')}
  <p class="desc">Under <code>Motion::Reduced</code> a spinner holds its first glyph and a shimmer draws plain bold text. Clocks still count — reduced motion stops movement, not information.</p>`;
  }

  function researchPage(src: string): string {
    // Marked no longer generates heading IDs. Keep the published table of contents navigable.
    const renderer = new marked.Renderer();
    renderer.heading = function ({ depth, tokens, text }) {
      const id = text
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-');
      return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>`;
    };
    return `<div class="crumb">Background</div><article class="md">${marked.parse(src, { async: false, renderer })}</article>`;
  }

  function licencesPage(): string {
    const rows = doc.components.map((c) => [
      `<a href="${at(`components/${c.slug}`)}" data-link>${esc(c.name)}</a>`,
      esc(PROJECT[c.source.project] ?? c.source.project),
      esc(c.source.how),
      esc(c.source.license),
      `<a href="${esc(c.source.url)}" target="_blank" rel="noopener">source ↗</a>`,
    ]);
    return `<div class="crumb">Background</div><h1>Sources and licences</h1>
  <p class="lede">The crate is Apache-2.0. Widgets carried over from OpenAI Codex, Vercel fx and herdr keep their Apache-2.0 notices; widgets from llmux (MIT, 2lab) are relicensed by their owner.</p>
  ${table(['Widget', 'From', 'How', 'Licence', 'Upstream'], rows)}
  <h2>NOTICE</h2><pre class="code">${esc(notice)}</pre>`;
  }

  const pages = new Map<string, Page>();
  const add = (path: string, title: string, description: string, render: () => string, comp?: CompDoc) => {
    const url = urlFor(path);
    const collection = path === '/' || path === '/components';
    const schema = {
      '@context': 'https://schema.org',
      '@type': collection ? 'CollectionPage' : 'TechArticle',
      name: title,
      description,
      url,
      inLanguage: 'en',
      ...(collection
        ? {
            mainEntity: {
              '@type': 'ItemList',
              numberOfItems: doc.components.length,
              itemListElement: GROUPS.flatMap((group) => doc.components.filter((c) => c.group === group)).map(
                (c, i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  name: c.name,
                  url: urlFor(`/components/${c.slug}`),
                }),
              ),
            },
          }
        : { headline: title }),
    };
    const head = `<title data-page>${esc(title)}</title>
    <meta data-page name="description" content="${esc(description)}" />
    <link data-page rel="canonical" href="${esc(url)}" />
    <meta data-page property="og:type" content="${collection ? 'website' : 'article'}" />
    <meta data-page property="og:site_name" content="2lab/tui" />
    <meta data-page property="og:url" content="${esc(url)}" />
    <meta data-page property="og:title" content="${esc(title)}" />
    <meta data-page property="og:description" content="${esc(description)}" />
    <meta data-page property="og:image" content="${origin}/catalog.png" />
    <meta data-page property="og:image:width" content="1200" />
    <meta data-page property="og:image:height" content="630" />
    <meta data-page property="og:image:alt" content="twolab-tui terminal widgets for ratatui" />
    <meta data-page name="twitter:card" content="summary_large_image" />
    <meta data-page name="twitter:title" content="${esc(title)}" />
    <meta data-page name="twitter:description" content="${esc(description)}" />
    <meta data-page name="twitter:image" content="${origin}/catalog.png" />
    <script data-page type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`;
    pages.set(path, { url, title, head, body: () => shell(path, render()), comp });
  };

  add(
    '/',
    'twolab-tui — Rust terminal widgets for ratatui',
    `Build agent and dashboard TUIs with ${doc.components.length} ratatui widgets. Try the Rust code in your browser and copy examples for quota meters, pickers and more.`,
    homePage,
  );
  add(
    '/components',
    'Ratatui widget catalog — twolab-tui',
    'Explore agent status, data displays, input controls and layout primitives. Each widget includes a live demo, Rust usage and accessibility notes.',
    componentsPage,
  );
  add(
    '/docs/installation',
    'Install twolab-tui with Cargo',
    'Add twolab-tui to a ratatui 0.30 project, draw a spinner and enable optional crossterm key handling.',
    installPage,
  );
  add(
    '/docs/theming',
    'Themes and reduced motion — twolab-tui',
    'Choose ANSI, dark, light or monochrome colours for ratatui widgets. Use NO_COLOR and Motion::Reduced to adapt to terminal preferences.',
    themingPage,
  );
  add(
    '/docs/research',
    'Terminal widget research for agent apps — twolab-tui',
    'Compare terminal UI libraries and see which agent and dashboard widgets came from llmux, OpenAI Codex, Vercel fx and herdr.',
    () => researchPage(research),
  );
  add(
    '/docs/herdr-audit',
    'herdr TUI inventory and health check — twolab-tui',
    'Explore the herdr terminal interface, reusable widget patterns and findings on Unicode width, small screens and colour support.',
    () => researchPage(herdrAudit),
  );
  add(
    '/docs/llmux-audit',
    'llmux dashboard adoption audit — twolab-tui',
    'See which widgets the llmux dashboard adopted, how its terminal views compare with twolab-tui and where prompts and pagers need work.',
    () => researchPage(llmuxAudit),
  );
  add(
    '/docs/licences',
    'Widget sources and licences — twolab-tui',
    'Find each widget’s original source file, licence and porting notes, plus the Apache-2.0 notices for twolab-tui.',
    licencesPage,
  );
  for (const c of doc.components) {
    add(
      `/components/${c.slug}`,
      `${c.name} for ratatui — twolab-tui`,
      `The ${c.name} widget shows ${c.summary.replace(/^./, (letter) => letter.toLowerCase())}`,
      () => componentPage(c),
      c,
    );
  }
  return pages;
}
