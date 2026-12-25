import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("bilingual object-pass editorial headline and illustrative photo", () => {
  const page = read("app/page.tsx");
  assert.match(page, /Jedes Ding hat eine Geschichte\./);
  assert.match(page, /Every object has a story\./);
  assert.match(page, /Beispiel-Objektpass/);
  assert.match(page, /navopass-editorial-hero\.jpg/);
});
test("homepage retains navigation and links to both stores plus statutory links", () => {
  const page = read("app/page.tsx");
  for (const link of ["/login", "/register", "/preise", "/ratgeber", "/datenschutz", "/impressum", "/nutzungsbedingungen", "/vertrag-widerrufen", "/vertrag-kuendigen", "https://apps.apple.com/de/app/navopass/id6808345429", "https://play.google.com/store/apps/details?id=de.kamilunavo.navopass"]) assert.ok(page.includes(link), link);
  assert.match(page, /<details className=\{styles.mobileMenu\}/);
});
test("editorial theme applies to homepage, public, auth, guides and shared shell", () => {
  for (const p of ["app/globals.css","app/home.module.css","app/auth.module.css","app/public-pages.module.css","app/ratgeber/ratgeber.module.css"]) assert.match(read(p), /#f5f0e8|var\(--paper\)/, p);
  assert.match(read("app/globals.css"), /--blue:\s*#064b4d/);
  assert.match(read("app/public-pages.module.css"), /@media[^}]*|mobileMenu/);
  assert.match(read("components/public-shell.tsx"), /<details className=\{styles.mobileMenu\}/);
});
test("narrow viewport keeps the full illustrative pass and QR visible", () => {
  const css = read("app/home.module.css");
  assert.match(css, /@media\(max-width:600px\)[\s\S]*?\.demoCard\{width:min\(282px,calc\(100% - 24px\)\)/);
  assert.match(css, /\.demoHead\{display:grid;grid-template-columns:35px minmax\(0,1fr\)/);
  assert.match(css, /\.demoBody\{grid-template-columns:minmax\(0,1fr\) 56px/);
});
