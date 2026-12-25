import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("business phone uses exact approved clickable contact on DE/EN imprint, contact, controller and withdrawal information",()=>{
  const number=read("lib/business-contact.ts");
  assert.match(number,/display: "\+49 211 97533316"/);
  assert.match(number,/href: "tel:\+4921197533316"/);
  for(const path of ["app/impressum/page.tsx","app/kontakt/page.tsx","app/datenschutz/page.tsx","components/legal-english.tsx","app/vertrag-widerrufen/page.tsx"]) {
    const source=read(path);
    assert.match(source,/href=\{BUSINESS_CONTACT_PHONE.href\}/);
    assert.match(source,/\{BUSINESS_CONTACT_PHONE.display\}/);
  }
  assert.match(read("app/vertrag-widerrufen/page.tsx"),/submitWithdrawalAction/);
  assert.match(read("app/vertrag-kuendigen/page.tsx"),/submitCancellationAction/);
});
test("NavoPass DE/EN privacy discloses Sona processing and preserves direct email alternative",()=>{
  const de=read("app/datenschutz/page.tsx"), en=read("components/legal-english.tsx"), contact=read("app/kontakt/page.tsx");
  for(const s of [de,en]) {
    assert.match(s,/sipgate GmbH/);
    assert.match(s,/https:\/\/sona\.sipgate\.de\/unterauftragnehmer\//);
    assert.match(s,/https:\/\/sona\.sipgate\.de\/dsgvo-ki-telefonie\//);
    assert.match(s,/contact@kamilunavo\.com/);
    assert.doesNotMatch(s,/keine (?:Audio-)?Aufzeichnung|keine Aufnahmen|not recorded|never records|no recordings/i);
  }
  assert.match(de,/in der Regel wöchentlich/); assert.match(en,/normally weekly/);
  assert.match(de,/Auftragsverarbeiter/); assert.match(de,/Transkript/); assert.match(de,/Zusammenfassung/);
  assert.match(en,/processor/); assert.match(en,/transcript/); assert.match(en,/summar(?:y|ies)/);
  assert.match(contact,/KI-Telefonassistent/); assert.match(contact,/AI phone assistant/);
});
