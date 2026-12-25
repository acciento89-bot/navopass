import { transaction } from "@/lib/db";
import { isMailConfigured, sendMail } from "@/lib/mailer";
import { deliverPendingNotice, type NoticeKind, type NoticeRow } from "@/lib/contract-notice-mail";

export async function deliverContractNotice(kind:NoticeKind,id:string) {
  if (!isMailConfigured()) return;
  const operator=process.env.SUPPORT_EMAIL?.trim() || "support@kamilunavo.com";
  try {
    await transaction(client=>deliverPendingNotice({query:async(sql,values)=>client.query<NoticeRow>(sql,values)},kind,id,sendMail,operator));
  } catch {
    // The transaction's durable declaration remains queued; retry from operator tooling.
    console.error("NavoPass contract notice delivery remains pending", {kind,id});
  }
}
