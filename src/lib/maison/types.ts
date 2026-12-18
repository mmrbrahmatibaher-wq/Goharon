export type Phase = "draft" | "upcoming" | "live" | "ended" | "sold" | "unsold";

export type ImageKind = "owner_photo" | "ai_illustration" | "unknown_source" | "reference" | "missing";
export type Authenticity = "unverified" | "documents_received" | "verified" | "reference_only";

export type LotCard = {
  id: string;
  slug: string;
  lotNo: string;
  title: string;
  titleEn: string;
  category: string;
  subcategory: string;
  summary: string;
  metal: string | null;
  karat: string | null;
  gemstone: string | null;
  gemWeightCt: number | null;
  metalWeightG: number | null;
  brand: string | null;
  condition: string;
  certStatus: string;
  highJewelry: boolean;
  image: string;
  imageKind: ImageKind;
  authenticity: Authenticity;
  startingPrice: number;
  currentBid: number | null;
  bidCount: number;
  minIncrement: number;
  nextBid: number;
  hasReserve: boolean;
  estimateLow: number | null;
  estimateHigh: number | null;
  buyerPremiumBps: number;
  startsAt: string;
  endsAt: string;
  phase: Phase;
  status: "draft" | "published";
  archived: boolean;
};

export type LotDetail = LotCard & {
  description: string;
  gemNature: string | null;
  treatment: string | null;
  laboratory: string | null;
  certificateNo: string | null;
  ringSize: string | null;
  chainLength: string | null;
  era: string | null;
  provenance: string | null;
  setPieces: string | null;
  gallery: string[];
  video: string | null;
  model: string | null;
  modelKind: "exact_scan" | "illustrative" | null;
  billboard: boolean;
  billboardSlot: number | null;
  reserveMet: boolean | null;
  imageCredit: string | null;
  imageLicense: string | null;
  imageSourceUrl: string | null;
  verifiedAt: string | null;
  verificationNote: string | null;
  relistedFrom: string | null;
  relistedTo: string | null;
  bidSeq: number;
  snipeExtensions: number;
};

export type AdminLot = LotDetail & {
  reservePrice: number | null;
  highBidderEmail: string | null;
  finalizedAt: string | null;
  outcome: string | null;
  extendCount: number;
  realBidCount: number;
};

export type BidRow = {
  id: string;
  amount: number;
  createdAt: string;
  seq: number | null;
  bidder: string;
};

export type BidPage = { items: BidRow[]; total: number; nextBefore: number | null };

export type LotLive = {
  id: string;
  phase: Phase;
  currentBid: number | null;
  bidCount: number;
  nextBid: number;
  startsAt: string;
  endsAt: string;
  bidSeq: number;
  reserveMet: boolean | null;
  serverNow: string;
};

export type LotQuery = {
  category?: string;
  metal?: string;
  karat?: string;
  gem?: string;
  brand?: string;
  condition?: string;
  cert?: string;
  phase?: string;
  tier?: string;
  min?: string;
  max?: string;
  q?: string;
  limit?: number;
  includeDrafts?: boolean;
};

export type HomeData = {
  live: LotCard[];
  upcoming: LotCard[];
  high: LotCard[];
  billboards: (LotCard & { video: string | null; imageSourceUrl: string | null })[];
  theme: string;
  counts: { live: number; upcoming: number; lots: number };
  serverNow: string;
};

export type LotPayload = {
  title: string;
  titleEn: string;
  category: string;
  subcategory: string;
  summary: string;
  description: string;
  metal: string;
  karat: string;
  metalWeightG: string;
  gemstone: string;
  gemWeightCt: string;
  gemNature: string;
  treatment: string;
  laboratory: string;
  certificateNo: string;
  certStatus: string;
  brand: string;
  condition: string;
  ringSize: string;
  chainLength: string;
  era: string;
  provenance: string;
  setPieces: string;
  highJewelry: boolean;
  billboard: boolean;
  billboardSlot?: number;
  images: string[];
  video: string;
  model: string;
  modelKind?: string;
  imageKind?: string;
  imageCredit?: string;
  imageLicense?: string;
  imageSourceUrl?: string;
  authenticity?: string;
  verificationNote?: string;
  startingPrice: string;
  minIncrement: string;
  reservePrice: string;
  estimateLow: string;
  estimateHigh: string;
  buyerPremium: string;
  startsAt: string;
  endsAt: string;
  publish: boolean;
};

export type ActionOk<T> = { ok: true; data: T };
export type ActionFail = { ok: false; error: string };
export type Action<T> = ActionOk<T> | ActionFail;

export type MyProfile = {
  role: "admin" | "member";
  suspended: boolean;
  kyc: string;
  email: string | null;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  occupation: string | null;
  monthlyIncome: string | null;
  country: string | null;
  address: string | null;
  cardLast4: string | null;
  emailVerified: boolean;
  accountStatus: "pending" | "approved" | "rejected";
};

export type MineState = {
  watching: boolean;
  leading: boolean;
  isWinner: boolean;
  settlement: boolean;
  suspended: boolean;
  saleId: string | null;
  payDueAt: string | null;
  paid: boolean;
  serverNow: string;
};

export type AccountData = {
  profile: MyProfile;
  bids: { lot: LotCard; amount: number; leading: boolean; at: string }[];
  watch: LotCard[];
  wins: LotCard[];
  purchases: Purchase[];
  serverNow: string;
};

export type Purchase = {
  id: string;
  title: string;
  image: string | null;
  lotNo: string | null;
  slug: string | null;
  amount: number;
  endedAt: string;
  stillListed: boolean;
  payDueAt: string | null;
  paidAt: string | null;
  forfeitedAt: string | null;
  fulfillment: string;
  underReview: boolean;
};

export type PersonRow = {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  occupation: string | null;
  monthlyIncome: string | null;
  country: string | null;
  address: string | null;
  postalCode: string | null;
  documentNumber: string | null;
  documentKind: string | null;
  faceCaptureId: string | null;
  documentCaptureId: string | null;
  faceHuman: number | null;
  faceAge: number | null;
  faceStatus: string | null;
  cardLast4: string | null;
  role: string;
  suspended: boolean;
  kyc: string;
  accountStatus: "pending" | "approved" | "rejected";
  bidCount: number;
  winCount: number;
  createdAt: string;
};

export type PersonFile = PersonRow & {
  bids: { lotId: string; title: string; slug: string; amount: number; at: string; phase: string }[];
  purchases: Purchase[];
};

export type Payable = {
  id: string;
  title: string;
  lotNo: string | null;
  amount: number;
  image: string | null;
  endedAt: string;
  payDueAt: string;
  paidAt: string | null;
  forfeited: boolean;
  mine: boolean;
  serverNow: string;
};

export type AuditRow = {
  id: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
  actorEmail: string | null;
};
