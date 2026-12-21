const id = 'G-R7C8CHD45C';
const disabled = `ga-disable-${id}` as const;
const origin = 'https://www.2lab.ai';
const internalOrigins = new Set([origin, 'https://2lab.ai']);

declare global {
  interface Window {
    dataLayer?: IArguments[];
    gtag?: (...args: unknown[]) => void;
    [disabled]?: boolean;
  }
}

// The router replaces data-page metadata on hydration. Preserve a server-side opt-out for that URL.
const excludedPath = noindex() ? location.pathname : undefined;
let hidden = false;
let initialized = false;
let paused = false;
let lastUrl: string | undefined;

function pause() {
  lastUrl = undefined;
  if (!window[disabled]) {
    paused = true;
    window[disabled] = true;
  }
}

function externalReferrer(): string {
  if (!document.referrer) return '';
  try {
    const ref = new URL(document.referrer);
    return /^https?:$/.test(ref.protocol) && !internalOrigins.has(ref.origin) ? ref.origin : '';
  } catch {
    return '';
  }
}

function noindex(): boolean {
  return Array.from(
    document.head.querySelectorAll<HTMLMetaElement>('meta[name="robots" i], meta[name="googlebot" i]'),
  ).some((tag) => /\b(noindex|none)\b/i.test(tag.content));
}

// Only callers with a matching catalog entry may enable measurement. A theme redraw is not a new view.
export function trackPublicPage(page: { url: string; title: string } | undefined) {
  if (
    hidden ||
    !page ||
    location.origin !== origin ||
    page.url !== origin + location.pathname ||
    location.pathname === excludedPath ||
    noindex()
  ) {
    pause();
    return;
  }
  if ((window[disabled] && !paused) || page.url === lastUrl) return;
  lastUrl = page.url;
  paused = false;
  window[disabled] = false;
  const view = {
    page_location: page.url,
    page_title: page.title,
    page_referrer: initialized ? '' : externalReferrer(),
  };
  window.dataLayer ??= [];
  window.gtag ??= function gtag() {
    // biome-ignore lint/complexity/noArguments: gtag.js recognizes queued commands as arguments objects.
    window.dataLayer!.push(arguments);
  };
  if (!initialized) window.gtag('js', new Date());
  window.gtag('set', view);
  if (!initialized) {
    initialized = true;
    window.gtag('config', id, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.appendChild(script);
  }
  window.gtag('event', 'page_view', { ...view, send_to: id });
}

window.addEventListener('pagehide', () => {
  hidden = true;
  pause();
});
window.addEventListener('pageshow', () => {
  hidden = false;
});
