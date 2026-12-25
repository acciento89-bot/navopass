import { randomUUID, createHash, randomBytes } from "node:crypto";
import { domainToASCII } from "node:url";
import nodemailer from "nodemailer";

/** One canonical mailbox only; reject SMTP address lists, groups, display names and controls. */
export function canonicalNoticeEmail(input:unknown) {
  if(typeof input!=="string" || /[\r\n\x00-\x1f\x7f]/.test(input) || input.length>320) return null;
  const trimmed=input.trim();const parts=trimmed.split("@");if(parts.length!==2)return null;
  const [local,rawDomain]=parts;
  if(!local||local.length>64||!/^[-A-Za-z0-9.!#$%&'*+/=?^_`{|}~]+$/.test(local)||local.startsWith(".")||local.endsWith(".")||local.includes(".."))return null;
  if(/[\s/:\\?#<>,;@]/.test(rawDomain))return null;
  const domain=domainToASCII(rawDomain).toLowerCase();
  if(!domain||domain.length>253||!domain.includes(".")||domain.split(".").some(part=>!part||part.length>63||! /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part)))return null;
  const result=local.toLowerCase()+"@"+domain;
  return result.length<=254?result:null;
}

export function validNoticeDate(date:unknown):date is string {
  if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const value=new Date(date+"T12:00:00Z");
  return !Number.isNaN(value.getTime())&&value.toISOString().slice(0,10)===date;
}

function safeSender(raw:string) {
  if(/[\r\n\x00-\x1f\x7f]/.test(raw))return null;
  const plain=canonicalNoticeEmail(raw);
  if(plain)return {address:plain,name:""};
  const match=raw.match(/^([A-Za-z0-9ÄÖÜäöüß ._-]{1,80}) <([^<>]+)>$/);
  const address=match?canonicalNoticeEmail(match[2]):null;
  return address&&match?{address,name:match[1].trim()}:null;
}
export function contractSmtpConfig(env:Record<string,string|undefined>=process.env) {
  const host=env.SMTP_HOST?.trim()||"", port=Number(env.SMTP_PORT||587);
  const sender=safeSender(env.SMTP_FROM||""),operator=canonicalNoticeEmail(env.SUPPORT_EMAIL||"support@kamilunavo.com");
  if(!host||/[\s/\\]/.test(host)||!Number.isInteger(port)||port<1||port>65535||!sender||!operator||!env.SMTP_USER||!env.SMTP_PASS)return null;
  if(env.SMTP_SECURE && !/^(?:true|false|1|0|yes|no|on|off)$/i.test(env.SMTP_SECURE))return null;
  const secure=env.SMTP_SECURE? /^(true|1|yes|on)$/i.test(env.SMTP_SECURE):port===465;
  const loopback=["127.0.0.1","::1","localhost"].includes(host.toLowerCase());
  return {host,port,sender,operator,secure,requireTLS:!secure&&!loopback,user:env.SMTP_USER,pass:env.SMTP_PASS};
}
export function createContractSmtpTransport(env:Record<string,string|undefined>=process.env) {
  const config=contractSmtpConfig(env);if(!config)return null;
  const transport=nodemailer.createTransport({host:config.host,port:config.port,secure:config.secure,requireTLS:config.requireTLS,auth:{user:config.user,pass:config.pass},tls:{rejectUnauthorized:true,minVersion:"TLSv1.2"},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000});
  return { operator:config.operator,verify:()=>transport.verify(),send:async(mail:Mail)=>{
    const address=canonicalNoticeEmail(mail.to);if(!address)throw Error("Invalid single recipient");
    const result=await transport.sendMail({from:config.sender,to:{name:"",address},subject:mail.subject,text:mail.text});
    if(result.accepted.length!==1||result.rejected.length)throw Error("Single recipient not accepted");
    return result;
  }};
}
export function noticeRequestFields() {return {requestId:randomUUID(),receiptNonce:randomBytes(32).toString("base64url")};}
export function parseNoticeRequest(form:FormData) {
  const id=form.get("noticeRequestId"),nonce=form.get("receiptNonce");
  if(id===null&&nonce===null)return noticeRequestFields(); // legacy already-open form still accepts declaration
  if(typeof id!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||typeof nonce!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(nonce))return null;
  return {requestId:id.toLowerCase(),receiptNonce:nonce};
}
export const noticeHash=(value:string)=>createHash("sha256").update(value).digest("hex");
/** A public declaration is evidence of receipt, never authorization to modify billing. */
export type NoticeKind = "cancellation" | "withdrawal";
export type NoticeRow = {
  id: string; email: string; consumer_name?: string; contract_label: string;
  notice_locale: "de" | "en"; requested_at: string | Date;
  requested_end_mode?: string; requested_end_date?: string | null;
  cancellation_kind?: string; reason?: string | null;
  confirmation_sent_at: string | Date | null; support_notified_at: string | Date | null;
  confirmed_end_date?: string | null; verified_recipient?: string | null; reviewed_at?: string | Date | null; final_confirmation_sent_at?:string | Date | null;
};
type Mail = { to: string; subject: string; text: string };
type Query = { query: (sql: string, values: unknown[]) => Promise<{rows: NoticeRow[]}> };
const tables = { cancellation:"cancellation_requests",withdrawal:"withdrawal_requests" } as const;

export function buildNoticeMessages(kind: NoticeKind, row: NoticeRow, operator: string) {
  const en = row.notice_locale === "en";
  const tr = (de:string, english:string) => en ? english : de;
  const withdrawal = kind === "withdrawal";
  const label = withdrawal ? tr("Widerrufserklärung", "Withdrawal notice") : tr("Kündigungserklärung", "Cancellation notice");
  const instant = new Date(row.requested_at);
  const local = new Intl.DateTimeFormat(en ? "en-GB" : "de-DE", {dateStyle:"full",timeStyle:"long",timeZone:"Europe/Berlin"}).format(instant);
  const end = row.requested_end_mode==="IMMEDIATE" ? tr("Sofort", "Immediately") : row.requested_end_mode==="DATE" ? row.requested_end_date || "" : tr("Zum nächstmöglichen Zeitpunkt", "Earliest possible date");
  const lines = [
    tr("NavoPass – Eingangsbestätigung", "NavoPass – Receipt confirmation"),
    tr("Deine Erklärung ist eingegangen. Der Eingang ist unabhängig vom anschließenden Vertragsabgleich dokumentiert.", "Your declaration has been received. Receipt is recorded independently of subsequent contract verification."),
    tr("Vorgang", "Reference")+": "+row.id,
    tr("Eingang", "Received")+": "+local+" ("+instant.toISOString()+")",
    tr("Vertrag", "Contract")+": "+row.contract_label,
    tr("E-Mail", "Email")+": "+row.email,
    tr("Erklärung", "Declaration")+": "+label,
    ...(withdrawal ? [tr("Name", "Name")+": "+(row.consumer_name||"")] : [
      tr("Art", "Type")+": "+(row.cancellation_kind==="EXTRAORDINARY"?tr("Außerordentlich","Extraordinary"):tr("Ordentlich","Ordinary")),
      tr("Gewünschtes Ende", "Requested end")+": "+end,
      ...(row.cancellation_kind==="EXTRAORDINARY" && row.reason ? [tr("Angegebener Grund","Reason provided")+": "+row.reason] : [])
    ]),
    tr("Vertragszuordnung und weitere Folgen werden unverzüglich geprüft. Diese Bestätigung enthält keine Aussage über den Bestand eines Kontos oder Abonnements.", "Contract matching and further consequences will be reviewed without delay. This receipt does not disclose whether an account or subscription exists."),
    "Kamilunavo · NavoPass · support@kamilunavo.com"
  ];
  const verified=canonicalNoticeEmail(row.verified_recipient);
  const endDate=row.confirmed_end_date;
  const final=kind==="cancellation"&&verified&&validNoticeDate(endDate)&&row.reviewed_at ? {
    to:verified,subject:tr("NavoPass – Bestätigung des Beendigungszeitpunkts","NavoPass – Confirmation of termination date")+" · "+row.id.slice(0,8),
    text:[tr("Deine Kündigung wurde dem Vertrag unabhängig zugeordnet. Dies ist die gesonderte Bestätigung des tatsächlichen Beendigungszeitpunkts.","Your cancellation has been independently matched to the contract. This is separate confirmation of the actual termination date."),
    tr("Vorgang","Reference")+": "+row.id,tr("Vertrag","Contract")+": "+row.contract_label,tr("Eingang der Erklärung","Notice received")+": "+instant.toISOString(),
    tr("Bestätigtes Vertragsende","Confirmed contract end")+": "+endDate,tr("Geprüft am","Reviewed at")+": "+new Date(row.reviewed_at).toISOString(),
    "Kamilunavo · NavoPass · support@kamilunavo.com"].join("\n")
  }:null;
  return {
    final,
    confirmation:{to:row.email,subject:label+" · "+row.id.slice(0,8),text:lines.join("\n")},
    operator:{to:operator,subject:"NavoPass · Vertragsprüfung · "+row.id.slice(0,8),text:"Neuer Vorgang zur Vertragsprüfung: "+kind+"\nVorgangsnummer: "+row.id+"\nEingang: "+instant.toISOString()+"\nBitte den geschützten Vorgang in der Operator-Warteschlange unverzüglich prüfen."}
  };
}

/** Claim each channel atomically; no open DB transaction while talking to SMTP.
 * Stale claims expire; only their exact token can finalize. Delivery remains at-least-once. */
export async function deliverPendingNotice(db: Query, kind: NoticeKind, id: string, send:(mail:Mail)=>Promise<unknown>, operator:string) {
  const table=tables[kind];
  const channels=[
    {name:"confirmation",sent:"confirmation_sent_at",claim:"confirmation_claim_token",lease:"confirmation_lease_until",guard:""},
    {name:"operator",sent:"support_notified_at",claim:"operator_claim_token",lease:"operator_lease_until",guard:""},
    ...(kind==="cancellation"?[{name:"final",sent:"final_confirmation_sent_at",claim:"final_claim_token",lease:"final_lease_until",guard:" AND confirmed_end_date IS NOT NULL AND verified_recipient IS NOT NULL AND reviewed_at IS NOT NULL"}]:[])
  ] as const;
  for(const channel of channels) {
    const token=randomUUID();
    const result=await db.query("UPDATE "+table+" SET "+channel.claim+"=$2,"+channel.lease+"=now()+interval '5 minutes' WHERE id=$1 AND "+channel.sent+" IS NULL AND ("+channel.lease+" IS NULL OR "+channel.lease+"<now())"+channel.guard+" RETURNING *",[id,token]);
    const row=result.rows[0];if(!row)continue;
    const message=buildNoticeMessages(kind,row,operator)[channel.name as "confirmation"|"operator"|"final"];
    let success=false;
    try{if(message&&canonicalNoticeEmail(message.to)){await send(message);success=true;}}catch{/* retry after claim release */}
    await db.query("UPDATE "+table+" SET "+channel.claim+"=NULL,"+channel.lease+"=NULL"+(success?","+channel.sent+"=now()":"")+" WHERE id=$1 AND "+channel.claim+"=$2",[id,token]);
  }
  const row=(await db.query("SELECT * FROM "+table+" WHERE id=$1",[id])).rows[0];
  return {found:!!row,confirmation:Boolean(row?.confirmation_sent_at),operator:Boolean(row?.support_notified_at),final:kind!=="cancellation"||!row?.confirmed_end_date||Boolean(row?.final_confirmation_sent_at)};
}
