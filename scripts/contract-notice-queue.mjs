/** Restricted operator CLI; never exposed as a web endpoint. No billing-provider calls. */
import pg from "pg";
import { canonicalNoticeEmail, createContractSmtpTransport, deliverPendingNotice, validNoticeDate } from "../lib/contract-notice-mail.ts";
const url=process.env.DATABASE_URL;
// The deployed web container already receives the individual DB_* variables.
// Do not print or duplicate credentials; no fallback to an unrelated database.
const config=url?{connectionString:url}:{
  host:process.env.DB_HOST,port:Number(process.env.DB_PORT||5432),
  database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD
};
if(!url&&(!config.host||!config.database||!config.user||!config.password||!Number.isInteger(config.port)))throw Error("Explicit database configuration required");
pg.types.setTypeParser(1082,value=>value);
const pool=new pg.Pool({...config,max:2});
const args=process.argv.slice(2);
const tables={cancellation:"cancellation_requests",withdrawal:"withdrawal_requests"};
const val=flag=>args.includes(flag)?args[args.indexOf(flag)+1]:null;
const validId=id=>/^[-0-9a-f]{36}$/i.test(id||"");
function transportOrFail(){const t=createContractSmtpTransport();if(!t)throw Error("Explicit valid single-recipient SMTP configuration required");return t}
try {
 if (args[0]==="--inspect") {
   const [,kind,id]=args;
   if (!Object.hasOwn(tables,kind)||!validId(id)) throw Error("Specify --inspect cancellation|withdrawal UUID");
   const fields=kind==="withdrawal"?"consumer_name,email,contract_label,reviewed_at,reviewed_by,verification_reference,verified_recipient":"email,contract_label,cancellation_kind,reason,requested_end_mode,requested_end_date,confirmed_end_date,verified_recipient,reviewed_at,reviewed_by,verification_reference,final_confirmation_sent_at";
   const result=await pool.query("SELECT id,requested_at,processing_status,processing_note,confirmation_sent_at,support_notified_at,"+fields+" FROM "+tables[kind]+" WHERE id=$1",[id]);
   console.log(JSON.stringify(result.rows,null,2));
 } else if(args[0]==="--confirm-cancellation"){
   // Operator has verified contract, contact and independently determined actual end.
   // No provider lookup, mutation or inferred date is performed here.
   const id=args[1], end=val("--end"), email=canonicalNoticeEmail(val("--verified-email")), operator=val("--operator"), reference=val("--verification-reference");
   if(!validId(id)||!validNoticeDate(end)||!email||!operator||operator.length>120||!reference||reference.length>200||!args.includes("--confirm-independent-verification"))throw Error("Require --confirm-cancellation UUID --end YYYY-MM-DD --verified-email ADDRESS --operator ID --verification-reference REF --confirm-independent-verification");
   const result=await pool.query("UPDATE cancellation_requests SET reviewed_at=now(),reviewed_by=$2,verification_reference=$3,confirmed_end_date=$4,verified_recipient=$5,processing_status='REVIEWED_END_CONFIRMED' WHERE id=$1 AND processing_status='REVIEW_REQUIRED' AND confirmed_end_date IS NULL AND lower(email)=$5 RETURNING id",[id,operator,reference,end,email]);
   if(!result.rowCount){
     const prior=await pool.query("SELECT id FROM cancellation_requests WHERE id=$1 AND confirmed_end_date=$2 AND verified_recipient=$3 AND reviewed_at IS NOT NULL",[id,end,email]);
     if(!prior.rowCount)throw Error("No matching pending cancellation or conflicting reviewed result. Investigate independently.");
   }
   const transport=createContractSmtpTransport();
   if(!transport){console.log(JSON.stringify({recorded:true,finalDelivery:"pending"}));process.exitCode=2;}
   else {
     const outcome=await deliverPendingNotice(pool,"cancellation",id,transport.send,transport.operator);
     console.log(JSON.stringify({recorded:true,finalDelivery:outcome.final?"sent":"pending"}));
     if(!outcome.final)process.exitCode=2;
   }
 } else if(args[0]==="--complete-withdrawal"){
   // Only the authorised operator can record independently verified handling.
   // The public receipt stays independent; no provider lookup/mutation or inferred refund happens here.
   const id=args[1],email=canonicalNoticeEmail(val("--verified-email")),operator=val("--operator"),reference=val("--verification-reference");
   if(!validId(id)||!email||!operator||operator.length>120||!reference||reference.length>200||!args.includes("--confirm-independent-verification"))throw Error("Require --complete-withdrawal UUID --verified-email ADDRESS --operator ID --verification-reference REF --confirm-independent-verification");
   const result=await pool.query("UPDATE withdrawal_requests SET reviewed_at=now(),reviewed_by=$2,verification_reference=$3,verified_recipient=$4,processing_status='REVIEWED_COMPLETED' WHERE id=$1 AND processing_status='REVIEW_REQUIRED' AND reviewed_at IS NULL AND lower(email)=$4 RETURNING id",[id,operator,reference,email]);
   if(!result.rowCount){
     const prior=await pool.query("SELECT id FROM withdrawal_requests WHERE id=$1 AND reviewed_by=$2 AND verification_reference=$3 AND verified_recipient=$4 AND processing_status='REVIEWED_COMPLETED'",[id,operator,reference,email]);
     if(!prior.rowCount)throw Error("No matching pending withdrawal or conflicting review. Investigate independently.");
   }
   console.log(JSON.stringify({recorded:true}));
 } else if (args[0]==="--deliver") {
   const since=val("--since");
   if (!since||Number.isNaN(Date.parse(since))) throw Error("Specify --deliver --since ISO timestamp for intended deployment window");
   const transport=transportOrFail();
   let sent=0,pending=0;
   for(const [kind,table] of Object.entries(tables)) {
     const window=kind==="cancellation"?"(requested_at >= $1 OR reviewed_at >= $1)":"requested_at >= $1";
     const pendingFinal=kind==="cancellation"?" OR (confirmed_end_date IS NOT NULL AND final_confirmation_sent_at IS NULL)":"";
     const records=await pool.query("SELECT id FROM "+table+" WHERE "+window+" AND (confirmation_sent_at IS NULL OR support_notified_at IS NULL"+pendingFinal+") ORDER BY requested_at LIMIT 100",[since]);
     for(const {id} of records.rows) {
       try {
         const outcome=await deliverPendingNotice(pool,kind,id,transport.send,transport.operator);
         if(outcome.confirmation&&outcome.operator&&outcome.final)sent++;else pending++;
       } catch {pending++}
     }
   }
   console.log(JSON.stringify({complete:sent,stillPending:pending}));
   if(pending)process.exitCode=2;
 } else if(args.length===0) {
   for(const [kind,table] of Object.entries(tables)) {
     const final=kind==="cancellation"?",(confirmed_end_date IS NOT NULL AND final_confirmation_sent_at IS NULL) AS final_pending":"";
     const pendingFinal=kind==="cancellation"?" OR (confirmed_end_date IS NOT NULL AND final_confirmation_sent_at IS NULL)":"";
     const result=await pool.query("SELECT id,requested_at,processing_status, (confirmation_sent_at IS NULL) AS confirmation_pending,(support_notified_at IS NULL) AS operator_notification_pending"+final+" FROM "+table+" WHERE processing_status='REVIEW_REQUIRED' OR confirmation_sent_at IS NULL OR support_notified_at IS NULL"+pendingFinal+" ORDER BY requested_at LIMIT 100");
     console.log(JSON.stringify({kind,rows:result.rows},null,2));
   }
 } else throw Error("Use no arguments, --inspect kind UUID, --deliver --since ISO, or --confirm-cancellation/--complete-withdrawal with independently verified data.");
}finally{await pool.end()}
