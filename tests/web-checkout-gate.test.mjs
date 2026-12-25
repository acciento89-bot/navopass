import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("new web checkout fails closed even with flags until durable contract evidence is implemented; annual remains blocked",async()=>{
 const {evaluateWebCheckoutGate}=await import("../lib/web-checkout-policy.ts");
 const approved={businessPhone:"+491234567890",mailConfigured:true,stripeConfigured:true,monthlyReview:"monthly-termination-reviewed-v1",approval:"web-b2c-checkout-approved-v1"};
 const gate=(data=approved,interval="monthly")=>evaluateWebCheckoutGate(interval,data);
 assert.equal(gate().allowed,false,"operator attestations cannot replace missing contract evidence implementation");
 assert.equal(gate().reason,"contract-evidence-pending");
 for(const data of [{...approved,businessPhone:""},{...approved,businessPhone:"0123"},{...approved,mailConfigured:false},{...approved,stripeConfigured:false},{...approved,monthlyReview:"true"},{...approved,approval:"true"}])assert.equal(gate(data).allowed,false);
 assert.equal(gate(approved,"yearly").allowed,false);
 assert.equal(gate(approved,"unknown").allowed,false);
});
test("checkout action gates before SMTP verification, consent or Stripe and protects old subscription portal",()=>{
 const source=read("app/actions/billing.ts");
 const action=source.slice(source.indexOf("export async function createCheckoutAction"));
 assert.ok(action.indexOf("webCheckoutGate(")>=0);
 assert.ok(action.indexOf("webCheckoutGate(")<action.indexOf("verifyMailTransport("));
 assert.ok(action.indexOf("verifyMailTransport(")<action.indexOf("validateStripePrice("));
 assert.ok(action.indexOf("webCheckoutGate(")<action.indexOf("INSERT INTO billing_consents"));
 assert.match(source,/openBillingPortalAction/);
});
test("yearly option unavailable and same gate on direct checkout URL and pricing",()=>{
 const prices=read("app/preise/page.tsx"), checkout=read("app/app/billing/checkout/page.tsx");
 assert.match(prices,/Jahresbuchung derzeit nicht verfügbar/);
 assert.doesNotMatch(prices,/interval=yearly/);
 assert.match(checkout,/webCheckoutGate\(/);
 assert.match(checkout,/businessPhone/);
 assert.match(checkout,/monatlich kündbar/);
});
