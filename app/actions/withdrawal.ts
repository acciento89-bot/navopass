"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { canonicalNoticeEmail, parseNoticeRequest, noticeHash } from "@/lib/contract-notice-mail";
import { query } from "@/lib/db";
import { deliverContractNotice } from "@/lib/contract-notice-delivery";

function value(formData: FormData, key: string, max = 1000) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string): never {
  redirect(`/vertrag-widerrufen?error=${encodeURIComponent(message)}`);
}

export async function submitWithdrawalAction(formData: FormData) {
  const en = value(formData, "locale", 2) === "en";
  const honeypot = value(formData, "companyWebsite", 200);
  if (honeypot) fail(en ? "Please retry without the Website field." : "Bitte erneut ohne das Website-Feld senden.");

  const consumerName = value(formData, "consumerName", 160);
  const email = canonicalNoticeEmail(formData.get("email"));
  const contractLabel = value(formData, "contractLabel", 120) || "NavoPass-Abo";

  if (consumerName.length < 2) fail(en ? "Please enter your name." : "Bitte gib deinen Namen an.");
  if (!email) fail(en ? "Please enter a valid email address." : "Bitte gib eine gültige E-Mail-Adresse an.");

  const request = parseNoticeRequest(formData);
  if (!request) fail(en ? "Please open a new form and resubmit." : "Bitte öffne ein neues Formular und sende erneut.");
  const receiptToken = request.receiptNonce;
  const receiptHash = noticeHash(receiptToken);
  const note = en ? "Your withdrawal notice has been received. Contract matching and further consequences will be reviewed without delay; receipt is documented independently of that review." : "Deine Widerrufserklärung ist eingegangen. Vertragszuordnung und weitere Folgen werden unverzüglich geprüft; der Eingang ist unabhängig davon dokumentiert.";
  const payloadHash=noticeHash(JSON.stringify([consumerName,email,contractLabel,en?"en":"de"]));
  const inserted = await query<{id:string}>(
    `INSERT INTO withdrawal_requests (consumer_name,email,contract_label,receipt_token_hash,processing_status,processing_note,notice_locale,notice_request_id,payload_hash)
     VALUES ($1,$2,$3,$4,'REVIEW_REQUIRED',$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
    [consumerName,email,contractLabel,receiptHash,note,en?"en":"de",request.requestId,payloadHash]
  );
  const prior=inserted.rows[0] ?? (await query<{id:string}>("SELECT id FROM withdrawal_requests WHERE notice_request_id=$1 AND payload_hash=$2 AND receipt_token_hash=$3",[request.requestId,payloadHash,receiptHash])).rows[0];
  if(!prior)fail(en?"This request identifier was already used for a different notice. Open a new form.":"Diese Vorgangskennung wurde bereits für eine andere Erklärung verwendet. Bitte öffne ein neues Formular.");
  after(() => deliverContractNotice("withdrawal",prior.id));
  redirect(`/vertrag-widerrufen/bestaetigung?token=${encodeURIComponent(receiptToken)}`);
}
