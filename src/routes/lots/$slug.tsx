import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { LotCardView } from "@/components/lot-card";
import { Countdown } from "@/components/countdown";
import { JewelStage } from "@/components/jewel-stage";
import { ImageBadge } from "@/components/provenance";
import { SilentFilm, youtubeId } from "@/components/silent-film";
import { AUTH_NOTE, IMAGE_NOTE } from "@/lib/maison/provenance";
import { calibrate, useServerNow } from "@/lib/maison/server-clock";
import { Shell } from "@/components/shell";
import { Button, controlClass } from "@/components/ui";
import { ConfirmEmailPanel } from "@/components/confirm-email";
import { getLot, getLotBids, getLotLive, getLotMine, noteVisit, placeBid, saveContact, toggleWatch } from "@/lib/maison/api";
import { visitorKey } from "@/lib/maison/visitor";
import {
  brandIdentity,
  CERTS,
  CONDITIONS,
  GEMS,
  KARATS,
  LABS,
  METALS,
  NATURES,
  TREATMENTS,
  categoryById,
  phaseLabel,
  subcategoryLabel,
} from "@/lib/maison/catalog";
import { carats, formatWhen, grams, labelOf, percentBps, usd } from "@/lib/maison/format";
import { jewelrySearch } from "@/lib/maison/search";
import type { BidRow, LotDetail, LotLive, MineState } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/lots/$slug")({
  loader: ({ params }) => getLot({ data: params.slug }),
  component: LotPage,
});

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function LotPage() {
  const initial = Route.useLoaderData();
  const [pack, setPack] = useState(initial);
  const { user, profile, isPending } = useHouseProfile();
  const [mine, setMine] = useState<MineState | null>(null);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [detailsReady, setDetailsReady] = useState(false);
  const [stale, setStale] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [hideWin, setHideWin] = useState(false);
  const bidKey = useRef<string | null>(null);
  const now = useServerNow(initial?.serverNow);
  const lotId = pack?.lot.id ?? null;
  const bidSeq = pack?.lot.bidSeq ?? 0;
  const clockOpen = pack ? pack.lot.phase === "live" && (!now || new Date(pack.lot.endsAt).getTime() > now) : false;

  useEffect(() => {
    setPack(initial);
  }, [initial]);

  useEffect(() => {
    if (!pack?.lot.category) return;
    void noteVisit({ data: { category: pack.lot.category, visitor: visitorKey() } }).catch(() => undefined);
  }, [pack?.lot.id, pack?.lot.category]);

  // Light polling: < 1 KB of price/clock state every 3 s while the tab is
  // visible; the bid list is fetched only when the bid sequence changes (QA PERF-01).
  const reloadBids = useCallback(async (id: string) => {
    const bids = await getLotBids({ data: { lotId: id, before: null } });
    setPack((prev) => (prev && prev.lot.id === id ? { ...prev, bids } : prev));
  }, []);

  useEffect(() => {
    if (!lotId) return;
    let failures = 0;
    let lastSeq = bidSeq;
    const tick = async () => {
      if (document.visibilityState === "hidden") return;
      const sentAt = Date.now();
      try {
        const live = await getLotLive({ data: lotId });
        failures = 0;
        setStale(false);
        setLastSync(Date.now());
        if (!live) return;
        calibrate(live.serverNow, sentAt);
        setPack((prev) => (prev && prev.lot.id === live.id ? { ...prev, lot: { ...prev.lot, ...liveFields(live) } } : prev));
        if (live.bidSeq !== lastSeq) {
          lastSeq = live.bidSeq;
          await reloadBids(lotId);
        }
      } catch {
        failures += 1;
        if (failures >= 2) setStale(true);
      }
    };
    const id = window.setInterval(() => void tick(), 3000);
    return () => window.clearInterval(id);
  }, [lotId, bidSeq, reloadBids]);

  const phase = pack?.lot.phase;
  const currentBid = pack?.lot.currentBid;
  useEffect(() => {
    if (!user || !lotId) return;
    let cancel = false;
    void getLotMine({ data: lotId })
      .then((next) => {
        if (!cancel) {
          calibrate(next.serverNow);
          setMine(next);
        }
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [user, lotId, currentBid, phase]);

  if (!pack) {
    return (
      <Shell>
        <div className="mx-auto max-w-3xl px-4 py-20">
          <h1 className="text-3xl">This lot is not published, or it does not exist</h1>
        </div>
      </Shell>
    );
  }

  const { lot, bids } = pack;
  const photos = lot.gallery.length ? lot.gallery : [lot.image];
  const frames = [...photos, "/goharon-seal.png"];
  const hammer = lot.currentBid ?? lot.startingPrice;
  const premium = Math.round((hammer * lot.buyerPremiumBps) / 10000);
  const category = categoryById(lot.category);
  const registered = detailsReady || Boolean(profile?.phone && profile.firstName && profile.lastName && profile.occupation);
  const verified = profile?.role === "admin" || Boolean(profile?.emailVerified);
  const canBid = verified && (profile?.role === "admin" || registered);
  const step = lot.minIncrement / 100;
  const min = lot.nextBid / 100;
  const typed = Number(amount);
  const belowMin = amount !== "" && Number.isFinite(typed) && typed < min;

  async function onBid(event: React.FormEvent) {
    event.preventDefault();
    if (belowMin) {
      setMessage(`The next bid must be at least ${usd(lot.nextBid)}.`);
      return;
    }
    setPending(true);
    setMessage("");
    // Same key for retries of this exact bid; a new key after success.
    bidKey.current ??= newKey();
    try {
      const sentAt = Date.now();
      const result = await placeBid({ data: { lotId: lot.id, amount: amount.trim(), idempotencyKey: bidKey.current } });
      if (!result.ok) {
        setMessage(result.error);
        bidKey.current = null;
        return;
      }
      calibrate(result.data.serverNow, sentAt);
      bidKey.current = null;
      setMessage(result.data.replayed ? "Your bid was already recorded." : "Your bid is in.");
      setAmount("");
      setPack((prev) =>
        prev ? { ...prev, lot: { ...prev.lot, currentBid: result.data.currentBid, nextBid: result.data.nextBid, endsAt: result.data.endsAt, bidSeq: result.data.bidSeq } } : prev,
      );
      await reloadBids(lot.id);
    } catch {
      setMessage("Connection problem — your bid may not have reached the house. Press Place bid again; it will not be counted twice.");
    } finally {
      setPending(false);
    }
  }

  async function onWatch() {
    const result = await toggleWatch({ data: lot.id });
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setMine((prev) => (prev ? { ...prev, watching: result.data.watching } : prev));
  }

  async function olderBids() {
    if (!pack?.bids.nextBefore) return;
    const page = await getLotBids({ data: { lotId: lot.id, before: pack.bids.nextBefore } });
    setPack((prev) => (prev ? { ...prev, bids: { ...page, items: [...prev.bids.items, ...page.items] } } : prev));
  }

  const imageNote = IMAGE_NOTE[lot.imageKind];
  const won = Boolean(mine?.isWinner) && (lot.phase === "sold" || lot.phase === "ended");

  return (
    <Shell>
      {won && !hideWin ? (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4" role="status">
          <div className="w-full max-w-md border-2 border-ink bg-white p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em]">Auction closed</p>
            <h2 className="mt-2 font-display text-4xl">You won</h2>
            <p className="mt-3 text-sm leading-6">{lot.title} is yours. The result is on your account. No refresh is required.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/account" className="inline-flex min-h-11 items-center bg-ink px-4 text-sm text-white">
                Open your account
              </Link>
              <button type="button" className="min-h-11 px-3 text-sm underline" onClick={() => setHideWin(true)}>
                Stay on this piece
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <article className="mx-auto grid max-w-6xl items-start gap-10 px-4 py-10 lg:grid-cols-12">
        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1">
          {lot.model ? <JewelStage src={lot.model} poster={lot.image} illustrative={lot.modelKind !== "exact_scan"} /> : null}
          {youtubeId(lot.imageSourceUrl) ? (
            <SilentFilm
              videoId={youtubeId(lot.imageSourceUrl)!}
              title={`${lot.title} film`}
              poster={lot.image}
              fallback="poster"
              className="mb-3 aspect-video w-full"
            />
          ) : null}
          {lot.video ? (
            <video
              src={lot.video}
              className="mb-3 aspect-video w-full bg-black object-contain"
              controls
              playsInline
              muted
              loop
              autoPlay
              poster={lot.image}
              onError={(event) => {
                event.currentTarget.remove();
              }}
            />
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {frames.map((src, index) => (
              <figure key={`${src}-${index}`} className="relative aspect-square overflow-hidden bg-[#f3f2ec]">
                <img
                  src={src}
                  alt={index === frames.length - 1 ? "Goharon wax seal" : index === 0 ? `${lot.title}${imageNote ? ` — ${imageNote}` : ""}` : ""}
                  className="absolute inset-0 h-full w-full object-contain object-center"
                />
                {index === 0 ? <ImageBadge kind={lot.imageKind} compact /> : null}
              </figure>
            ))}
          </div>
          {imageNote || lot.imageCredit ? (
            <p className="mt-2 text-xs text-muted">
              {imageNote}
              {lot.imageCredit ? ` Credit: ${lot.imageCredit}${lot.imageLicense ? ` (${lot.imageLicense})` : ""}.` : ""}
            </p>
          ) : null}
        </div>
        <div className="lg:sticky lg:top-28 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 lg:self-start">
          <p className="text-xs text-muted">
            <Link to="/jewelry/$category" params={{ category: lot.category }} search={jewelrySearch()}>
              {category?.en}
            </Link>
            {lot.subcategory ? ` · ${subcategoryLabel(lot.category, lot.subcategory)}` : ""}
          </p>
          <p className="mt-3 font-display tracking-widest text-gold-ink" dir="ltr">
            {lot.lotNo}
          </p>
          <h1 className="mt-2 text-3xl font-medium">{lot.title}</h1>
          {lot.titleEn && lot.titleEn.trim().toLowerCase() !== lot.title.trim().toLowerCase() ? (
            <p className="mt-1 text-sm text-muted">{lot.titleEn}</p>
          ) : null}
          <p className="mt-3 border-l-2 border-gold pl-3 text-xs">{AUTH_NOTE[lot.authenticity]}</p>
          {lot.relistedFrom ? <p className="mt-2 text-xs text-muted">This is a new sale of a piece offered before; earlier results are kept on record.</p> : null}
          <p className="mt-4 text-sm">{lot.summary}</p>
          <div className="mt-6 border border-ink bg-paper px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Auction time</p>
            <p className="mt-1 text-lg font-semibold leading-tight text-ink sm:text-xl" aria-live="polite">
              <Countdown end={lot.endsAt} start={lot.startsAt} phase={lot.phase} bidCount={lot.bidCount} reserveMet={lot.reserveMet} serverNow={initial?.serverNow} />
            </p>
          </div>
          {stale ? (
            <p className="mt-2 text-xs text-wine" role="status">
              Connection lost — prices may be out of date{lastSync ? ` (last update ${Math.round((Date.now() - lastSync) / 1000)}s ago)` : ""}. Retrying…
            </p>
          ) : null}
          <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-line py-4 text-sm">
            <div>
              <dt className="text-muted">{lot.bidCount ? "Current bid" : "Opening bid"}</dt>
              <dd className="mt-1 text-lg tabular-nums">{usd(hammer)}</dd>
            </div>
            <div>
              <dt className="text-muted">Next bid at least</dt>
              <dd className="mt-1 tabular-nums">{lot.phase === "live" ? usd(lot.nextBid) : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Bids</dt>
              <dd className="mt-1 tabular-nums">{lot.bidCount}</dd>
            </div>
            <div>
              <dt className="text-muted">Status</dt>
              <dd className="mt-1">{phaseLabel(lot.phase)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-muted">
            {lot.hasReserve
              ? lot.reserveMet == null
                ? "This lot has a reserve. The amount stays private until the sale ends."
                : lot.reserveMet
                  ? "The reserve was met."
                  : "The reserve was not met, so the lot is unsold."
              : "No reserve."}
            {" "}A bid in the final minute extends the sale by two minutes, a limited number of times.
          </p>

          {clockOpen ? (
            user ? (
              !profile ? (
                <p className="mt-6 text-sm text-muted">Checking your session…</p>
              ) : profile.role !== "admin" && !profile.emailVerified ? (
                <ConfirmEmailPanel />
              ) : canBid ? (
                <form className="mt-6 grid gap-3" onSubmit={onBid} noValidate>
                  <label className="text-sm" htmlFor="bid-amount">
                    Your bid in US dollars (minimum {usd(lot.nextBid)}, steps of {usd(lot.minIncrement)})
                  </label>
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true">$</span>
                    <input
                      id="bid-amount"
                      className={controlClass}
                      type="number"
                      inputMode="decimal"
                      min={min}
                      step={step}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder={String(min)}
                      aria-invalid={belowMin}
                      aria-describedby="bid-help"
                      required
                    />
                  </div>
                  <p id="bid-help" className={`text-xs ${belowMin ? "text-wine" : "text-muted"}`}>
                    {belowMin ? `Below the minimum of ${usd(lot.nextBid)}.` : "Whole dollars or cents (two decimals at most)."}
                  </p>
                  <Button type="submit" disabled={pending || mine?.suspended || mine?.leading}>
                    {pending ? "Saving" : mine?.leading ? "You hold the highest bid" : "Place bid"}
                  </Button>
                </form>
              ) : (
                <CompleteProfile
                  initialName={profile?.name ?? ""}
                  onDone={() => {
                    setDetailsReady(true);
                    setMessage(
                      profile?.emailVerified || profile?.role === "admin"
                        ? "Your details are saved. You can bid now."
                        : "Your details are saved. Confirm your email before you bid.",
                    );
                  }}
                />
              )
            ) : isPending ? (
              <p className="mt-6 text-sm text-muted">Checking your session…</p>
            ) : (
              <div className="mt-6">
                <p className="mb-3 text-sm text-muted">Bidding needs a registered account: name, phone, email, occupation and a password.</p>
                <Link to="/login" search={{ redirect: `/lots/${lot.slug}`, mode: "up" }} className="inline-flex">
                  <Button>Register to bid</Button>
                </Link>
              </div>
            )
          ) : (
            <p className="mt-6 text-sm">{closedCopy(lot.phase, lot.bidCount, lot.reserveMet)}</p>
          )}

          {user ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" tone="ghost" onClick={() => void onWatch()}>
                {mine?.watching ? "Remove from watchlist" : "Watch"}
              </Button>
              {mine?.isWinner && mine.saleId ? (
                <Link to="/pay/$id" params={{ id: mine.saleId }}>
                  <Button type="button" tone="gold">
                    {mine.paid ? "Payment received" : "Pay for this piece"}
                  </Button>
                </Link>
              ) : null}
            </div>
          ) : null}
          {mine?.leading ? <p className="mt-3 text-sm">Your bid is currently the highest.</p> : null}
          {message ? (
            <p className="mt-3 text-sm text-wine" role="status">
              {message}
            </p>
          ) : null}

          <div className="mt-6 border border-line bg-paper p-4 text-sm">
            <p>Estimate on the current price, before tax and shipping:</p>
            <p className="mt-2 flex justify-between">
              <span>Hammer</span>
              <span className="tabular-nums">{usd(hammer)}</span>
            </p>
            <p className="mt-1 flex justify-between">
              <span>Premium {percentBps(lot.buyerPremiumBps)}</span>
              <span className="tabular-nums">{usd(premium)}</span>
            </p>
            <p className="mt-2 flex justify-between border-t border-line pt-2 font-medium">
              <span>Total</span>
              <span className="tabular-nums">{usd(hammer + premium)}</span>
            </p>
          </div>

          <h2 className="mt-8 text-xl font-medium">Bid history</h2>
          <p className="mt-1 text-xs text-muted">
            {bids.total} bid{bids.total === 1 ? "" : "s"}, newest first. Each line shows the amount, the bidder, and the date and time (UTC).
          </p>
          <ol className="mt-4 divide-y divide-line border-y border-line text-sm">
            {bids.items.map((bid) => (
              <BidLine key={bid.id} bid={bid} />
            ))}
            {bids.items.length === 0 ? <li className="py-3 text-muted">No bids yet.</li> : null}
          </ol>
          {bids.nextBefore ? (
            <Button type="button" tone="ghost" className="mt-3" onClick={() => void olderBids()}>
              Show earlier bids
            </Button>
          ) : null}
        </div>
        <div className="lg:col-span-7 lg:col-start-1">
          <section className="mt-8 border border-line bg-[#f3f2ec] p-4">
            <h2 className="text-[11px] uppercase tracking-[0.18em]">Certificate of authenticity</h2>
            {lot.certStatus === "certified" && lot.laboratory && lot.certificateNo ? (
              <p className="mt-3 text-sm leading-6">
                Certified by {labelOf(LABS, lot.laboratory)}. Report {lot.certificateNo}. The laboratory named here is the record of authenticity for this piece.
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6">No laboratory certificate is on file. The house does not state this piece as certified.</p>
            )}
          </section>
          {lot.brand && lot.brand !== "independent" ? (
            <p className="mt-4 text-[11px] uppercase tracking-[0.22em] text-muted">
              Maker named by the consignor. The house is independent and not affiliated with any maker.
            </p>
          ) : null}
          <h2 className="mt-8 text-xl font-medium">Description and specifications</h2>
          <p className="mt-3 text-sm leading-7">{lot.description}</p>
          <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
            <Spec k="Metal" v={labelOf(METALS, lot.metal)} />
            <Spec k="Karat" v={labelOf(KARATS, lot.karat)} />
            <Spec k="Metal weight" v={grams(lot.metalWeightG)} />
            <Spec k="Stone" v={labelOf(GEMS, lot.gemstone)} />
            <Spec k="Stone weight" v={carats(lot.gemWeightCt)} />
            <Spec k="Origin" v={labelOf(NATURES, lot.gemNature)} />
            <Spec k="Treatment" v={labelOf(TREATMENTS, lot.treatment)} />
            <Spec k="Laboratory" v={lot.laboratory ?? "—"} />
            <Spec k="Certificate no." v={lot.certificateNo ?? "—"} />
            <Spec k="Certificate" v={labelOf(CERTS, lot.certStatus)} />
            <BrandSpec brand={lot.brand} />
            <Spec k="Condition" v={labelOf(CONDITIONS, lot.condition)} />
            <Spec k="Ring size" v={lot.ringSize ?? "—"} />
            <Spec k="Chain length" v={lot.chainLength ?? "—"} />
            <Spec k="Period" v={lot.era ?? "—"} />
            <Spec k="Provenance" v={lot.authenticity === "verified" || lot.authenticity === "documents_received" ? (lot.provenance ?? "—") : "—"} />
            <Spec k="Set" v={lot.setPieces ?? "—"} />
            <Spec k="Opens" v={formatWhen(lot.startsAt)} />
            <Spec k="Closes" v={formatWhen(lot.endsAt)} />
            {lot.estimateLow || lot.estimateHigh ? <Spec k="Estimate" v={`${usd(lot.estimateLow)} – ${usd(lot.estimateHigh)}`} /> : null}
          </dl>
          <p className="mt-3 text-xs text-muted">Specifications left blank were not documented by the consignor. Stone counts follow the maker’s published description for the size noted there.</p>
        </div>
      </article>
      {pack.related.length ? (
        <section className="mx-auto max-w-6xl px-4 pb-20">
          <h2 className="text-center text-2xl font-medium uppercase tracking-[0.16em]">Similar jewels</h2>
          <p className="mt-2 text-center text-xs uppercase tracking-[0.22em] text-muted">Same maison first, then the same kind of jewel</p>
          <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:gap-x-8 lg:gap-y-14 xl:grid-cols-4">
            {pack.related.map((item) => (
              <LotCardView key={item.id} lot={item} />
            ))}
          </div>
        </section>
      ) : null}
    </Shell>
  );
}

function liveFields(live: LotLive): Partial<LotDetail> {
  return {
    phase: live.phase,
    currentBid: live.currentBid,
    bidCount: live.bidCount,
    nextBid: live.nextBid,
    startsAt: live.startsAt,
    endsAt: live.endsAt,
    bidSeq: live.bidSeq,
    reserveMet: live.reserveMet,
  };
}

function closedCopy(phase: string, bidCount: number, reserveMet: boolean | null) {
  if (phase === "upcoming") return "This sale has not opened. Bids start when the clock does.";
  if (phase === "sold") return "This sale has ended. The highest bid that met the reserve is the winner. Payment is due within 48 hours.";
  if (phase === "unsold" && bidCount > 0 && reserveMet !== false) {
    return "This sale has ended. The piece was released because payment was not completed within 48 hours.";
  }
  if (phase === "unsold") return "This sale has ended. The reserve was not met, so there is no winner.";
  return "This sale is closed. New bids are not accepted.";
}

function CompleteProfile({ initialName, onDone }: { initialName: string; onDone: () => void }) {
  const parts = initialName.trim().split(/\s+/);
  const [firstName, setFirstName] = useState(parts[0] ?? "");
  const [lastName, setLastName] = useState(parts.slice(1).join(" "));
  const [phone, setPhone] = useState("");
  const [occupation, setOccupation] = useState("");
  const [income, setIncome] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const result = await saveContact({
      data: {
        firstName,
        lastName,
        phone,
        occupation,
        monthlyIncome: income,
      },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <form className="mt-6 grid gap-3" onSubmit={submit}>
      <p className="text-sm text-muted">
        Add your name, phone and occupation before you bid. The house uses them only to contact you about lots you win and
        never asks for a card number here. Income is optional.
      </p>
      <input className={controlClass} aria-label="First name" value={firstName} onChange={(event) => setFirstName(event.target.value)} placeholder="First name" required autoComplete="given-name" />
      <input className={controlClass} aria-label="Last name" value={lastName} onChange={(event) => setLastName(event.target.value)} placeholder="Last name" required autoComplete="family-name" />
      <input className={controlClass} aria-label="Phone" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Phone" required autoComplete="tel" inputMode="tel" />
      <input className={controlClass} aria-label="Occupation" value={occupation} onChange={(event) => setOccupation(event.target.value)} placeholder="Occupation" required />
      <input className={controlClass} aria-label="Monthly income in US dollars (optional)" value={income} onChange={(event) => setIncome(event.target.value)} placeholder="Monthly income (USD, optional)" inputMode="decimal" />
      {error ? <p className="text-sm text-wine">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving" : "Save and bid"}
      </Button>
    </form>
  );
}

function BrandSpec({ brand }: { brand: string | null }) {
  const id = brandIdentity(brand);
  if (!id) return null;
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-muted">Brand</dt>
      <dd>{id.name}</dd>
    </div>
  );
}

function Spec({ k, v }: { k: string; v: string }) {
  if (v === "—") return null;
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-muted">{k}</dt>
      <dd className="text-left">{v}</dd>
    </div>
  );
}

function BidLine({ bid }: { bid: BidRow }) {
  const when = formatWhen(bid.createdAt);
  const split = when.replace(/ UTC$/, "");
  const space = split.lastIndexOf(", ");
  const date = space > 0 ? split.slice(0, space) : split;
  const time = space > 0 ? `${split.slice(space + 2)} UTC` : "UTC";
  return (
    <li className="grid gap-1 py-3 sm:grid-cols-[7rem_1fr_auto] sm:items-baseline">
      <span className="tabular-nums">{usd(bid.amount)}</span>
      <span className="text-muted">{bid.bidder}</span>
      <span className="text-xs text-muted" suppressHydrationWarning>
        <span className="block">{date}</span>
        <span className="block tabular-nums">{time}</span>
      </span>
    </li>
  );
}
