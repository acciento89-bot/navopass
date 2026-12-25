"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { normalizeEmail } from "@/lib/auth";
import { query } from "@/lib/db";
import { deliverContractNotice } from "@/lib/contract-notice-delivery";

function value(formData: FormData, key: string, max = 1000) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function fail(message: string): never {
  redirect(`/vertrag-widerrufen?error=${encodeURIComponent(message)}`);
}

export async function submitWithdrawalAction(formData: FormData) {
  const en = value(formData, "locale", 2) === "en";
  const honeypot = value(formData, "companyWebsite", 200);
  if (honeypot) fail(en ? "Please retry without the Website field." : "Bitte erneut ohne das Website-Feld senden.");

  const consumerName = value(formData, "consumerName", 160);
  const email = normalizeEmail(value(formData, "email", 320));
  const contractLabel = value(formData, "contractLabel", 120) || "NavoPass-Abo";

  if (consumerName.length < 2) fail(en ? "Please enter your name." : "Bitte gib deinen Namen an.");
  if (!email.includes("@") || email.startsWith("@") || email.endsWith("@")) fail(en ? "Please enter a valid email address." : "Bitte gib eine gültige E-Mail-Adresse an.");

  const receiptToken = randomBytes(32).toString("base64url");
  const note = en ? "Your withdrawal notice has been received. Contract matching and further consequences will be reviewed without delay; receipt is documented independently of that review." : "Deine Widerrufserklärung ist eingegangen. Vertragszuordnung und weitere Folgen werden unverzüglich geprüft; der Eingang ist unabhängig davon dokumentiert.";
  const inserted = await query<{id:string}>(
    `INSERT INTO withdrawal_requests (consumer_name,email,contract_label,receipt_token_hash,processing_status,processing_note,notice_locale)
     VALUES ($1,$2,$3,$4,'REVIEW_REQUIRED',$5,$6) RETURNING id`,
    [consumerName,email,contractLabel,hash(receiptToken),note,en?"en":"de"]
  );
  after(() => deliverContractNotice("withdrawal",inserted.rows[0].id));
  redirect(`/vertrag-widerrufen/bestaetigung?token=${encodeURIComponent(receiptToken)}`);
}
