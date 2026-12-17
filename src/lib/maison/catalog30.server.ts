/**
 * High-jewelry catalogue. Each row is a maker’s published reference.
 * Amounts are US cents. A dollar figure taken from the maker’s own US page
 * is the opening bid. Every other opening is a house estimate; the lot text
 * quotes the price in the currency that was actually on the page.
 * Photographs are saved on this site. Goharon is not the maker and is not
 * affiliated with the maker. Metal weight in grams was not published.
 */
import type { Sql } from "@/lib/db";

type Piece = {
  ref: string;
  slug: string;
  title: string;
  category: string;
  sub: string;
  metal: "yellow-gold" | "white-gold";
  /** Colorless brilliant-cut diamond carats, the figure named in the spec. Not a sum. */
  ct: number;
  low: number;
  high: number;
  step: number;
  rare: boolean;
  board?: number;
  page: string;
  spec: string;
  price: string;
  /** page = the opening matches a US dollar price on the maker’s page. */
  dollar: "page" | "estimate";
  credit: string;
};

const MAKER = "Cartier";

const PIECES: Piece[] = [
  {
    ref: "CRH6044117",
    slug: "faune-et-flore-bracelet-colored-diamonds-crh6044117",
    title: "Faune et Flore de Cartier Bracelet, yellow, orange and brown diamonds",
    category: "bracelets",
    sub: "gem-bracelet",
    metal: "yellow-gold",
    ct: 7.55,
    low: 54_000_000,
    high: 60_000_000,
    step: 500_000,
    rare: true,
    board: 1,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-bracelet-yellow-orange-and-brown-diamonds-paved-CRH6044117",
    spec: "18k yellow gold (750/1000), set with 780 diamonds totaling 7.55 carats, 467 yellow, orange and brown diamonds totaling 3.81 carats, emeralds and onyx (for size 17).",
    price: "Cartier published £425,000.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH5000102",
    slug: "faune-et-flore-brooch-colored-diamonds-crh5000102",
    title: "Faune et Flore de Cartier Brooch, yellow, orange and brown diamonds",
    category: "brooches",
    sub: "clip",
    metal: "yellow-gold",
    ct: 1.41,
    low: 24_000_000,
    high: 27_000_000,
    step: 500_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-brooch-yellow-orange-and-brown-diamonds-paved-CRH5000102",
    spec: "18k yellow gold (750/1000), 106 diamonds totaling 1.41 carats and 199 yellow, orange and brown diamonds totaling 1.47 carats, with emeralds and onyx.",
    price: "Cartier published £190,000.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH8001099",
    slug: "faune-et-flore-earrings-colored-diamonds-crh8001099",
    title: "Faune et Flore de Cartier Earrings, yellow, orange and brown diamonds",
    category: "earrings",
    sub: "colored-ear",
    metal: "yellow-gold",
    ct: 0.84,
    low: 19_000_000,
    high: 21_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-earrings-yellow-orange-and-brown-diamonds-paved-CRH8001099",
    spec: "18k yellow gold (750/1000), 180 diamonds totaling 0.84 carats and 238 yellow, orange and brown diamonds totaling 1.32 carats, with emeralds and onyx.",
    price: "Cartier published £151,000.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4405900",
    slug: "faune-et-flore-ring-colored-diamonds-crh4405900",
    title: "Faune et Flore de Cartier Ring, yellow, orange and brown diamonds",
    category: "rings",
    sub: "gem-ring",
    metal: "yellow-gold",
    ct: 0.64,
    low: 17_800_000,
    high: 20_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-ring-yellow-orange-and-brown-diamonds-paved--CRH4405900",
    spec: "18k yellow gold (750/1000), 124 brilliant-cut diamonds totaling 0.64 carats and 200 yellow, orange and brown diamonds totaling 1.17 carats, with emeralds and onyx (for size 52).",
    price: "Cartier published £140,000.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4300800",
    slug: "faune-et-flore-ring-paved-crh4300800",
    title: "Faune et Flore de Cartier Ring, paved",
    category: "rings",
    sub: "gem-ring",
    metal: "white-gold",
    ct: 2.68,
    low: 11_500_000,
    high: 13_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-ring-paved-CRH4300800",
    spec: "Les Oiseaux Libérés ring, 18k white gold (750/1000), gray mother-of-pearl, emerald, sapphire, set with 447 brilliant-cut diamonds totaling 2.68 carats (for size 52).",
    price: "Cartier published 106,000€ in France and 99,000€ in Portugal.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4312100",
    slug: "faune-et-flore-ring-emerald-beads-crh4312100",
    title: "Faune et Flore de Cartier Ring, emerald beads",
    category: "rings",
    sub: "gem-ring",
    metal: "white-gold",
    ct: 1.01,
    low: 11_000_000,
    high: 12_500_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-ring-emerald-beads-paved-CRH4312100",
    spec: "Les Oiseaux Libérés ring, 18k white gold (750/1000), gray mother-of-pearl, emeralds, emerald beads, and 147 brilliant-cut diamonds totaling 1.01 carats (for size 52).",
    price: "Cartier published £96,000 in Britain and 101,000€ in Portugal.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRN8503300",
    slug: "faune-et-flore-earrings-paved-crn8503300",
    title: "Faune et Flore de Cartier Earrings, paved",
    category: "earrings",
    sub: "diamond-ear",
    metal: "white-gold",
    ct: 2.03,
    low: 12_400_000,
    high: 14_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-earrings-paved-CRN8503300",
    spec: "Les Oiseaux Libérés earrings, 18k white gold (750/1000). The maker’s sentence says each is set with 237 brilliant-cut diamonds totaling 2.03 carats, with emeralds and mother-of-pearl.",
    price: "Cartier published 115,000€ in the Netherlands.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH8000125",
    slug: "faune-et-flore-earrings-emerald-drops-crh8000125",
    title: "Faune et Flore de Cartier Earrings, emerald drops",
    category: "earrings",
    sub: "colored-ear",
    metal: "white-gold",
    ct: 0.96,
    low: 14_100_000,
    high: 16_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-earrings-emerald-drops-paved-CRH8000125",
    spec: "Les Oiseaux Libérés earrings, 18k white gold (750/1000), gray mother-of-pearl, emerald, sapphire, 2 drop-shaped emeralds, each set with 186 brilliant-cut diamonds totaling 0.96 carats.",
    price: "Cartier published AU$217,000 in Australia.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRN3109100",
    slug: "faune-et-flore-necklace-paved-crn3109100",
    title: "Faune et Flore de Cartier Necklace, paved",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 5.99,
    low: 16_400_000,
    high: 18_500_000,
    step: 200_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-paved--CRN3109100",
    spec: "18k white gold (750/1000), 456 brilliant-cut diamonds totaling 5.99 carats, with emeralds and mother-of-pearl.",
    price: "Cartier published 152,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRHP300100",
    slug: "faune-et-flore-necklace-emerald-drops-crhp300100",
    title: "Faune et Flore de Cartier Necklace, emerald drops",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 6.49,
    low: 41_400_000,
    high: 46_000_000,
    step: 500_000,
    rare: true,
    board: 2,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-emerald-drops-paved--CRHP300100",
    spec: "18k white gold (750/1000), 5 emerald drops, mother-of-pearl beaks, a sapphire eye, an emerald eye, and 899 brilliant-cut diamonds totaling 6.49 carats.",
    price: "Cartier published 383,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4371400",
    slug: "panthere-ring-emerald-crh4371400",
    title: "Panthère de Cartier Ring, emerald",
    category: "rings",
    sub: "gem-ring",
    metal: "white-gold",
    ct: 0.99,
    low: 11_000_000,
    high: 13_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-ring-emerald-paved--CRH4371400",
    spec: "The page title is a Panthère ring. The specification sentence names a [SUR]NATUREL ring in 18k white gold (750/1000), with emeralds, onyx, and 126 diamonds totaling 0.99 carats (for size 52).",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH8000738",
    slug: "panthere-earrings-emeralds-crh8000738",
    title: "Panthère de Cartier Earrings, emeralds",
    category: "earrings",
    sub: "colored-ear",
    metal: "white-gold",
    ct: 0.91,
    low: 10_900_000,
    high: 12_200_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-earrings-emeralds-paved-CRH8000738",
    spec: "The page title is Panthère earrings. The specification sentence names [SUR]NATUREL pendant earrings in 18k white gold (750/1000), with emeralds, onyx, and diamonds totaling 0.91 carats.",
    price: "Cartier published 101,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH8000740",
    slug: "panthere-earrings-emeralds-crh8000740",
    title: "Panthère de Cartier Earrings, emeralds",
    category: "earrings",
    sub: "colored-ear",
    metal: "white-gold",
    ct: 1.66,
    low: 18_500_000,
    high: 20_500_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-earrings-emeralds-paved-CRH8000740",
    spec: "The page title is Panthère earrings. The specification sentence names the same [SUR]NATUREL line in 18k white gold (750/1000), with emeralds, onyx, and diamonds totaling 1.66 carats.",
    price: "Cartier published 171,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH6034417",
    slug: "panthere-cuff-emerald-crh6034417",
    title: "Panthère de Cartier Cuff, emerald",
    category: "bracelets",
    sub: "gem-bracelet",
    metal: "white-gold",
    ct: 15.41,
    low: 44_100_000,
    high: 49_000_000,
    step: 500_000,
    rare: true,
    board: 3,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-cuff-emerald-paved-CRH6034417",
    spec: "The page title is a Panthère cuff. The specification sentence names a [SUR]NATUREL bracelet in 18k white gold (750/1000), with emeralds, onyx, and diamonds totaling 15.41 carats.",
    price: "Cartier published 408,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH7000679",
    slug: "panthere-necklace-cabochon-emerald-crh7000679",
    title: "Panthère de Cartier Necklace, cabochon emerald",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 10.59,
    low: 30_000_000,
    high: 36_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-necklace-cabochon-cut-emerald-paved--CRH7000679",
    spec: "The page title names a cabochon emerald. The specification sentence names a [SUR]NATUREL necklace in 18k white gold (750/1000), with emeralds, onyx, and diamonds totaling 10.59 carats.",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4385800",
    slug: "panthere-ring-emerald-crh4385800",
    title: "Panthère de Cartier Ring, emerald",
    category: "rings",
    sub: "gem-ring",
    metal: "white-gold",
    ct: 2.39,
    low: 16_000_000,
    high: 18_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/panthere-de-cartier-ring-emerald-paved--CRH4385800",
    spec: "The page title is a Panthère ring. The specification sentence names a [SUR]NATUREL ring in 18k white gold (750/1000), with emeralds, onyx, and 180 diamonds totaling 2.39 carats (for size 52).",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH4411000",
    slug: "faune-et-flore-ring-paved-crh4411000",
    title: "Faune et Flore de Cartier Ring, paved",
    category: "rings",
    sub: "gem-ring",
    metal: "white-gold",
    ct: 2.07,
    low: 14_700_000,
    high: 16_500_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-ring-paved-CRH4411000",
    spec: "18k white gold (750/1000), emerald, 2 emeralds, and 309 brilliant-cut diamonds totaling 2.07 carats (for size 52). Maximum width 20 mm.",
    price: "Cartier published 136,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH8001260",
    slug: "faune-et-flore-earrings-paved-crh8001260",
    title: "Faune et Flore de Cartier Earrings, paved",
    category: "earrings",
    sub: "diamond-ear",
    metal: "white-gold",
    ct: 1.85,
    low: 17_100_000,
    high: 19_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-earrings-paved-CRH8001260",
    spec: "18k white gold (750/1000), 4 emeralds, and, for the pair, 342 diamonds totaling 1.85 carats. Width 14.5 mm, outside diameter 29 mm.",
    price: "Cartier published 158,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH6045217",
    slug: "faune-et-flore-bracelet-paved-crh6045217",
    title: "Faune et Flore de Cartier Bracelet, paved",
    category: "bracelets",
    sub: "gem-bracelet",
    metal: "white-gold",
    ct: 9.62,
    low: 47_600_000,
    high: 53_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-bracelet-paved-CRH6045217",
    spec: "18k white gold (750/1000), 2 emeralds, and 843 brilliant-cut diamonds totaling 9.62 carats (for size 17). Maximum width 27 mm.",
    price: "Cartier published 441,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH7000716",
    slug: "faune-et-flore-necklace-paved-crh7000716",
    title: "Faune et Flore de Cartier Necklace, paved",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 21.05,
    low: 55_000_000,
    high: 65_000_000,
    step: 500_000,
    rare: true,
    board: 4,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-paved--CRH7000716",
    spec: "18k white gold (750/1000), emeralds, and 945 brilliant-cut diamonds totaling 21.05 carats. Reference CRH7001246 carries the same published stone sentence; the two references are listed separately.",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH7000715",
    slug: "faune-et-flore-necklace-emeralds-crh7000715",
    title: "Faune et Flore de Cartier Necklace, emeralds",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 15.15,
    low: 42_000_000,
    high: 48_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-emeralds-paved--CRH7000715",
    spec: "18k white gold (750/1000), emeralds, and 725 brilliant-cut diamonds totaling 15.15 carats. Reference CRH7001325 carries the same published stone sentence; the two references are listed separately.",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH5000146",
    slug: "fauna-and-flora-brooch-crh5000146",
    title: "Cartier Fauna and Flora Brooch",
    category: "brooches",
    sub: "clip",
    metal: "white-gold",
    ct: 1.65,
    low: 13_100_000,
    high: 15_000_000,
    step: 200_000,
    rare: false,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/cartier-fauna-and-flora-brooch-CRH5000146",
    spec: "18k white gold (750/1000), 2 emeralds, and 273 brilliant-cut diamonds totaling 1.65 carats. Height 39 mm, width 19 mm.",
    price: "Cartier published 121,000€.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH7001246",
    slug: "faune-et-flore-necklace-paved-crh7001246",
    title: "Faune et Flore de Cartier Necklace, paved",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 21.05,
    low: 55_000_000,
    high: 65_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-paved--CRH7001246",
    spec: "Cartier Fauna and Flora necklace, 18k white gold (750/1000), set with emeralds and 945 brilliant-cut diamonds totaling 21.05 carats. The Kuwait and Hong Kong pages publish this same sentence. Reference CRH7000716 publishes the same sentence and is a different reference.",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRH7001325",
    slug: "faune-et-flore-necklace-emeralds-crh7001325",
    title: "Faune et Flore de Cartier Necklace, emeralds",
    category: "necklaces",
    sub: "luxury-necklace",
    metal: "white-gold",
    ct: 15.15,
    low: 42_000_000,
    high: 48_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-nl/high-jewellery/jewelry/faune-et-flore-de-cartier-necklace-emeralds-paved-CRH7001325",
    spec: "Faune et Flore de Cartier necklace, 18k white gold (750/1000), set with emeralds and 725 brilliant-cut diamonds totaling 15.15 carats. The US page publishes this sentence. Reference CRH7000715 publishes the same sentence and is a different reference.",
    price: "No price was published on the pages consulted.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRWJPN0060",
    slug: "panthere-watch-medium-crwjpn0060",
    title: "Panthère de Cartier Watch, medium",
    category: "watches",
    sub: "gold-watch",
    metal: "yellow-gold",
    ct: 3.18,
    low: 5_250_000,
    high: 5_250_000,
    step: 100_000,
    rare: false,
    page: "https://www.cartier.com/en-us/watches/collections/panthere-de-cartier/panthere-de-cartier-watch-CRWJPN0060.html",
    spec: "Quartz. 18k yellow gold case set with 44 brilliant-cut diamonds totaling 0.29 carats, 36.5 × 26.7 mm, thickness 6.8 mm (a specifications table also lists case thickness 6.44 mm). Octagonal yellow-gold crown set with one brilliant totaling 0.02 carats. Silvered dial, blued-steel sword hands. Yellow-gold bracelet semi-set with 142 brilliants totaling 3.18 carats. Water-resistant to 3 bar. The stone-weight field is the bracelet figure only.",
    price: "Cartier’s US page showed $52,500. Cartier also published HK$489,000 and ¥11,022,000. The opening bid is the US dollar figure.",
    dollar: "page",
    credit: "Photograph of reference CRWJPN0060 published by Alan Furman & Co. The maker’s own still could not be saved from the page.",
  },
  {
    ref: "CRHPI01316",
    slug: "panthere-crash-watch-crhpi01316",
    title: "Panthère Crash Watch",
    category: "watches",
    sub: "jewelry-watch",
    metal: "white-gold",
    ct: 9.34,
    low: 25_000_000,
    high: 30_000_000,
    step: 500_000,
    rare: true,
    page: "https://www.cartier.com/en-tr/panthere-jewelry-watches-CRHPI01316.html",
    spec: "Quartz. Rhodiumized 18k white gold case set with 433 brilliant-cut diamonds totaling 3.12 carats. Two rhodiumized 18k white gold panther heads set with 182 brilliants totaling 1.79 carats, pear-shaped emerald eyes, black lacquer noses. Blue mother-of-pearl dial, rhodiumized steel sword hands. Bracelet in rhodiumized 18k white gold set with 338 brilliants totaling 9.34 carats. Case 46.3 × 22.6 mm, thickness 8.5 mm. Water-resistant to 3 bar. The stone-weight field is the bracelet figure only. These lines were not added together.",
    price: "Cartier published TRY 14,400,000 in Turkey. A Kuwait page published KWD 68,500. Neither figure is a US dollar price.",
    dollar: "estimate",
    credit: "Photograph of reference HPI01316, white-gold bracelet (not the leather-strap reference), published by My-WatchSite. The maker’s own still could not be saved from the page.",
  },
  {
    ref: "CRHPI01784",
    slug: "crocodile-jewelry-watch-crhpi01784",
    title: "Crocodile Jewelry Watch",
    category: "watches",
    sub: "jewelry-watch",
    metal: "white-gold",
    ct: 1.64,
    low: 15_500_000,
    high: 17_500_000,
    step: 200_000,
    rare: true,
    page: "https://www.cartier.com/en-sg/watches/collections/panthere-jewellery-watches/panthere-jewelry-watch-CRHPI01784",
    spec: "The page title is a Panthère jewelry watch. The specification sentence names a Crocodile jewelry watch, 23.6 mm, quartz. Rhodiumized 18k white gold set with 134 brilliants totaling 0.98 carats. Crocodile head set with 204 brilliants totaling 1.64 carats, 8 emeralds totaling 0.18 carats, and oval cabochon emerald eyes totaling 0.19 carats. Silver-finish dial, rhodiumized steel sword hands. Bracelet set with 66 brilliants totaling 1.23 carats and 42 emeralds totaling 1.29 carats. Thickness 7.8 mm. Water-resistant to 3 bar. The stone-weight field is the head’s diamond figure only.",
    price: "Cartier published S$213,000 in Singapore and C$212,000 in Canada.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
  {
    ref: "CRWJTA0080",
    slug: "tank-louis-cartier-mini-crwjta0080",
    title: "Tank Louis Cartier Watch, mini",
    category: "watches",
    sub: "gold-watch",
    metal: "yellow-gold",
    ct: 0.91,
    low: 2_400_000,
    high: 2_800_000,
    step: 50_000,
    rare: false,
    page: "https://www.cartier.com/en-gt/watches/collections/tank/tank-louis-cartier-watch-CRWJTA0080",
    spec: "Quartz. 18k yellow gold case and beaded crown set with 127 brilliant-cut diamonds totaling 0.91 carats. Silvered dial, blued-steel sword hands, mineral crystal. Black calfskin strap and yellow-gold ardillon buckle on the English product details (a Brazil page describes black crocodile leather). Case 24 × 16.5 mm, thickness 6.2 mm. Water-resistant to 3 bar.",
    price: "Cartier published Q171,000 in Guatemala for this yellow-gold mini and R$136,000 in Brazil. No US dollar price was on those pages.",
    dollar: "estimate",
    credit: "Photograph published by the maker.",
  },
];

function lotCopy(piece: Piece): { summary: string; description: string } {
  const metal = piece.metal === "white-gold" ? "18k white gold" : "18k yellow gold";
  const bid =
    piece.dollar === "page"
      ? "Opening bid matches that published US dollar price."
      : "Opening bid is a house estimate in US dollars. It is not a US retail price published by the maker.";
  const summary = `${MAKER}, reference ${piece.ref}. ${metal}.`;
  const description = `${summary} ${piece.spec} ${piece.price} ${bid} Maker: ${MAKER}. The house is independent and is not affiliated with the maker. Metal weight in grams was not published. Stone counts and carats are the maker’s figures for the size noted and vary with the size ordered.`;
  return { summary, description };
}

export async function installCatalog30(sql: Sql): Promise<void> {
  const ids = PIECES.map((piece) => `hj-${piece.ref}`);
  const production = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  if (production) {
    await sql.query(
      `update lots
          set archived_at = coalesce(archived_at, now()),
              billboard = false,
              billboard_slot = null,
              status = 'archived'
        where archived_at is null
          and curated = false
          and id like 'cat30-%'`,
    );
  } else {
    await sql.query(
      `update lots
          set archived_at = coalesce(archived_at, now()),
              billboard = false,
              billboard_slot = null,
              status = 'archived'
        where archived_at is null
          and curated = false
          and id <> all($1::text[])`,
      [ids],
    );
  }
  const buried = new Set(
    (await sql.query<{ id: string }>(`select id from lot_tombstones`)).map((row) => row.id),
  );
  for (const piece of PIECES) {
    const id = `hj-${piece.ref}`;
    if (buried.has(id)) continue;
    const image = `/maison/hj-${piece.ref}.jpg`;
    const copy = lotCopy(piece);
    if (piece.board != null) {
      await sql.query(
        `update lots
            set billboard_slot = null,
                billboard = false
          where billboard_slot = $1
            and id <> $2
            and archived_at is null`,
        [piece.board, id],
      );
    }
    await sql.query(
      `insert into lots (
        id, slug, lot_no, title, title_en, category, subcategory, summary, description,
        metal, karat, gemstone, gem_weight_ct, gem_nature, treatment, cert_status, brand, condition,
        high_jewelry, image, gallery, starting_price, min_increment, estimate_low, estimate_high,
        buyer_premium_bps, starts_at, ends_at, status,
        authenticity_status, image_kind, image_credit, image_source_url, billboard, billboard_slot
      ) values (
        $1,$2,$3,$4,$4,$5,$6,$7,$8,
        $9,'18','diamond',$10,'natural','none','uncertified','cartier','new',
        $11,$12,$13,$14,$15,$14,$16,
        1500, now() - interval '2 hours', now() + ($17 || ' days')::interval, 'published',
        'unverified', 'reference', $18, $19, $20, $21
      )
      on conflict (id) do update set
        archived_at = null,
        status = 'published',
        title = excluded.title,
        title_en = excluded.title_en,
        summary = excluded.summary,
        description = excluded.description,
        category = excluded.category,
        subcategory = excluded.subcategory,
        metal = excluded.metal,
        karat = excluded.karat,
        gemstone = excluded.gemstone,
        gem_weight_ct = excluded.gem_weight_ct,
        brand = excluded.brand,
        high_jewelry = excluded.high_jewelry,
        image = excluded.image,
        gallery = excluded.gallery,
        image_credit = excluded.image_credit,
        image_source_url = excluded.image_source_url,
        billboard = excluded.billboard,
        billboard_slot = excluded.billboard_slot
      where lots.curated = false`,
      [
        id,
        piece.slug,
        `HJ-${piece.ref}`,
        piece.title,
        piece.category,
        piece.sub,
        copy.summary,
        copy.description,
        piece.metal,
        piece.ct,
        piece.rare,
        image,
        JSON.stringify([image]),
        piece.low,
        piece.step,
        piece.high,
        String(8 + (piece.ref.charCodeAt(piece.ref.length - 1) % 6)),
        piece.credit,
        piece.page,
        piece.board != null,
        piece.board ?? null,
      ],
    );
    await sql.query(
      `update lots
          set starting_price = $2,
              min_increment = $3,
              estimate_low = $4,
              estimate_high = $5
        where id = $1
          and curated = false
          and bid_count = 0
          and finalized_at is null
          and ends_at > now()`,
      [id, piece.low, piece.step, piece.low, piece.high],
    );
  }
  await retirePicturedLots(sql);
}

/** Put ended catalogue lots with no bids back on the floor. Lots that received
 * bids stay locked. Retired pictured lots stay archived. */
export async function reopenQuietCatalog(): Promise<void> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const due = await sql.query<{ id: string }>(
    `select id from lots
      where id like 'hj-%'
        and archived_at is null
        and coalesce(bid_count, 0) = 0
        and not exists (select 1 from bids b where b.lot_id = lots.id)
        and not exists (select 1 from sale_results s where s.lot_id = lots.id)
        and (ends_at <= now() or finalized_at is not null)`,
  );
  if (!due.length) return;
  const { extendUnsold } = await import("./lifecycle.server");
  for (const row of due) {
    const n = row.id.charCodeAt(row.id.length - 1);
    const days = 8 + (n % 6);
    await extendUnsold("system", row.id, days * 24);
  }
}

/** Lots the house withdrew after the pictured pieces were removed. */
export async function retirePicturedLots(sql: Sql): Promise<void> {
  await sql.query(
    `update lots
        set archived_at = coalesce(archived_at, now()),
            billboard = false,
            billboard_slot = null,
            status = 'archived'
      where slug in ('cartier-clash-bracelet', 'vancleef-vintage-alhambra-bracelet', 'tiffany-t1-diamond-pendant')
        and archived_at is null`,
  );
}
