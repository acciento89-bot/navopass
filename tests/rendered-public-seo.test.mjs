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
