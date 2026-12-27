import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Executes only compiled metadata/route-config exports; no render, DB, auth or provider calls.
// Local isolated review can resolve TypeScript from an existing installed dependency tree read-only.
const require=createRequire(import.meta.url);
const ts=require(process.env.NAVOPASS_TYPESCRIPT_MODULE || 'typescript');
const sourceRoot=process.env.NAVOPASS_SEO_SOURCE_ROOT || fileURLToPath(new URL('../',import.meta.url));
const base='https://navopass.de';
const missing=['/preise','/kontakt','/impressum','/datenschutz','/konto-loeschen','/nutzungsbedingungen'];
const localized=[...missing,'/ratgeber'];
const routes=['/','/ratgeber',...missing,'/ratgeber/digitaler-objektpass','/ratgeber/inventar-mit-qr-code','/ratgeber/wartungsplan-digital','/ratgeber/servicebericht-digital-erstellen'];
function load(path,locale,cache=new Map()) {
 if(cache.has(path))return cache.get(path);
 const source=readFileSync(resolve(sourceRoot,path),'utf8');
 const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true},reportDiagnostics:true,fileName:path});
 assert.ok(!result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error),path);
 const module={exports:{}};cache.set(path,module.exports);
 function mockRequire(name){
  if(name==='react/jsx-runtime')return {jsx:()=>null,jsxs:()=>null,Fragment:null};
  if(name==='@/lib/i18n')return {getLocale:async()=>locale};
  if(name==='@/lib/seo-guides')return load('lib/seo-guides.ts',locale,cache);
  if(name==='@/lib/public-page-metadata')return load('lib/public-page-metadata.ts',locale,cache);
  // Pages import UI, auth and billing modules; metadata must never call them.
  return new Proxy({}, {get(_target,key){if(key==='__esModule')return true;return ()=>{throw Error('Nonmetadata code called: '+name);}}});
 }
 vm.runInNewContext(result.outputText,{module,exports:module.exports,require:mockRequire,URL,Date,console,process:{env:{}}},{filename:path,timeout:1000});
 return module.exports;
}
function pathFor(route){return route==='/'?'app/page.tsx':route.startsWith('/ratgeber/')?'app/ratgeber/[slug]/page.tsx':'app'+route+'/page.tsx';}
async function metadata(route,locale){const mod=load(pathFor(route),locale);return mod.generateMetadata?await mod.generateMetadata({params:Promise.resolve({slug:route.split('/').pop()})}):mod.metadata;}
for(const locale of ['de','en']){
 test(`${locale}: all 12 sitemap routes have real self-canonical URL and distinct title/description`,async()=>{
  const layout=await load('app/layout.tsx',locale).generateMetadata();const titles=new Set(),descs=new Set();
  for(const route of routes){const m=await metadata(route,locale);assert.ok(m.alternates?.canonical,route);assert.equal(new URL(m.alternates.canonical,base).href,new URL(route,base).href,route);
   const title=m.title??layout.title.default;const description=m.description??layout.description;
   assert.equal(typeof title,'string',route);assert.ok(title.length>3,route);assert.ok(!titles.has(title),route);titles.add(title);
   assert.equal(typeof description,'string',route);assert.ok(description.length>20,route);assert.ok(!descs.has(description),route);descs.add(description);
   assert.ok(!m.alternates?.languages,route);
  }
  assert.equal(titles.size,12);assert.equal(descs.size,12);
 });
 test(`${locale}: six previously missing canonicals and guide hub use matching localized social metadata`,async()=>{
  for(const route of localized){const m=await metadata(route,locale);assert.equal(new URL(m.openGraph.url,base).href,new URL(route,base).href,route);
   assert.equal(m.openGraph.locale,locale==='de'?'de_DE':'en_GB',route);assert.equal(m.openGraph.title,m.title,route);assert.equal(m.openGraph.description,m.description,route);
   assert.equal(m.twitter.title,m.title,route);assert.equal(m.twitter.description,m.description,route);
   const other=await metadata(route,locale==='de'?'en':'de');assert.notEqual(m.title,other.title,route);assert.notEqual(m.description,other.description,route);
  }
 });
}
test('sitemap exact 12 real URLs and robots remain unchanged; no invented EN or hreflang',()=>{
 const entries=load('app/sitemap.ts','de').default();assert.equal(entries.length,12);
 assert.deepEqual([...entries.map(x=>new URL(x.url).pathname)].sort(),[...routes].sort());
 assert.ok(entries.every(x=>!new URL(x.url).pathname.startsWith('/en')&&!x.alternates));
 assert.equal(load('app/robots.ts','de').default().sitemap,base+'/sitemap.xml');
});
