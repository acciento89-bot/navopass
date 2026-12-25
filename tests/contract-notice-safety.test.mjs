import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("public contract notices persist review-required declarations without account lookup or payment-provider action", () => {
  for (const p of ["app/actions/cancellation.ts","app/actions/withdrawal.ts"]) {
    const source=read(p);
    assert.doesNotMatch(source,/getStripe|FROM users|stripe_subscription_id|\.subscriptions\./);
    assert.match(source,/REVIEW_REQUIRED/);
    assert.match(source,/deliverContractNotice/);
    assert.match(source,/notice_locale/);
  }
});
test("durable mail and operator notification are pending independently", async () => {
  const { buildNoticeMessages, deliverPendingNotice } = await import("../lib/contract-notice-mail.ts");
  const row={id:"fixture",email:"fixture@example.invalid",consumer_name:"Fixture Name",contract_label:"Fixture Plus",notice_locale:"en",requested_at:"2026-12-25T10:00:00Z",requested_end_mode:"NEXT_POSSIBLE",requested_end_date:null,cancellation_kind:"EXTRAORDINARY",reason:"Fixture reason",confirmation_sent_at:null,support_notified_at:null};
  const msgs=buildNoticeMessages("cancellation",row,"operator@example.invalid");
  assert.match(msgs.confirmation.text,/Fixture reason/);
  assert.match(msgs.confirmation.text,/2026-12-25T10:00:00.000Z/);
  assert.match(msgs.confirmation.text,/earliest possible/i);
  assert.doesNotMatch(msgs.operator.text,/fixture@example.invalid|Fixture reason|Fixture Name/);
  const updated=[]; const sends=[];
  const db={query:async(sql,values)=>{
    if(sql.startsWith("SELECT"))return{rows:[row]};
    if(sql.includes("RETURNING *")){ if(sql.includes("final_claim_token"))return{rows:[]};return{rows:[row]};}
    updated.push(sql);return{rows:[]};
  }};
  await deliverPendingNotice(db,"cancellation",row.id,async msg=>{sends.push(msg.to);if(msg.to===row.email)throw Error("sink failure")},"operator@example.invalid");
  assert.deepEqual(sends,["fixture@example.invalid","operator@example.invalid"]);
  assert.ok(updated.some(sql=>sql.includes("support_notified_at")));
  assert.ok(!updated.some(sql=>sql.includes("confirmation_sent_at")));
});
test("public contract access remains prominent across signed-in/auth/checkout surfaces", () => {
  assert.match(read("app/layout.tsx"),/<ContractNoticeLinks/);
  const links=read("components/contract-notice-links.tsx");
  assert.match(links,/\/vertrag-widerrufen/);assert.match(links,/\/vertrag-kuendigen/);
  assert.match(links,/Vertrag widerrufen/);assert.match(links,/Verträge hier kündigen/);
});
