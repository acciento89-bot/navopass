import { isMailConfigured } from "@/lib/mailer";
import { contractSmtpConfig } from "@/lib/contract-notice-mail";
import { isStripeCheckoutConfigured, isStripeWebhookConfigured } from "@/lib/stripe";
import type { Plan } from "@/lib/plan-config";
import { evaluateWebCheckoutGate } from "@/lib/web-checkout-policy";
export function webCheckoutGate(plan: Exclude<Plan,"FREE">, interval: "monthly"|"yearly") {
  return evaluateWebCheckoutGate(interval,{
    businessPhone:process.env.BUSINESS_PHONE,
    mailConfigured:isMailConfigured() && Boolean(contractSmtpConfig()),
    stripeConfigured:isStripeCheckoutConfigured(plan,interval)&&isStripeWebhookConfigured(),
    monthlyReview:process.env.NAVOPASS_MONTHLY_TERMS_REVIEW,
    approval:process.env.NAVOPASS_WEB_CHECKOUT_APPROVAL,
  });
}
