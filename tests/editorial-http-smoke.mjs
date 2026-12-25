import assert from "node:assert/strict";
const base = "http://127.0.0.1:3113";
const paths = ["/","/login","/register","/passwort-vergessen","/passwort-zuruecksetzen","/email-bestaetigen","/preise","/ratgeber","/kontakt","/datenschutz","/impressum","/nutzungsbedingungen","/konto-loeschen","/vertrag-kuendigen","/vertrag-widerrufen","/offline","/manifest.webmanifest","/api/qr?data=preview","/navopass-editorial-hero.jpg"];
const sitemap = await (await fetch(base + "/sitemap.xml")).text();
for (const match of sitemap.matchAll(/<loc>https:\/\/navopass\.de(\/ratgeber\/[^<]+)<\/loc>/g)) paths.push(match[1]);
for (const path of paths) {
  const result = await fetch(base + path, {headers:{ "Accept-Language":"de-DE" }});
  assert.equal(result.status, 200, path);
  if (path.endsWith(".jpg")) assert.match(result.headers.get("content-type"), /image\/jpeg/);
  await result.arrayBuffer();
  console.log("OK", path);
}
for (const locale of ["de","en"]) {
  const result = await fetch(base + "/", {headers:{Cookie:`navopass_locale=${locale}`,"Accept-Language":locale}});
  assert.equal(result.headers.get("content-language"),locale);
  const html = await result.text();
  assert.ok(html.includes(locale==="de"?"Jedes Ding hat eine Geschichte.":"Every object has a story."));
  for (const link of ["/preise","/register","/login","/vertrag-widerrufen","/vertrag-kuendigen","/konto-loeschen","https://apps.apple.com/de/app/navopass/id6808345429","https://play.google.com/store/apps/details?id=de.kamilunavo.navopass"]) assert.ok(html.includes(link),link);
}
const app = await fetch(base + "/app",{redirect:"manual"});
assert.ok([302,303,307,308].includes(app.status));
assert.ok(app.headers.get("location").endsWith("/login"));
await app.arrayBuffer();
console.log("Signed-out app redirect verified; no user records or form submissions.");
const landing = await fetch(base + "/");
assert.ok(!landing.headers.get("content-security-policy").includes("upgrade-insecure-requests"));
assert.equal(landing.headers.get("strict-transport-security"), null);
const html = await landing.text();
const embedded = [...new Set([...html.matchAll(/<(?:link|script|img)\b[^>]*?\b(?:src|href)="(\/[^"]+)"/g)].map(m=>m[1]))];
for (const path of embedded) {
 const result = await fetch(base+path);
 assert.equal(result.status,200,path);
 const mime = result.headers.get("content-type");
 if (path.endsWith(".css")) assert.match(mime,/text\/css/);
 if (path.endsWith(".js")) assert.match(mime,/javascript/);
 if (path.endsWith(".jpg")) assert.match(mime,/image\/jpeg/);
 await result.arrayBuffer();
}
const language = await fetch(base + "/?lang=de", {redirect:"manual"});
assert.match(language.headers.get("set-cookie"),/^navopass_locale=de;/);
assert.doesNotMatch(language.headers.get("set-cookie"),/;\s*Secure\b/i);
assert.equal((await fetch(base+"/",{method:"POST",body:"preview"})).status,405);
console.log("Preview assets, non-auth locale-only cookie and read-only proxy verified.");
