/** A public declaration is evidence of receipt, never authorization to modify billing. */
export type NoticeKind = "cancellation" | "withdrawal";
export type NoticeRow = {
  id: string; email: string; consumer_name?: string; contract_label: string;
  notice_locale: "de" | "en"; requested_at: string | Date;
  requested_end_mode?: string; requested_end_date?: string | null;
  cancellation_kind?: string; reason?: string | null;
  confirmation_sent_at: string | Date | null; support_notified_at: string | Date | null;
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
  return {
    confirmation:{to:row.email,subject:label+" · "+row.id.slice(0,8),text:lines.join("\n")},
    operator:{to:operator,subject:"NavoPass · Vertragsprüfung · "+row.id.slice(0,8),text:"Neuer Vorgang zur Vertragsprüfung: "+kind+"\nVorgangsnummer: "+row.id+"\nEingang: "+instant.toISOString()+"\nBitte den geschützten Vorgang in der Operator-Warteschlange unverzüglich prüfen."}
  };
}

/** Call inside a database transaction: lock a single persisted notice, send each pending message independently.
 * SMTP acceptance + DB commit is at-least-once, not exactly-once. A failed delivery stays pending. */
export async function deliverPendingNotice(db: Query, kind: NoticeKind, id: string, send:(mail:Mail)=>Promise<unknown>, operator:string) {
  const table=tables[kind];
  const result=await db.query("SELECT * FROM "+table+" WHERE id=$1 FOR UPDATE",[id]);
  const row=result.rows[0];
  if (!row) return {found:false,confirmation:false,operator:false};
  const msgs=buildNoticeMessages(kind,row,operator);
  let confirmed=Boolean(row.confirmation_sent_at), notified=Boolean(row.support_notified_at);
  if (!confirmed) {
    try { await send(msgs.confirmation); confirmed=true; } catch { /* Persisted pending row is retriable. */ }
    if (confirmed) await db.query("UPDATE "+table+" SET confirmation_sent_at=now() WHERE id=$1",[id]);
  }
  if (!notified) {
    try { await send(msgs.operator); notified=true; } catch { /* Operator queue remains durable. */ }
    if (notified) await db.query("UPDATE "+table+" SET support_notified_at=now() WHERE id=$1",[id]);
  }
  return {found:true,confirmation:confirmed,operator:notified};
}
