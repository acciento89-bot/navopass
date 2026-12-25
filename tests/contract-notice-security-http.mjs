import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID,randomBytes,createHash } from "node:crypto";
import { readFileSync,writeFileSync,unlinkSync } from "node:fs";
import { spawn,spawnSync } from "node:child_process";
const base=new URL(process.env.APP_URL||"http://invalid"),dbURL=new URL(process.env.DATABASE_URL||"postgres://invalid");
// Only a disposable, deliberately configured loopback fixture; NEVER a deployment database.
assert.equal(process.env.NAVOPASS_NOTICE_TEST_ENABLE,"synthetic-only");
assert.equal(base.hostname,"127.0.0.1");assert.equal(base.protocol,"http:");assert.ok(Number(base.port)>=1024);
assert.equal(dbURL.hostname,"127.0.0.1");assert.ok(Number(dbURL.port)>=1024);assert.match(dbURL.pathname,/^\/navopass_contract_fixture(?:[0-9]+)?$/);
assert.equal(process.env.SMTP_HOST,"127.0.0.1");assert.ok(Number(process.env.SMTP_PORT)>=1024);assert.equal(process.env.SMTP_USER,"fixture");assert.equal(process.env.SMTP_PASS,"fixture");assert.equal(process.env.SUPPORT_EMAIL,"operator@example.invalid");assert.ok(!process.env.STRIPE_SECRET_KEY);
pg.types.setTypeParser(1082,value=>value);
const db=new pg.Client({connectionString:dbURL.href});await db.connect();
const fixture=process.env.FIXTURE;assert.ok(fixture&&fixture.startsWith("/"),"explicit disposable fixture directory required");
const start=new Date().toISOString();
const email="retry-"+randomUUID()+"@example.invalid";
const path="/vertrag-kuendigen";
async function seedVictim(mail) {
 const id=randomUUID(), sub="sub_synthetic_"+id;
 await db.query("INSERT INTO users (id,email,name,password_hash,email_verified_at,plan,stripe_customer_id,stripe_subscription_id,subscription_status) VALUES ($1,$2,'SYNTHETIC Customer','fixture-only',now(),'PLUS',$3,$4,'active')",[id,mail,"cus_synthetic_"+id,sub]);
 return (await db.query("SELECT id,plan,stripe_subscription_id,subscription_status FROM users WHERE id=$1",[id])).rows[0];
}
const victim=await seedVictim(email);
async function getForm(route=path){
 const html=await (await fetch(new URL(route,base),{headers:{"Accept-Language":"de"}})).text();
 const action=html.match(/name="(\$ACTION_ID_[a-z0-9]+)"/);
 const field=n=>html.match(new RegExp('name="'+n+'" value="([^"]+)"'))?.[1]||html.match(new RegExp('value="([^"]+)" name="'+n+'"'))?.[1];
 assert.ok(action&&field("noticeRequestId")&&field("receiptNonce"),"rendered generated request fields");
 return {action:action[1],noticeRequestId:field("noticeRequestId"),receiptNonce:field("receiptNonce")};
}
const fields={email,contractLabel:"NavoPass Plus",companyWebsite:"",locale:"de",cancellationKind:"ORDINARY",requestedEndMode:"NEXT_POSSIBLE",reason:""};
async function submit(form,body,route=path){
 const data=new FormData();for(const [k,v] of Object.entries({[form.action]:"",noticeRequestId:form.noticeRequestId,receiptNonce:form.receiptNonce,...body}))data.append(k,v);
 const res=await fetch(new URL(route,base),{method:"POST",body:data,redirect:"manual",headers:{Origin:base.origin,"Accept-Language":"de"}});
 assert.equal(res.status,303,await res.text());return res.headers.get("location")||"";
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const form=await getForm();
const pair=await Promise.all([submit(form,fields),submit(form,fields)]);
assert.equal(pair[0],pair[1]);assert.match(pair[0],/bestaetigung\?token=/);
const conflict=await submit(form,{...fields,contractLabel:"NavoPass Family"});
assert.match(conflict,/error=/);
for(const invalid of ["one@example.invalid,two@example.invalid","display <one@example.invalid>","group:one@example.invalid;","one@example.invalid\r\nBcc: other@example.invalid"]){
 assert.match(await submit(await getForm(),{...fields,email:invalid}),/error=/);
}
let row;
for(let i=0;i<30;i++){
 const res=await db.query("SELECT * FROM cancellation_requests WHERE notice_request_id=$1",[form.noticeRequestId]);assert.equal(res.rowCount,1);row=res.rows[0];
 if(row.confirmation_sent_at&&row.support_notified_at)break;await pause(300);
}
assert.ok(row.confirmation_sent_at&&row.support_notified_at);assert.equal(row.confirmed_end_date,null);
assert.equal(row.user_id,null);assert.equal(row.stripe_subscription_id,null);
let messages=readFileSync(fixture+"/mail.jsonl","utf8").trim().split("\n").map(l=>JSON.parse(l));
assert.equal(messages.filter(x=>x.recipients.includes(email)).length,1);
const cli=["--experimental-strip-types","scripts/contract-notice-queue.mjs"];
const confirm=["--confirm-cancellation",row.id,"--end","2027-01-19","--verified-email",email,"--operator","FIXTURE","--verification-reference","fixture-independent-review","--confirm-independent-verification"];
const invalid=[...confirm];invalid[invalid.indexOf("--verified-email")+1]="wrong@example.invalid";
assert.notEqual(spawnSync(process.execPath,[...cli,...invalid],{env:process.env}).status,0);
writeFileSync(fixture+"/fail-consumer","fixture");
const first=spawnSync(process.execPath,[...cli,...confirm],{env:process.env,encoding:"utf8"});
assert.equal(first.status,2,first.stdout+first.stderr);
let final=(await db.query("SELECT confirmed_end_date,reviewed_at,final_confirmation_sent_at FROM cancellation_requests WHERE id=$1",[row.id])).rows[0];
assert.equal(final.confirmed_end_date,"2027-01-19");assert.ok(final.reviewed_at);assert.equal(final.final_confirmation_sent_at,null);
unlinkSync(fixture+"/fail-consumer");
const retry=spawnSync(process.execPath,[...cli,"--deliver","--since",start],{env:process.env,encoding:"utf8"});
assert.equal(retry.status,0,retry.stdout+retry.stderr);assert.match(retry.stdout,/"complete":1/);
final=(await db.query("SELECT final_confirmation_sent_at FROM cancellation_requests WHERE id=$1",[row.id])).rows[0];assert.ok(final.final_confirmation_sent_at);
assert.equal(spawnSync(process.execPath,[...cli,...confirm],{env:process.env}).status,0);
const changed=[...confirm];changed[changed.indexOf("--end")+1]="2027-02-19";assert.notEqual(spawnSync(process.execPath,[...cli,...changed],{env:process.env}).status,0);
messages=readFileSync(fixture+"/mail.jsonl","utf8").trim().split("\n").map(l=>JSON.parse(l));
const consumer=messages.filter(x=>x.recipients.includes(email));assert.equal(consumer.length,2);assert.ok(consumer.some(x=>x.data.includes("2027-01-19")));
const receipt=await (await fetch(new URL(pair[0],base))).text();assert.ok(!receipt.includes("2027-01-19"),"anonymous bearer does not disclose independently verified account facts");
const withdrawalPath="/vertrag-widerrufen", withdrawalForm=await getForm(withdrawalPath), withdrawalEmail="withdraw-"+randomUUID()+"@example.invalid";
const wdVictim=await seedVictim(withdrawalEmail);
const wd={email:withdrawalEmail,consumerName:"Forged Synthetic Name",contractLabel:"NavoPass Family",companyWebsite:"",locale:"en"};
const wdPair=await Promise.all([submit(withdrawalForm,wd,withdrawalPath),submit(withdrawalForm,wd,withdrawalPath)]);
assert.equal(wdPair[0],wdPair[1]);assert.match(wdPair[0],/bestaetigung\?token=/);
assert.match(await submit(withdrawalForm,{...wd,consumerName:"Different Fixture"},withdrawalPath),/error=/);
assert.match(await submit(await getForm(withdrawalPath),{...wd,email:"one@example.invalid,two@example.invalid"},withdrawalPath),/error=/);
for(let i=0;i<30;i++){
 const result=await db.query("SELECT * FROM withdrawal_requests WHERE notice_request_id=$1",[withdrawalForm.noticeRequestId]);assert.equal(result.rowCount,1);
 if(result.rows[0].confirmation_sent_at&&result.rows[0].support_notified_at)break;await pause(300);
}
const forgedWd=(await db.query("SELECT * FROM withdrawal_requests WHERE notice_request_id=$1",[withdrawalForm.noticeRequestId])).rows[0];
assert.ok(forgedWd.confirmation_sent_at&&forgedWd.support_notified_at);assert.equal(forgedWd.user_id,null);assert.equal(forgedWd.stripe_subscription_id,null);assert.equal(forgedWd.processing_status,"REVIEW_REQUIRED");
const wreview=["--complete-withdrawal",forgedWd.id,"--verified-email",withdrawalEmail,"--operator","FIXTURE","--verification-reference","fixture-independent-withdrawal-review","--confirm-independent-verification"];
assert.notEqual(spawnSync(process.execPath,[...cli,...wreview.slice(0,-1)],{env:process.env}).status,0);
assert.equal(spawnSync(process.execPath,[...cli,...wreview],{env:process.env}).status,0);
assert.equal(spawnSync(process.execPath,[...cli,...wreview],{env:process.env}).status,0);
const wfinal=(await db.query("SELECT processing_status,reviewed_at,verified_recipient,user_id,stripe_subscription_id FROM withdrawal_requests WHERE id=$1",[forgedWd.id])).rows[0];
assert.equal(wfinal.processing_status,"REVIEWED_COMPLETED");assert.equal(wfinal.verified_recipient,withdrawalEmail);assert.equal(wfinal.user_id,null);assert.equal(wfinal.stripe_subscription_id,null);
for(const v of [victim,wdVictim])assert.deepEqual((await db.query("SELECT id,plan,stripe_subscription_id,subscription_status FROM users WHERE id=$1",[v.id])).rows[0],v);
for(const [loc,kind,noticeRow,sub] of [[pair[0],"cancellation",row,victim.stripe_subscription_id],[wdPair[0],"withdrawal",forgedWd,wdVictim.stripe_subscription_id]]){
 const rec=await fetch(new URL(loc,base));assert.equal(rec.status,200);assert.ok(!(await rec.text()).includes(sub));
 const token=new URL(loc,base).searchParams.get("token");
 const download=await fetch(new URL("/api/"+kind+"-receipt?token="+encodeURIComponent(token),base));assert.equal(download.status,200);assert.match(download.headers.get("content-disposition")||"",/attachment/i);const txt=await download.text();assert.ok(txt.includes(noticeRow.id)&&!txt.includes(sub));
}
console.log("PASS forged email of TWO real synthetic active-subscription users: unchanged user/plan/Stripe fields, no receipt account or provider binding, verified operator withdrawal completion, durable downloadable receipts.");
const wdMails=readFileSync(fixture+"/mail.jsonl","utf8").trim().split("\n").map(l=>JSON.parse(l));assert.equal(wdMails.filter(x=>x.recipients.includes(withdrawalEmail)).length,1);

const leaseEmail="lease-"+randomUUID()+"@example.invalid",leaseId=randomUUID(),leaseToken=randomUUID();
await db.query("INSERT INTO cancellation_requests (id,email,contract_label,cancellation_kind,requested_end_mode,receipt_token_hash,processing_status,support_notified_at,confirmation_claim_token,confirmation_lease_until) VALUES ($1,$2,'SYNTHETIC Fixture','ORDINARY','NEXT_POSSIBLE',$3,'REVIEW_REQUIRED',now(),$4,now()+interval '5 minutes')",[leaseId,leaseEmail,createHash("sha256").update(randomBytes(32)).digest("hex"),leaseToken]);
const locked=spawnSync(process.execPath,[...cli,"--deliver","--since",start],{env:process.env,encoding:"utf8"});
assert.equal(locked.status,2);
assert.equal((await db.query("SELECT confirmation_claim_token FROM cancellation_requests WHERE id=$1",[leaseId])).rows[0].confirmation_claim_token,leaseToken);
await db.query("UPDATE cancellation_requests SET confirmation_lease_until=now()-interval '1 second' WHERE id=$1",[leaseId]);
async function worker(){return new Promise(resolve=>{const p=spawn(process.execPath,[...cli,"--deliver","--since",start],{env:process.env,stdio:"ignore"});p.on("exit",resolve);});}
await Promise.all([worker(),worker()]);
assert.ok((await db.query("SELECT confirmation_sent_at FROM cancellation_requests WHERE id=$1",[leaseId])).rows[0].confirmation_sent_at);
messages=readFileSync(fixture+"/mail.jsonl","utf8").trim().split("\n").map(l=>JSON.parse(l));
assert.equal(messages.filter(x=>x.recipients.includes(leaseEmail)).length,1);
console.log("PASS concurrent exact replay, divergent payload refusal, single-mailbox rejection, verified final date persisted + failed/retried second receipt, conflicting date refusal, live claim respected and expired lease reclaimed once across concurrent workers.");
await db.end();
