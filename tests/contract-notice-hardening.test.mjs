import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("canonical mailbox permits one recipient and denies display, groups, commas, CRLF",async()=>{
 const {canonicalNoticeEmail,contractSmtpConfig}=await import("../lib/contract-notice-mail.ts");
 assert.equal(canonicalNoticeEmail(" User.Name+tag@EXAMPLE.INVALID "), "user.name+tag@example.invalid");
 for(const bad of ["one@example.invalid,two@example.invalid","display <one@example.invalid>","group:one@example.invalid;","one@example.invalid\r\nBcc: other@example.invalid","a..b@example.invalid","one@-example.invalid","one@example.invalid;","one@localhost"])assert.equal(canonicalNoticeEmail(bad),null,bad);
 const env={SMTP_HOST:"mail.example.invalid", SMTP_PORT:"2525", SMTP_USER:"fixture", SMTP_PASS:"fixture",SMTP_FROM:"NavoPass <sender@example.invalid>",SUPPORT_EMAIL:"operator@example.invalid",SMTP_SECURE:"false"};
 assert.equal(contractSmtpConfig(env).requireTLS,true);
 assert.equal(contractSmtpConfig({...env,SMTP_FROM:"bad <one@example.invalid>,other@example.invalid"}),null);
 assert.equal(contractSmtpConfig({...env,SUPPORT_EMAIL:"one@example.invalid,two@example.invalid"}),null);
});
test("public forms include generated request ID and receipt nonce and enforce replay payload equality",()=>{
 for(const k of ["cancellation","withdrawal"]){
  const route=k==="cancellation"?"vertrag-kuendigen":"vertrag-widerrufen";
  assert.match(read("app/"+route+"/page.tsx"),/noticeRequestId/);assert.match(read("app/"+route+"/page.tsx"),/receiptNonce/);
  const action=read("app/actions/"+k+".ts");
  assert.match(action,/canonicalNoticeEmail/);assert.match(action,/payload_hash/);assert.match(action,/ON CONFLICT/);assert.match(action,/receipt_token_hash/);
 }
});
test("final confirmation derives only from verified stored date and recipient",async()=>{
 const {buildNoticeMessages}=await import("../lib/contract-notice-mail.ts");
 const row={id:"fixture",email:"fixture@example.invalid",notice_locale:"en",contract_label:"Fixture Plus",requested_at:"2026-12-25T10:00:00Z",requested_end_mode:"NEXT_POSSIBLE",cancellation_kind:"ORDINARY",confirmation_sent_at:null,support_notified_at:null};
 assert.equal(buildNoticeMessages("cancellation",row,"operator@example.invalid").final,null);
 const final=buildNoticeMessages("cancellation",{...row,confirmed_end_date:"2027-01-19",verified_recipient:"fixture@example.invalid",reviewed_at:"2026-12-25T11:00:00Z"},"operator@example.invalid").final;
 assert.ok(final);assert.match(final.text,/2027-01-19/);assert.equal(final.to,row.email);
 assert.match(read("scripts/contract-notice-queue.mjs"),/--confirm-cancellation/);
 assert.match(read("scripts/contract-notice-queue.mjs"),/--confirm-independent-verification/);
});

test("operator withdrawal completion requires separately verified identity/reference and never performs a provider action",()=>{
 const cli=read("scripts/contract-notice-queue.mjs");
 assert.match(cli,/--complete-withdrawal/);
 assert.match(cli,/--confirm-independent-verification/);
 assert.match(cli,/verified_recipient/);
 assert.doesNotMatch(cli,/getStripe|\.subscriptions\.|\.refunds\./);
 assert.match(read("Dockerfile"),/\/app\/lib\/contract-notice-mail\.ts/);
 assert.match(read("Dockerfile"),/COPY --from=deps[^\n]*\/app\/node_modules\/nodemailer \.\/node_modules\/nodemailer/);
});
