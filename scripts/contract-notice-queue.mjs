/** Restricted operator CLI, never exposed as a web endpoint. No billing-provider calls.
 * Default: pending-review queue IDs/timestamps only; inspect one record explicitly.
 * Delivery retries require explicit --deliver --since ISO and configured SMTP.
 */
import pg from "pg";
import nodemailer from "nodemailer";
import { deliverPendingNotice } from "../lib/contract-notice-mail.ts";
const url=process.env.DATABASE_URL;
if (!url) throw Error("Set explicit DATABASE_URL for the intended environment");
pg.types.setTypeParser(1082,value=>value);
const pool=new pg.Pool({connectionString:url,max:2});
const args=process.argv.slice(2);
const tables={cancellation:"cancellation_requests",withdrawal:"withdrawal_requests"};
try {
 if (args[0]==="--inspect") {
   const [,kind,id]=args;
   if (!Object.hasOwn(tables,kind)||!/^[-0-9a-f]{36}$/i.test(id||"")) throw Error("Specify --inspect cancellation|withdrawal UUID");
   const fields=kind==="withdrawal"?"consumer_name,email,contract_label":"email,contract_label,cancellation_kind,reason,requested_end_mode,requested_end_date";
   const result=await pool.query("SELECT id,requested_at,processing_status,processing_note,confirmation_sent_at,support_notified_at,"+fields+" FROM "+tables[kind]+" WHERE id=$1",[id]);
   console.log(JSON.stringify(result.rows,null,2));
 } else if (args[0]==="--deliver") {
   const since=args[args.indexOf("--since")+1];
   if (!args.includes("--since")||!since||Number.isNaN(Date.parse(since))) throw Error("Specify --deliver --since ISO timestamp for the intended deployment window");
   const {SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASS,SMTP_FROM,SUPPORT_EMAIL}=process.env;
   if(!SMTP_HOST||!SMTP_PORT||!SMTP_USER||!SMTP_PASS||!SMTP_FROM||!SUPPORT_EMAIL) throw Error("Explicit SMTP and operator email configuration required");
   const port=Number(SMTP_PORT);
   const transport=nodemailer.createTransport({host:SMTP_HOST,port,secure:process.env.SMTP_SECURE==="true",auth:{user:SMTP_USER,pass:SMTP_PASS},requireTLS: port===587,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000});
   let sent=0,pending=0;
   for(const [kind,table] of Object.entries(tables)) {
     const records=await pool.query("SELECT id FROM "+table+" WHERE requested_at >= $1 AND (confirmation_sent_at IS NULL OR support_notified_at IS NULL) ORDER BY requested_at LIMIT 100",[since]);
     for(const {id} of records.rows) {
       const client=await pool.connect();
       try {
         await client.query("BEGIN");
         const outcome=await deliverPendingNotice(client,kind,id,msg=>transport.sendMail({from:SMTP_FROM,...msg}),SUPPORT_EMAIL);
         await client.query("COMMIT");
         if(outcome.confirmation&&outcome.operator)sent++;else pending++;
       } catch {await client.query("ROLLBACK");pending++} finally {client.release()}
     }
   }
   console.log(JSON.stringify({complete:sent,stillPending:pending}));
   if(pending)process.exitCode=2;
 } else if(args.length===0) {
   for(const [kind,table] of Object.entries(tables)) {
     const result=await pool.query("SELECT id,requested_at,processing_status, (confirmation_sent_at IS NULL) AS confirmation_pending,(support_notified_at IS NULL) AS operator_notification_pending FROM "+table+" WHERE processing_status='REVIEW_REQUIRED' OR confirmation_sent_at IS NULL OR support_notified_at IS NULL ORDER BY requested_at LIMIT 100");
     console.log(JSON.stringify({kind,rows:result.rows},null,2));
   }
 } else throw Error("Use no arguments, --inspect kind UUID, or --deliver --since ISO");
}finally{await pool.end()}
