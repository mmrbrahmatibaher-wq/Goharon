/** Buyer-picked sandbox methods. The server accepts only this list. */
export const PAY_CHOICES = [
  { id: "mastercard", label: "Mastercard", method: "card" },
  { id: "visa", label: "Visa", method: "card" },
  { id: "apple_pay", label: "Apple Pay", method: "apple_pay" },
  { id: "amex", label: "American Express", method: "card" },
  { id: "paypal", label: "PayPal", method: "paypal" },
  { id: "ideal", label: "iDEAL", method: "ideal" },
  { id: "google_pay", label: "Google Pay", method: "google_pay" },
] as const;

export type PayChoiceId = (typeof PAY_CHOICES)[number]["id"];

export function isPayChoice(value: string): value is PayChoiceId {
  return PAY_CHOICES.some((item) => item.id === value);
}

export function payChoice(value: string | null | undefined) {
  if (!value) return null;
  return PAY_CHOICES.find((item) => item.id === value) ?? null;
}
