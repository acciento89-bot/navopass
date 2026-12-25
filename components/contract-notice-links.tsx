import Link from "next/link";
import { getLocale } from "@/lib/i18n";
export async function ContractNoticeLinks() {
  const en = await getLocale()==="en";
  return <nav className="contract-notice-links" aria-label={en?"Contract management":"Vertragsfunktionen"}>
    <Link href="/vertrag-widerrufen">{en?"Withdraw from contract":"Vertrag widerrufen"}</Link>
    <Link href="/vertrag-kuendigen">{en?"Cancel contracts here":"Verträge hier kündigen"}</Link>
  </nav>;
}
