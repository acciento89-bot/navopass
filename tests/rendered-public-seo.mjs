import assert from 'node:assert/strict';
import { publicPageMetadata } from '../lib/public-page-metadata.ts';
import { seoGuides } from '../lib/seo-guides.ts';

const origin = 'https://navopass.de';
const localized = ['/preise', '/kontakt', '/impressum', '/datenschutz', '/konto-loeschen', '/nutzungsbedingungen', '/ratgeber'];
const routes = ['/', ...localized, ...seoGuides.map(({ slug }) => `/ratgeber/${slug}`)];
const guideTitles = {
  'digitaler-objektpass': { de: 'Digitaler Objektpass', en: 'Digital asset pass' },
  'inventar-mit-qr-code': { de: 'Inventar mit QR-Code', en: 'QR code inventory' },
  'wartungsplan-digital': { de: 'Digitaler Wartungsplan', en: 'Digital maintenance plan' },
  'servicebericht-digital-erstellen': { de: 'Servicebericht digital erstellen', en: 'Create digital service reports' },
};

function decode(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity) => {
    if (entity.startsWith('#')) return String.fromCodePoint(entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }[entity.toLowerCase()] ?? whole;
  });
}
function attrs(tag) {
  const result = Object.create(null);
  const relevant = new Set(['lang', 'rel', 'href', 'hreflang', 'name', 'property', 'content']);
  for (const match of tag.matchAll(/\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const key = match[1].toLowerCase();
    assert.ok(!relevant.has(key) || !Object.hasOwn(result, key), `duplicate relevant HTML attribute: ${key}`);
    if (!Object.hasOwn(result, key)) result[key] = decode(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}
function tags(html, name) {
  return [...html.matchAll(new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi'))].map(([tag]) => attrs(tag));
}
function only(values, label) {
  assert.equal(values.length, 1, `${label}: expected exactly one`);
  assert.ok(values[0]?.trim(), `${label}: empty`);
  return values[0];
}
function expected(route, locale) {
  if (route === '/') return {
    title: locale === 'de' ? 'NavoPass – digitaler Objektpass mit QR-Code' : 'NavoPass – digital asset passes with QR codes',
    description: locale === 'de' ? 'Geräte, Anlagen, Fahrzeuge und Dokumente in digitalen Objektpässen organisieren – mit QR-Code, Wartungshistorie, Fristen und Serviceberichten.' : 'Organise equipment, systems, vehicles and documents in digital asset passes with QR codes, maintenance history, deadlines and service reports.',
  };
  if (localized.includes(route)) {
    const metadata = publicPageMetadata(route, locale);
    return { title: `${metadata.title} · NavoPass`, description: metadata.description, social: metadata };
  }
  const guide = seoGuides.find(({ slug }) => route === `/ratgeber/${slug}`);
  assert.ok(guide, `Unknown route ${route}`);
  return { title: `${guideTitles[guide.slug][locale]} · NavoPass`, description: guide.description[locale] };
}

// Parse the server-rendered head only, not text serialized into Flight/script payloads
// or SVG titles from the body. Canonicals are additionally counted across the document.
export function checkRenderedSeo(html, route, locale, xRobotsTag = '') {
  const label = `${locale} ${route}`;
  const document = html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const head = document.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1];
  assert.ok(head, `${label}: missing rendered head`);
  assert.equal(only(tags(document, 'html').map(x => x.lang), `${label}: lang`), locale);
  const canonicals = (text) => tags(text, 'link').filter(x => x.rel?.toLowerCase().split(/\s+/).includes('canonical')).map(x => x.href);
  // Next resolves a root URL without a query to its bare origin.
  const canonical = route === '/' ? origin : `${origin}${route}`;
  assert.equal(only(canonicals(document), `${label}: document canonical`), canonical, `${label}: incorrect document canonical`);
  assert.equal(only(canonicals(head), `${label}: head canonical`), canonical, `${label}: incorrect head canonical`);
  assert.ok(!tags(document, 'link').some(x => x.rel?.toLowerCase().split(/\s+/).includes('alternate') && x.hreflang), `${label}: unexpected alternate language URL`);
  const title = only([...head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/gi)].map(x => decode(x[1])), `${label}: title`);
  const meta = tags(head, 'meta');
  const indexingSuppressed = /(?:^|[\s,:;])(?:noindex|none)(?=$|[\s,:;])/i;
  assert.ok(!indexingSuppressed.test(xRobotsTag ?? ''), `${label}: X-Robots-Tag noindex or none`);
  for (const { name, content } of tags(document, 'meta')) {
    if (/^(?:robots|[a-z0-9_-]*bot(?:[-_][a-z0-9_-]+)?)$/i.test(name ?? '')) {
      assert.ok(!indexingSuppressed.test(content ?? ''), `${label}: robots meta noindex or none`);
    }
  }
  const value = (type, key) => only(meta.filter(x => x[type]?.toLowerCase() === key).map(x => x.content), `${label}: ${key}`);
  const description = value('name', 'description');
  const reference = expected(route, locale);
  assert.equal(title, reference.title, `${label}: incorrect title`);
  assert.equal(description, reference.description, `${label}: incorrect description`);
  if (reference.social) {
    const { openGraph, twitter } = reference.social;
    for (const [key, expectedValue] of Object.entries({ url: canonical, locale: openGraph.locale, title: openGraph.title, description: openGraph.description })) {
      assert.equal(value('property', `og:${key}`), expectedValue, `${label}: og:${key}`);
    }
    for (const [key, expectedValue] of Object.entries({ title: twitter.title, description: twitter.description })) {
      assert.equal(value('name', `twitter:${key}`), expectedValue, `${label}: twitter:${key}`);
    }
  }
  return { title, description };
}

export async function assertRenderedPublicSeo(page) {
  assert.equal(routes.length, 12);
  const sitemap = await page('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(x => decode(x[1]));
  // The actual sitemap source uses the bare origin for its root entry. All
  // other entries must equal the complete URL string (no query or fragment).
  assert.deepEqual(urls.sort(), routes.map(route => route === '/' ? origin : `${origin}${route}`).sort(), 'sitemap exact URL strings');
  const previous = new Map();
  for (const locale of ['de', 'en']) {
    const titles = new Set(), descriptions = new Set();
    for (const route of routes) {
      // Twitterbot is a standard HTML-limited bot; Next must render metadata
      // in the actual head before returning HTML. Cached country prevents any
      // external geo-IP lookup and explicit locale reproduces the real switcher.
      const response = await page(route, { headers: { 'User-Agent': 'Twitterbot/1.0', 'CF-IPCountry': 'DE', cookie: `navopass_locale=${locale}; navopass_country=DE` }, signal: AbortSignal.timeout(15000) });
      assert.equal(response.status, 200, `${locale} ${route}`);
      assert.equal(response.headers.get('content-language'), locale, `${locale} ${route}: response locale`);
      const metadata = checkRenderedSeo(await response.text(), route, locale, response.headers.get('x-robots-tag'));
      assert.ok(!titles.has(metadata.title), `${locale}: duplicate page title ${route}`);
      assert.ok(!descriptions.has(metadata.description), `${locale}: duplicate page description ${route}`);
      titles.add(metadata.title); descriptions.add(metadata.description);
      if (locale === 'de') previous.set(route, metadata);
      else {
        assert.notEqual(metadata.title, previous.get(route).title, `${route}: language title`);
        assert.notEqual(metadata.description, previous.get(route).description, `${route}: language description`);
      }
    }
  }
  console.log('NavoPass rendered public SEO: 24/24 localized HTML pages and 12 sitemap URLs verified');
}
