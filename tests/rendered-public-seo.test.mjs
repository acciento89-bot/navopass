import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRenderedSeo } from './rendered-public-seo.mjs';

const html = `<html lang="de"><head><title>Kontakt und Support · NavoPass</title><meta name="description" content="Fragen zu NavoPass, deinem Konto oder der geschäftlichen Nutzung? Hier findest du Kontaktformular, E-Mail und weitere Kontaktmöglichkeiten."><link rel="canonical" href="https://navopass.de/kontakt"><meta property="og:url" content="https://navopass.de/kontakt"><meta property="og:locale" content="de_DE"><meta property="og:title" content="Kontakt und Support"><meta property="og:description" content="Fragen zu NavoPass, deinem Konto oder der geschäftlichen Nutzung? Hier findest du Kontaktformular, E-Mail und weitere Kontaktmöglichkeiten."><meta name="twitter:title" content="Kontakt und Support"><meta name="twitter:description" content="Fragen zu NavoPass, deinem Konto oder der geschäftlichen Nutzung? Hier findest du Kontaktformular, E-Mail und weitere Kontaktmöglichkeiten."><script>const text='<link rel="canonical" href="wrong">';</script></head><body><svg><title>Icon</title></svg></body></html>`;
const check = (body) => checkRenderedSeo(body, '/kontakt', 'de');

test('rendered SEO accepts real head metadata, ignoring script text and SVG title', () => {
  assert.equal(check(html).title, 'Kontakt und Support · NavoPass');
});
test('rendered SEO refuses missing, relative, duplicate or wrong canonical and fake script-only tag', () => {
  const canonical = '<link rel="canonical" href="https://navopass.de/kontakt">';
  for (const body of [html.replace(canonical, ''), html.replace(canonical, canonical.repeat(2)), html.replace('href="https://navopass.de/kontakt"', 'href="/kontakt"'), html.replace('href="https://navopass.de/kontakt"', 'href="https://navopass.de/"'), html.replace(canonical, `<script>${canonical}</script>`), html.replace('</body>', `${canonical}</body>`)]) {
    assert.throws(() => check(body), /canonical/i);
  }
});
test('rendered SEO refuses wrong language, duplicate title, false alternate and changed social metadata', () => {
  for (const body of [html.replace('lang="de"', 'lang="en"'), html.replace('</title>', '</title><title>Other</title>'), html.replace('</head>', '<link rel="alternate" hreflang="en" href="https://navopass.de/en/kontakt"></head>'), html.replace('content="de_DE"', 'content="en_GB"'), html.replace('name="twitter:title" content="Kontakt und Support"', 'name="twitter:title" content="Other"')]) {
    assert.throws(() => check(body));
  }
});

test('rendered SEO refuses duplicate relevant attributes instead of trusting last value', () => {
  for (const body of [html.replace('href="https://navopass.de/kontakt"', 'href="https://navopass.de/" HREF="https://navopass.de/kontakt"'), html.replace('lang="de"', 'lang="en" lang="de"'), html.replace('rel="canonical"', 'rel="stylesheet" REL="canonical"'), html.replace('name="description"', 'name="robots" NAME="description"'), html.replace('property="og:locale"', 'property="og:url" PROPERTY="og:locale"'), html.replace('content="de_DE"', 'content="en_GB" CONTENT="de_DE"')]) {
    assert.throws(() => check(body), /duplicate/i);
  }
});
test('rendered public SEO refuses indexing suppression via meta or response header', () => {
  for (const name of ['robots', 'googlebot', 'bingbot']) {
    for (const directive of ['noindex, follow', 'none']) {
      assert.throws(() => check(html.replace('</head>', `<meta name="${name}" content="${directive}"></head>`)), /noindex|none/i);
    }
  }
  for (const value of ['noindex', 'googlebot: noindex, follow', 'none']) {
    assert.throws(() => checkRenderedSeo(html, '/kontakt', 'de', value), /noindex|none/i);
  }
  assert.doesNotThrow(() => checkRenderedSeo(html, '/kontakt', 'de', 'index, follow'));
});
test('sitemap smoke rejects query, fragment and noncanonical root before fetching pages', async () => {
  const { assertRenderedPublicSeo } = await import('./rendered-public-seo.mjs');
  const urls = ['', '/preise', '/kontakt', '/impressum', '/datenschutz', '/konto-loeschen', '/nutzungsbedingungen', '/ratgeber', '/ratgeber/digitaler-objektpass', '/ratgeber/inventar-mit-qr-code', '/ratgeber/wartungsplan-digital', '/ratgeber/servicebericht-digital-erstellen'].map(path => `https://navopass.de${path}`);
  for (const [index, suffix] of [[2, '?lang=en'], [2, '#contact'], [0, '/']]) {
    const altered = [...urls]; altered[index] += suffix;
    await assert.rejects(() => assertRenderedPublicSeo(async path => {
      assert.equal(path, '/sitemap.xml', 'must reject sitemap before any page fetch');
      return { status: 200, text: async () => `<urlset>${altered.map(url => `<url><loc>${url}</loc></url>`).join('')}</urlset>` };
    }), /sitemap exact URL/i);
  }
});

test('homepage uses the exact bare-origin canonical rendered by Next 16.4.5', () => {
  const homepage = '<html lang="de"><head><title>NavoPass – digitaler Objektpass mit QR-Code</title><link rel="canonical" href="https://navopass.de"><meta name="description" content="Geräte, Anlagen, Fahrzeuge und Dokumente in digitalen Objektpässen organisieren – mit QR-Code, Wartungshistorie, Fristen und Serviceberichten."></head><body></body></html>';
  assert.equal(checkRenderedSeo(homepage, '/', 'de').title, 'NavoPass – digitaler Objektpass mit QR-Code');
  for (const suffix of ['?lang=de', '#start', '/kontakt']) {
    assert.throws(() => checkRenderedSeo(homepage.replace('href="https://navopass.de"', `href="https://navopass.de${suffix}"`), '/', 'de'), /canonical/i);
  }
});
