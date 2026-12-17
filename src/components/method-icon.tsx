import { Banknote, CreditCard, Landmark, Smartphone, Wallet, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  card: CreditCard,
  cartes_bancaires: CreditCard,
  unionpay: CreditCard,
  mada: CreditCard,
  paypal: Wallet,
  apple_pay: Smartphone,
  google_pay: Smartphone,
  alipay: Smartphone,
  wechat: Smartphone,
  klarna: Banknote,
  ideal: Landmark,
  bancontact: Landmark,
  sepa: Landmark,
  uk_bank: Landmark,
  ach: Landmark,
  sofort: Landmark,
  przelewy24: Landmark,
  blik: Smartphone,
  bizum: Smartphone,
  eps: Landmark,
  multibanco: Landmark,
  mbway: Smartphone,
  swish: Smartphone,
  vipps: Smartphone,
  mobilepay: Smartphone,
  twint: Smartphone,
  paynow: Smartphone,
  upi: Smartphone,
  pix: Landmark,
  spei: Landmark,
  fps: Landmark,
  local_transfer: Landmark,
};

export function MethodIcon({ id }: { id: string }) {
  const Icon = ICONS[id] ?? Landmark;
  return (
    <span className="flex size-11 shrink-0 items-center justify-center border border-line bg-ivory text-ink">
      <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
    </span>
  );
}
