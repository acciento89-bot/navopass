"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { normalizeEmail } from "@/lib/auth";
import { query } from "@/lib/db";
import { deliverContractNotice } from "@/lib/contract-notice-delivery";

type CancellationKind = "ORDINARY" | "EXTRAORDINARY";
type EndMode = "NEXT_POSSIBLE" | "IMMEDIATE" | "DATE";

function value(formData: FormData, key: string, max = 1000) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function fail(message: string): never {
  redirect(`/vertrag-kuendigen?error=${encodeURIComponent(message)}`);
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}

export async function submitCancellationAction(formData: FormData) {
  const en = value(formData, "locale", 2) === "en";
  const honeypot = value(formData, "companyWebsite", 200);
  if (honeypot) fail(en ? "Please retry without the Website field." : "Bitte erneut ohne das Website-Feld senden.");

  const email = normalizeEmail(value(formData, "email", 320));
  const contractLabel = value(formData, "contractLabel", 120) || "NavoPass-Abo";
  const rawKind = value(formData, "cancellationKind", 30);
  const kind: CancellationKind = rawKind === "EXTRAORDINARY" ? "EXTRAORDINARY" : "ORDINARY";
  const reason = kind === "EXTRAORDINARY" ? value(formData, "reason", 2000) : "";
  const rawEndMode = value(formData, "requestedEndMode", 30);
  const endMode: EndMode = rawEndMode === "IMMEDIATE" ? "IMMEDIATE" : rawEndMode === "DATE" ? "DATE" : "NEXT_POSSIBLE";
  const requestedDate = endMode === "DATE" ? value(formData, "requestedEndDate", 20) : "";

  if (!email.includes("@") || email.startsWith("@") || email.endsWith("@")) fail(en ? "Please enter the email address for your NavoPass contract." : "Bitte gib die E-Mail-Adresse deines NavoPass-Vertrags an.");
  if (kind === "EXTRAORDINARY" && reason.length < 3) fail(en ? "Please state the reason for an extraordinary cancellation." : "Bitte gib bei einer außerordentlichen Kündigung den Kündigungsgrund an.");
  if (endMode === "DATE" && !validDate(requestedDate)) fail(en ? "Please enter a valid requested end date." : "Bitte gib ein gültiges gewünschtes Beendigungsdatum an.");

  const receiptToken = randomBytes(32).toString("base64url");
  const note = en ? "Your cancellation notice has been received; contract matching and consequences will be reviewed without delay. Receipt remains documented with the submitted date and requested end." : "Deine Kündigungserklärung ist eingegangen; Vertragszuordnung und Folgen werden unverzüglich geprüft. Der Eingang bleibt mit Datum und gewünschtem Ende dokumentiert.";
  const inserted = await query<{id:string}>(
    `INSERT INTO cancellation_requests (email,contract_label,cancellation_kind,reason,requested_end_mode,requested_end_date,receipt_token_hash,processing_status,processing_note,notice_locale)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'REVIEW_REQUIRED',$8,$9) RETURNING id`,
    [email,contractLabel,kind,reason||null,endMode,requestedDate||null,tokenHash(receiptToken),note,en?"en":"de"]
  );
  after(() => deliverContractNotice("cancellation",inserted.rows[0].id));
  redirect(`/vertrag-kuendigen/bestaetigung?token=${encodeURIComponent(receiptToken)}`);
}
