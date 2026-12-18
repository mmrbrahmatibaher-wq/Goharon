import type { CheckoutQuote, SuggestionSource } from "@/lib/maison/payments/catalog";
import type { GatewayOffer } from "@/lib/maison/payments/geo";
import type { Payable } from "@/lib/maison/types";

export type SandboxStatus = "pending" | "success" | "failed" | "cancelled" | "refunded";

export type SandboxPaymentView = {
  id: string;
  saleId: string;
  status: SandboxStatus;
  statusLabel: string;
  method: string;
  methodLabel: string;
  billingCountry: string;
  billingCountryName: string;
  shippingCountry: string | null;
  currency: string;
  amountCents: number;
  invoiceLabel: string;
  displayAmount: number;
  displayLabel: string;
  instrumentLabel: string | null;
  payerLabel: string | null;
  failureReason: string | null;
  createdAt: string;
  decidedAt: string | null;
};

export type SandboxPaymentAdmin = SandboxPaymentView & {
  email: string;
  title: string;
  lotNo: string | null;
  merchantCountry: string;
  suggestedCountry: string | null;
};

export type DeliveryMethod = "in_person" | "remote";

export type DeliveryView = {
  method: DeliveryMethod;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string;
  country: string;
  countryName: string;
};

export type CheckoutDesk = {
  sale: Payable;
  merchantCountry: string;
  merchantName: string;
  merchantNote: string;
  suggestedCountry: string;
  suggestionSource: SuggestionSource;
  suggestionNote: string;
  detectedCountry: string | null;
  detectedCountryName: string | null;
  detectedCity: string | null;
  continent: string | null;
  continentName: string | null;
  gateway: GatewayOffer | null;
  accountCountry: string | null;
  prefillName: string;
  prefillPhone: string;
  countries: { code: string; name: string }[];
  quote: CheckoutQuote;
  delivery: DeliveryView | null;
  payments: SandboxPaymentView[];
};

export type SandboxResult = {
  payment: SandboxPaymentView;
  sale: Payable;
  payments: SandboxPaymentView[];
};
