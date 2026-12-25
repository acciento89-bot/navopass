/** Exercise denied checkout against the dedicated local fixture ONLY. Never configure a Stripe key. */
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID,randomBytes,createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const base=new URL(process.env.APP_URL||"http://invalid");
const dbURL=new URL(process.env.DATABASE_URL||"postgres://invalid");
assert.equal(base.hostname,"127.0.0.1");assert.equal(base.port,"3143");
assert.equal(dbURL.hostname,"127.0.0.1");assert.equal(dbURL.port,"55433");assert.equal(dbURL.pathname,"/navopass_contract_fixture");
assert.ok(!process.env.STRIPE_SECRET_KEY&&!process.env.BUSINESS_PHONE&&!process.env.NAVOPASS_WEB_CHECKOUT_APPROVAL);
const db=new pg.Client({connectionString:dbURL.href});await db.connect();
const id=randomUUID(),existing=randomUUID(),token=randomBytes(32).toString("base64url"),existingToken=randomBytes(32).toString("base64url");
const auth=(value,locale="de")=>({Cookie:"navopass_session="+value+"; navopass_locale="+locale,"Accept-Language":locale});
async function createUser(id,token,paid=false){
 await db.query("INSERT INTO users (id,email,name,password_hash,email_verified_at,plan,stripe_customer_id,stripe_subscription_id,subscription_status) VALUES ($1,$2,'SYNTHETIC Fixture','fixture-only',now(),$3,$4,$5,$6)",[id,id+"@example.invalid",paid?"PLUS":"FREE",paid?"cus_fixture_"+id:null,paid?"sub_fixture_"+id:null,paid?"active":null]);
 await db.query("INSERT INTO sessions (user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[id,createHash("sha256").update(token).digest("hex")]);
}
try{
 await createUser(id,token);await createUser(existing,existingToken,true);
 for(const locale of ["de","en"]){
  const res=await fetch(new URL("/preise",base),{headers:auth(token,locale)});
  const html=await res.text();assert.equal(res.status,200);
  assert.ok(html.includes(locale==="de"?"Jahresbuchung derzeit nicht verfügbar":"Annual subscriptions currently unavailable"));
  assert.ok(html.includes(locale==="de"?"Neue Webbuchungen derzeit nicht verfügbar":"New web subscriptions currently unavailable"));
  assert.doesNotMatch(html,/href="[^"]*billing\/checkout/);
  assert.ok(!html.includes("tel:"));
 }
 for(const interval of ["monthly","yearly"]){
  const res=await fetch(new URL("/app/billing/checkout?plan=PLUS&interval="+interval,base),{headers:auth(token)});
  const html=await res.text();assert.equal(res.status,200);assert.ok(html.includes("Neue Buchung derzeit nicht verfügbar"));
  assert.ok(!html.includes('name="termsAccepted"'));assert.ok(!html.includes("tel:"));
 }
 const m=JSON.parse(readFileSync(".next/server/server-reference-manifest.json","utf8"));
 const match=Object.entries(m.node).find(([_,data])=>JSON.stringify(data).includes("createCheckoutAction"));
 assert.ok(match,"compiled createCheckoutAction server action");
 for(const interval of ["monthly","yearly","unknown"]){
  const form=new FormData();for(const [k,v] of Object.entries({["$ACTION_ID_"+match[0]]:"",plan:"PLUS",interval,termsAccepted:"on",withdrawalAcknowledged:"on",earlyPerformanceRequested:"on"}))form.append(k,v);
  const post=await fetch(new URL("/app/billing/checkout?plan=PLUS&interval=monthly",base),{method:"POST",body:form,redirect:"manual",headers:{...auth(token),Origin:base.origin}});
  assert.equal(post.status,303,await post.text());
  const location=post.headers.get("location")||"";assert.match(location,/^\/preise\?billingError=/);
 }
 const paid=await fetch(new URL("/preise",base),{headers:auth(existingToken)});
 assert.ok((await paid.text()).includes("Abo &amp; Tarif verwalten"));
 const existingSettings=await fetch(new URL("/app/settings",base),{headers:auth(existingToken)});
 assert.equal(existingSettings.status,200);assert.ok((await existingSettings.text()).includes("Abo, Rechnungen &amp; Zahlung verwalten"));
 const res=await db.query("SELECT count(*)::int AS count FROM billing_consents WHERE user_id=ANY($1::uuid[])",[[id,existing]]);
 assert.equal(res.rows[0].count,0);
 const old=(await db.query("SELECT stripe_subscription_id,subscription_status FROM users WHERE id=$1",[existing])).rows[0];assert.equal(old.stripe_subscription_id,"sub_fixture_"+existing);assert.equal(old.subscription_status,"active");
 console.log("PASS DE/EN price pause, direct monthly/annual GET, forged actual server action POST rejects all intervals, zero consent records, existing portal and subscription unchanged.");
} finally { await db.query("DELETE FROM users WHERE id=ANY($1::uuid[])",[[id,existing]]);await db.end(); }
