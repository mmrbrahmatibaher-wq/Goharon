export type FieldKey =
  | "metal"
  | "karat"
  | "metalWeight"
  | "ringSize"
  | "chainLength"
  | "gemstone"
  | "gemWeight"
  | "gemNature"
  | "treatment"
  | "laboratory"
  | "certificateNo"
  | "brand"
  | "condition"
  | "era"
  | "provenance"
  | "setPieces";

export type CategoryId =
  | "rings"
  | "necklaces"
  | "bracelets"
  | "earrings"
  | "brooches"
  | "watches"
  | "gemstones"
  | "metals"
  | "antique"
  | "sets"
  | "other";

export type Category = {
  id: CategoryId;
  fa: string;
  en: string;
  blurb: string;
  image: string;
  subs: { id: string; fa: string }[];
  fields: FieldKey[];
};

const jewelFields: FieldKey[] = [
  "metal",
  "karat",
  "metalWeight",
  "gemstone",
  "gemWeight",
  "gemNature",
  "treatment",
  "laboratory",
  "certificateNo",
  "brand",
  "condition",
];

export const CATEGORIES: Category[] = [
  {
    id: "rings",
    fa: "Rings",
    en: "Rings",
    blurb: "Gold, diamonds, bridal, and signed pieces.",
    image: "/maison/ring.jpg",
    subs: [
      { id: "gold-ring", fa: "Gold rings" },
      { id: "diamond-ring", fa: "Diamond rings" },
      { id: "bridal", fa: "Engagement and wedding rings" },
      { id: "mens-womens", fa: "Rings for men and women" },
      { id: "brand-ring", fa: "Signed and collectible rings" },
      { id: "gem-ring", fa: "Gem-set rings" },
    ],
    fields: ["ringSize", ...jewelFields],
  },
  {
    id: "necklaces",
    fa: "Necklaces & Pendants",
    en: "Necklaces & Pendants",
    blurb: "Chains, pendants, and rare necklaces.",
    image: "/maison/necklace.jpg",
    subs: [
      { id: "gold-necklace", fa: "Gold necklaces" },
      { id: "diamond-necklace", fa: "Diamond necklaces" },
      { id: "pearl-necklace", fa: "Pearl necklaces" },
      { id: "pendant", fa: "Gold and gem-set pendants" },
      { id: "luxury-necklace", fa: "Signed luxury necklaces" },
      { id: "historic-necklace", fa: "Historic necklaces" },
    ],
    fields: ["chainLength", ...jewelFields],
  },
  {
    id: "bracelets",
    fa: "Bracelets & Bangles",
    en: "Bracelets & Bangles",
    blurb: "Bangles, chains, and gem-set bracelets.",
    image: "/maison/bangle.jpg",
    subs: [
      { id: "gold-bracelet", fa: "Gold bracelets" },
      { id: "bangle", fa: "Gold bangles" },
      { id: "gem-bracelet", fa: "Diamond and gem bracelets" },
      { id: "chain-bracelet", fa: "Chain bracelets" },
      { id: "brand-bracelet", fa: "Signed bracelets" },
      { id: "antique-bracelet", fa: "Antique bracelets" },
    ],
    fields: jewelFields,
  },
  {
    id: "earrings",
    fa: "Earrings",
    en: "Earrings",
    blurb: "Gold, diamonds, emerald, and signed earrings.",
    image: "/maison/earrings.jpg",
    subs: [
      { id: "gold-ear", fa: "Gold earrings" },
      { id: "diamond-ear", fa: "Diamond earrings" },
      { id: "colored-ear", fa: "Emerald, ruby, and sapphire" },
      { id: "pearl-ear", fa: "Pearl earrings" },
      { id: "brand-ear", fa: "Signed and antique earrings" },
    ],
    fields: jewelFields,
  },
  {
    id: "brooches",
    fa: "Brooches",
    en: "Brooches",
    blurb: "Pins and clips from high jewelry.",
    image: "/maison/earrings.jpg",
    subs: [{ id: "clip", fa: "Clips and brooches" }],
    fields: jewelFields,
  },
  {
    id: "watches",
    fa: "Watches",
    en: "Watches",
    blurb: "Gold and gem-set watches.",
    image: "/maison/signed-gold.jpg",
    subs: [
      { id: "jewelry-watch", fa: "Jewelry watches" },
      { id: "gold-watch", fa: "Gold watches" },
    ],
    fields: jewelFields,
  },
  {
    id: "gemstones",
    fa: "Loose Gemstones",
    en: "Loose Gemstones",
    blurb: "Stones offered unset, natural or laboratory-grown.",
    image: "/maison/gems.jpg",
    subs: [
      { id: "diamond-loose", fa: "Natural and laboratory diamonds" },
      { id: "ruby", fa: "Ruby" },
      { id: "sapphire", fa: "Sapphire" },
      { id: "emerald", fa: "Emerald" },
      { id: "alex-spinel", fa: "Alexandrite and spinel" },
      { id: "tourmaline", fa: "Tourmaline, aquamarine, and topaz" },
      { id: "pearl-loose", fa: "Natural and cultured pearls" },
      { id: "rare", fa: "Rare and collectible stones" },
    ],
    fields: [
      "gemstone",
      "gemWeight",
      "gemNature",
      "treatment",
      "laboratory",
      "certificateNo",
      "condition",
    ],
  },
  {
    id: "metals",
    fa: "Gold & Precious Metals",
    en: "Gold & Precious Metals",
    blurb: "Bars, coins, platinum, and metal lots.",
    image: "/maison/bullion.jpg",
    subs: [
      { id: "bullion", fa: "Bullion and gold bars" },
      { id: "coin", fa: "Gold coins" },
      { id: "melt", fa: "Melt gold, where the rules allow" },
      { id: "collectible-gold", fa: "Collectible gold" },
      { id: "platinum-palladium", fa: "Platinum and palladium" },
      { id: "wrought", fa: "Wrought precious metal" },
    ],
    fields: ["metal", "karat", "metalWeight", "condition", "brand"],
  },
  {
    id: "antique",
    fa: "Antique & Collectible",
    en: "Antique & Collectible",
    blurb: "History, brooches, tiaras, and provenance.",
    image: "/maison/tiara.jpg",
    subs: [
      { id: "historic", fa: "Historic jewels" },
      { id: "brooch", fa: "Brooches and pins" },
      { id: "tiara", fa: "Tiaras and ceremonial jewels" },
      { id: "vintage-brand", fa: "Vintage signed jewels" },
      { id: "provenance", fa: "Documented provenance" },
    ],
    fields: [...jewelFields, "era", "provenance"],
  },
  {
    id: "sets",
    fa: "Jewelry Sets",
    en: "Jewelry Sets",
    blurb: "Parures, necklace and earring suites.",
    image: "/maison/parure.jpg",
    subs: [
      { id: "gold-set", fa: "Gold suites" },
      { id: "neck-ear", fa: "Necklace and earring sets" },
      { id: "ring-bracelet", fa: "Ring and bracelet sets" },
      { id: "diamond-suite", fa: "Diamond parures" },
      { id: "bespoke-set", fa: "Signed and bespoke suites" },
    ],
    fields: ["setPieces", ...jewelFields],
  },
  {
    id: "other",
    fa: "Other Fine Jewelry",
    en: "Other Fine Jewelry",
    blurb: "Anklets, men's jewels, cufflinks, and objects.",
    image: "/maison/cuff.jpg",
    subs: [
      { id: "anklet", fa: "Gold anklets" },
      { id: "mens", fa: "Men's jewelry" },
      { id: "cufflinks", fa: "Cufflinks" },
      { id: "watch", fa: "Gem-set watches" },
      { id: "object", fa: "Gold and gem objects" },
    ],
    fields: jewelFields,
  },
];

export const METALS = [
  { value: "yellow-gold", label: "Yellow gold" },
  { value: "white-gold", label: "White gold" },
  { value: "rose-gold", label: "Rose gold" },
  { value: "platinum", label: "Platinum" },
  { value: "palladium", label: "Palladium" },
];

export const KARATS = [
  { value: "18", label: "18k" },
  { value: "21", label: "21k" },
  { value: "22", label: "22k" },
  { value: "24", label: "24k" },
  { value: "950", label: "Platinum 950" },
];

export const GEMS = [
  { value: "diamond", label: "Diamond" },
  { value: "ruby", label: "Ruby" },
  { value: "sapphire", label: "Sapphire" },
  { value: "emerald", label: "Emerald" },
  { value: "alexandrite", label: "Alexandrite" },
  { value: "spinel", label: "Spinel" },
  { value: "tourmaline", label: "Tourmaline" },
  { value: "aquamarine", label: "Aquamarine" },
  { value: "topaz", label: "Topaz" },
  { value: "pearl", label: "Pearl" },
  { value: "other", label: "Other" },
];

export const NATURES = [
  { value: "natural", label: "Natural" },
  { value: "lab", label: "Laboratory-grown" },
];

export const TREATMENTS = [
  { value: "none", label: "No treatment stated" },
  { value: "heated", label: "Heated" },
  { value: "oiled", label: "Oiled" },
  { value: "filled", label: "Filled" },
  { value: "unknown", label: "Not stated" },
];

export const CERTS = [
  { value: "certified", label: "Certified" },
  { value: "uncertified", label: "Uncertified" },
  { value: "pending", label: "Pending review" },
];

export const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "preowned", label: "Pre-owned" },
  { value: "antique", label: "Antique" },
];

export const BRANDS = [
  { value: "independent", label: "Unsigned / no brand" },
  { value: "cartier", label: "Cartier" },
  { value: "graff", label: "Graff" },
  { value: "bvlgari", label: "Bvlgari" },
  { value: "vancleef", label: "Van Cleef & Arpels" },
  { value: "tiffany", label: "Tiffany & Co." },
  { value: "winston", label: "Harry Winston" },
  { value: "chopard", label: "Chopard" },
  { value: "mikimoto", label: "Mikimoto" },
  { value: "buccellati", label: "Buccellati" },
  { value: "pamp", label: "PAMP Suisse" },
];

export const LABS = [
  { value: "GIA", label: "GIA" },
  { value: "SSEF", label: "SSEF" },
  { value: "Gubelin", label: "Gübelin" },
  { value: "GRS", label: "GRS" },
  { value: "IGI", label: "IGI" },
  { value: "HRD", label: "HRD" },
  { value: "AGS", label: "AGS" },
  { value: "other", label: "Another laboratory" },
];

export const PHASES: { value: string; label: string }[] = [
  { value: "live", label: "Live" },
  { value: "upcoming", label: "Upcoming" },
  { value: "ended", label: "Closed — result being confirmed" },
  { value: "sold", label: "Sold" },
  { value: "unsold", label: "Unsold" },
  { value: "draft", label: "Draft" },
];

export function categoryById(id: string | undefined): Category | undefined {
  return CATEGORIES.find((item) => item.id === id);
}

export function brandIdentity(
  value: string | null | undefined,
): { name: string; path: string } | null {
  if (!value || value === "independent") return null;
  const found = BRANDS.find((item) => item.value === value);
  if (!found) return null;
  return { name: found.label, path: `/brands/${found.value}.png` };
}

export function phaseLabel(phase: string): string {
  return PHASES.find((item) => item.value === phase)?.label ?? phase;
}

export function subcategoryLabel(category: string, sub: string): string {
  return categoryById(category)?.subs.find((item) => item.id === sub)?.fa ?? sub;
}
