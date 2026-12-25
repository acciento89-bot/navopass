import { query } from "@/lib/db";
import { createContractSmtpTransport, deliverPendingNotice, type NoticeKind, type NoticeRow } from "@/lib/contract-notice-mail";

export async function deliverContractNotice(kind:NoticeKind,id:string) {
  const transport=createContractSmtpTransport();
  if(!transport)return;
  try {
    await deliverPendingNotice({query:async(sql,values)=>query<NoticeRow>(sql,values)},kind,id,transport.send,transport.operator);
  } catch {
    // Persisted declaration stays pending; stale claims expire automatically.
    console.error("NavoPass contract notice delivery remains pending", {kind,id});
  }
}
