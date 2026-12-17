import type { Authenticity, ImageKind } from "@/lib/maison/types";

/** Honest labels for what the visitor is looking at (QA CNT-01/02/05, H5). */
export const IMAGE_NOTE: Record<ImageKind, string | null> = {
  owner_photo: null,
  ai_illustration: "Illustrative image (AI-generated). It is not a photograph of this lot.",
  unknown_source: "Image source not yet documented. It may not show this exact lot.",
  reference: "Reference image only. It is not a photograph of the piece for sale.",
  missing: "Sale photograph not yet supplied by the consignor.",
};

export const AUTH_NOTE: Record<Authenticity, string> = {
  unverified: "Authenticity not verified by the house. No maker documents have been examined.",
  documents_received: "Documents received; verification by the house is pending.",
  verified: "Verified by the house.",
  reference_only: "Reference listing — not offered with any authenticity claim.",
};

