/** Policy gate for NEW paid web contracts only. An explicit deployment attestation is not a legal certification. */
export type WebCheckoutConditions={
  businessPhone?:string;
  mailConfigured:boolean;
  stripeConfigured:boolean;
  monthlyReview?:string;
  approval?:string;
};
export function normalizeBusinessPhone(input?:string) {
  // Syntax only: the operator must confirm ownership, business use and actual reachability.
  const value=(input||"").trim().replace(/[\s()-]/g,"");
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}
/** Deliberately non-configurable. Reopen only after implementing and testing immutable
 * contract evidence, signed checkout binding and durable receipt before access. */
function hasImmutableContractEvidence(): boolean { return false; }
export function evaluateWebCheckoutGate(interval:string,conditions:WebCheckoutConditions) {
  const businessPhone=normalizeBusinessPhone(conditions.businessPhone);
  if(interval!=="monthly")return {allowed:false as const,businessPhone,reason:interval==="yearly"?"annual-disabled":"invalid-interval"};
  if(!businessPhone)return {allowed:false as const,businessPhone,reason:"business-phone"};
  if(!conditions.mailConfigured)return {allowed:false as const,businessPhone,reason:"mail"};
  if(conditions.monthlyReview!=="monthly-termination-reviewed-v1")return {allowed:false as const,businessPhone,reason:"termination-review"};
  if(conditions.approval!=="web-b2c-checkout-approved-v1")return {allowed:false as const,businessPhone,reason:"approval"};
  if(!conditions.stripeConfigured)return {allowed:false as const,businessPhone,reason:"stripe"};
  if(!hasImmutableContractEvidence())return {allowed:false as const,businessPhone,reason:"contract-evidence-pending"};
  return {allowed:true as const,businessPhone,reason:null};
}
