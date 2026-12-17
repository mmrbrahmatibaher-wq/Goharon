import type { PayChoiceId } from "@/lib/maison/payments/choices";

const MARK: Record<PayChoiceId, string> = {
  mastercard: "/pay/mastercard.png",
  visa: "/pay/visa.png",
  apple_pay: "/pay/apple-pay.png",
  amex: "/pay/amex.png",
  paypal: "/pay/paypal.png",
  ideal: "/pay/ideal.png",
  google_pay: "/pay/google-pay.png",
};

/** The brand marks shown beside each payment method. */
export function PayMark({ id }: { id: PayChoiceId }) {
  return <img src={MARK[id]} alt="" aria-hidden="true" draggable={false} className="h-8 w-auto max-w-[7.5rem] object-contain object-left" />;
}
