import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { UserButton } from "@/lib/auth/gates";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { Shell } from "@/components/shell";
import { AccountSecurity } from "@/components/account-security";
import { ConfirmEmailPanel } from "@/components/confirm-email";
import { Button, Field, controlClass } from "@/components/ui";
import { getAccount, mySupport, postSupport, saveContact, toggleWatch } from "@/lib/maison/api";
import { usd, formatWhen } from "@/lib/maison/format";
import type { AccountData, LotCard, MyProfile, Purchase } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { visitorKey } from "@/lib/maison/visitor";

export const Route = createFileRoute("/account")({
  component: AccountPage,
});

const GROUPS = [
  {
    label: "My account",
    items: [
      ["overview", "Overview"],
      ["personal", "Personal Information"],
      ["verification", "Verification"],
      ["address", "Address Book"],
    ],
  },
  {
    label: "My activity",
    items: [
      ["bids", "My Bids"],
      ["watch", "My Watchlist"],
      ["auctions", "My Auctions"],
    ],
  },
  {
    label: "Purchases",
    items: [
      ["orders", "Orders & Shipping"],
      ["payments", "Payments"],
    ],
  },
  {
    label: "Support & settings",
    items: [
      ["messages", "Messages"],
      ["notices", "Notifications"],
      ["security", "Security & Privacy"],
      ["preferences", "Preferences"],
    ],
  },
] as const;

type Pane = (typeof GROUPS)[number]["items"][number][0];

function AccountPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [data, setData] = useState<AccountData | null>(null);
  const [error, setError] = useState("");
  const [pane, setPane] = useState<Pane>("overview");
  const [mobileMenu, setMobileMenu] = useState(true);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    getAccount()
      .then((next) => {
        if (!cancel) setData(next);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : "The account could not be opened");
      });
    return () => {
      cancel = true;
    };
  }, [userId]);

  if (isPending) {
    return (
      <Shell>
        <p className="px-4 py-20 text-center text-sm text-muted">Opening your account…</p>
      </Shell>
    );
  }
  if (!user) return <RedirectToSignIn />;

  const record = data?.profile ?? profile;
  const name = record?.name || user.displayName || "Member";
  const email = record?.email || user.primaryEmail || "";
  const due = data?.purchases.filter((item) => !item.paidAt && !item.forfeitedAt).length ?? 0;
  const first = record?.firstName?.trim() || name.split(" ")[0] || "";
  const last = record?.lastName?.trim() || name.split(" ").slice(1).join(" ") || "";
  const letters = `${first.charAt(0)}${last.charAt(0) || first.charAt(1)}`.toUpperCase() || "G";

  function openPane(id: Pane) {
    setPane(id);
    setMobileMenu(false);
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:py-14">
        <div className="hidden md:block">
          <p className="text-xs tracking-[0.28em] text-gold-ink">ACCOUNT</p>
          <h1 className="mt-3 font-display text-4xl font-medium sm:text-5xl">My Goharon</h1>
          <p className="mt-3 text-sm text-muted">Welcome back, {name}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Mark>Member account</Mark>
            <StatusMark status={record?.accountStatus ?? "pending"} suspended={Boolean(record?.suspended)} />
          </div>
          <dl className="mt-8 grid grid-cols-2 border border-line sm:grid-cols-4">
            <Stat label="Active auctions" value={data?.bids.filter((bid) => bid.lot.phase === "live").length ?? 0} />
            <Stat label="Bids placed" value={data?.bids.length ?? 0} />
            <Stat label="Won auctions" value={data?.wins.length ?? 0} />
            <Stat label="Payments due" value={due} />
          </dl>
        </div>

        <div className="mt-2 md:mt-8 md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-12">
          <nav aria-label="Account" className={mobileMenu ? "" : "hidden md:block"}>
            <div className="md:hidden">
              <div className="flex items-center gap-4 border-b border-line pb-5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-lg tracking-wide text-ink">
                  {letters}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base">{name}</p>
                  <p className="truncate text-sm text-muted">{email}</p>
                </div>
              </div>
              {GROUPS.map((group) => (
                <div key={group.label} className="mt-6">
                  <p className="text-xs tracking-[0.16em] text-muted">{group.label}</p>
                  <ul className="mt-2">
                    {group.items.map(([id, label]) => (
                      <li key={id}>
                        <button
                          type="button"
                          className="flex min-h-14 w-full items-center justify-between border-b border-line text-left text-sm"
                          onClick={() => openPane(id)}
                        >
                          <span>{label}</span>
                          <span className="text-neutral-400" aria-hidden>→</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <div className="mt-6">
                <UserButton />
              </div>
              {record?.role === "admin" ? (
                <Link to="/admin" className="mt-3 inline-flex min-h-11 items-center text-sm text-muted underline">
                  House desk
                </Link>
              ) : null}
            </div>
            <div className="hidden md:block">
              {GROUPS.map((group) => (
                <div key={group.label} className="mb-6">
                  <p className="text-xs tracking-[0.18em] text-muted">{group.label}</p>
                  <ul className="mt-2 border-t border-line">
                    {group.items.map(([id, label]) => (
                      <li key={id} className="border-b border-line">
                        <button
                          type="button"
                          className={`flex min-h-11 w-full items-center text-left text-sm ${pane === id ? "text-ink" : "text-muted"}`}
                          aria-current={pane === id ? "page" : undefined}
                          onClick={() => openPane(id)}
                        >
                          {label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <div className="border-t border-line pt-4">
                <UserButton />
              </div>
              {record?.role === "admin" ? (
                <Link to="/admin" className="mt-4 inline-flex min-h-11 items-center text-sm text-muted underline">
                  House desk, separate from this account
                </Link>
              ) : null}
            </div>
          </nav>

          <div className={`mt-8 min-w-0 md:mt-0 ${mobileMenu ? "hidden md:block" : ""}`}>
            <button type="button" className="mb-6 text-sm text-muted md:hidden" onClick={() => setMobileMenu(true)}>
              ← Account
            </button>
            {error ? <p className="mb-6 text-sm text-wine">{error}</p> : null}
            {!data && !error ? <p className="text-sm text-muted">Opening your account…</p> : null}
            {data ? (
              <PaneBody
                pane={pane}
                data={data}
                email={email}
                onData={setData}
              />
            ) : null}
            {pane === "security" ? <AccountSecurity /> : null}
            {pane === "notices" ? <Notices /> : null}
            {pane === "preferences" ? <Preferences /> : null}
            {pane === "messages" ? <Messages email={email} /> : null}
          </div>
        </div>
      </div>
    </Shell>
  );
}

function PaneBody({
  pane,
  data,
  email,
  onData,
}: {
  pane: Pane;
  data: AccountData;
  email: string;
  onData: (next: AccountData) => void;
}) {
  if (pane === "overview") return <Overview data={data} email={email} />;
  if (pane === "bids") return <Bids data={data} />;
  if (pane === "watch") return <Watch data={data} onData={onData} />;
  if (pane === "auctions") return <Auctions data={data} />;
  if (pane === "orders") return <Orders data={data} />;
  if (pane === "payments") return <Payments data={data} />;
  if (pane === "personal") return <Personal data={data} email={email} onData={onData} />;
  if (pane === "verification") return <Verification profile={data.profile} />;
  if (pane === "address") return <Address data={data} onData={onData} />;
  return null;
}

function Overview({ data, email }: { data: AccountData; email: string }) {
  const live = data.bids.filter((bid) => bid.lot.phase === "live");
  const due = data.purchases.filter((item) => !item.paidAt && !item.forfeitedAt);
  const recent = [...data.bids.map((bid) => ({ at: bid.at, text: `Bid on ${bid.lot.title}` }))].slice(0, 5);
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Overview</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">{email}. Only this account is shown here.</p>
      <h3 className="mt-8 text-sm font-medium">Important notices</h3>
      <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
        {data.profile.suspended ? <li className="py-3">This account is suspended and cannot bid.</li> : null}
        {data.profile.accountStatus === "pending" ? <li className="py-3">The house has not approved this account yet.</li> : null}
        {data.profile.accountStatus === "rejected" ? <li className="py-3">This account was not approved for bidding.</li> : null}
        {!data.profile.emailVerified && data.profile.role !== "admin" ? <li className="py-3">Confirm your email before you bid.</li> : null}
        {due.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>{item.title} needs payment</span>
            <Link to="/pay/$id" params={{ id: item.id }} className="underline">
              Pay now
            </Link>
          </li>
        ))}
        {live.filter((bid) => !bid.leading).map((bid) => (
          <li key={bid.lot.id} className="py-3">
            You are outbid on {bid.lot.title}.
          </li>
        ))}
        {!data.profile.suspended && data.profile.accountStatus === "approved" && due.length === 0 && live.every((bid) => bid.leading) ? (
          <li className="py-3 text-muted">Nothing is waiting on you.</li>
        ) : null}
      </ul>
      <h3 className="mt-8 text-sm font-medium">Recent activity</h3>
      <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
        {recent.map((item) => (
          <li key={`${item.at}-${item.text}`} className="flex justify-between gap-4 py-3">
            <span>{item.text}</span>
            <span className="text-muted" suppressHydrationWarning>
              {formatWhen(item.at)}
            </span>
          </li>
        ))}
      </ul>
      {recent.length === 0 ? <p className="mt-3 text-sm text-muted">No activity yet.</p> : null}
    </section>
  );
}

function Bids({ data }: { data: AccountData }) {
  const won = new Set(data.wins.map((lot) => lot.id));
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">My Bids</h2>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {data.bids.map((bid) => (
          <li key={bid.lot.id} className="flex gap-4 py-4 text-sm">
            <Thumb src={bid.lot.image} />
            <div className="min-w-0 flex-1">
              <Link to="/lots/$slug" params={{ slug: bid.lot.slug }} className="underline">
                {bid.lot.title}
              </Link>
              <p className="mt-1 text-muted">
                Your bid {usd(bid.amount)}
                {bid.lot.currentBid != null ? ` · Highest ${usd(bid.lot.currentBid)}` : ""}
              </p>
              <p className="mt-1 text-muted">{bid.lot.phase === "live" ? timeLeft(bid.lot.endsAt) : "Closed"}</p>
            </div>
            <span>{standing(bid, won)}</span>
          </li>
        ))}
      </ul>
      {data.bids.length === 0 ? <p className="mt-4 text-sm text-muted">You have not bid yet.</p> : null}
    </section>
  );
}

function Watch({ data, onData }: { data: AccountData; onData: (next: AccountData) => void }) {
  const [note, setNote] = useState("");
  async function remove(lot: LotCard) {
    setNote("");
    const result = await toggleWatch({ data: lot.id });
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    onData({ ...data, watch: data.watch.filter((item) => item.id !== lot.id) });
  }
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">My Watchlist</h2>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {data.watch.map((lot) => (
          <li key={lot.id} className="flex flex-wrap items-center gap-4 py-4 text-sm">
            <Thumb src={lot.image} />
            <div className="min-w-0 flex-1">
              <Link to="/lots/$slug" params={{ slug: lot.slug }} className="underline">
                {lot.title}
              </Link>
              <p className="mt-1 text-muted">
                {lot.currentBid != null ? usd(lot.currentBid) : usd(lot.startingPrice)} · {lot.phase === "live" ? timeLeft(lot.endsAt) : lot.phase === "upcoming" ? "Not open yet" : "Closed"}
              </p>
            </div>
            <Button type="button" tone="ghost" onClick={() => void remove(lot)}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {note ? <p className="mt-3 text-sm text-wine">{note}</p> : null}
      {data.watch.length === 0 ? <p className="mt-4 text-sm text-muted">The list is empty.</p> : null}
    </section>
  );
}

function Auctions({ data }: { data: AccountData }) {
  const won = new Set(data.wins.map((lot) => lot.id));
  const active = data.bids.filter((bid) => bid.lot.phase === "live" || bid.lot.phase === "upcoming");
  const lost = data.bids.filter((bid) => !won.has(bid.lot.id) && !bid.lot.archived && ["ended", "sold", "unsold"].includes(bid.lot.phase));
  const cancelled = data.bids.filter((bid) => bid.lot.archived);
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">My Auctions</h2>
      <AuctionGroup title="Active" lots={active.map((bid) => bid.lot)} empty="No active auction." />
      <AuctionGroup title="Won" lots={data.wins} empty="No won auction." />
      <AuctionGroup title="Lost" lots={lost.map((bid) => bid.lot)} empty="No lost auction." />
      <AuctionGroup title="Withdrawn" lots={cancelled.map((bid) => bid.lot)} empty="No withdrawn auction." />
    </section>
  );
}

function AuctionGroup({ title, lots, empty }: { title: string; lots: LotCard[]; empty: string }) {
  const unique = [...new Map(lots.map((lot) => [lot.id, lot])).values()];
  return (
    <div className="mt-8">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
        {unique.map((lot) => (
          <li key={lot.id} className="flex items-center justify-between gap-4 py-3">
            <Link to="/lots/$slug" params={{ slug: lot.slug }} className="underline">
              {lot.title}
            </Link>
            <span className="text-muted">{lot.currentBid != null ? usd(lot.currentBid) : usd(lot.startingPrice)}</span>
          </li>
        ))}
      </ul>
      {unique.length === 0 ? <p className="mt-3 text-sm text-muted">{empty}</p> : null}
    </div>
  );
}

function Orders({ data }: { data: AccountData }) {
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Orders & Shipping</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Insurance is not recorded here. A tracking number appears only after the house stores one, which it does not yet.
      </p>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {data.purchases.map((item) => (
          <li key={item.id} className="flex gap-4 py-4 text-sm">
            <Thumb src={item.image} />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.title}</p>
              <p className="mt-1 text-muted">
                Order {item.lotNo || item.id} · {usd(item.amount)}
              </p>
              <p className="mt-1">{orderLabel(item)}</p>
              {!item.forfeitedAt && !item.paidAt ? (
                <Link to="/pay/$id" params={{ id: item.id }} className="mt-2 inline-flex min-h-11 items-center underline">
                  Pay now
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {data.purchases.length === 0 ? <p className="mt-4 text-sm text-muted">You have no orders.</p> : null}
    </section>
  );
}

function Payments({ data }: { data: AccountData }) {
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Payments</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Card numbers are not stored or shown. Tax and shipping are calculated on the payment page for that order.
      </p>
      <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
        {data.purchases.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              {item.title}
              <span className="mt-1 block text-xs text-muted">{formatWhen(item.endedAt)}</span>
            </span>
            <span className="tabular-nums">{usd(item.amount)}</span>
            <span>{item.forfeitedAt ? "Released" : item.paidAt ? "Paid" : "Waiting"}</span>
            {!item.forfeitedAt ? (
              <Link to="/pay/$id" params={{ id: item.id }} className="underline">
                {item.paidAt ? "View" : "Pay"}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
      {data.purchases.length === 0 ? <p className="mt-4 text-sm text-muted">No payments on this account.</p> : null}
    </section>
  );
}

function Personal({ data, email, onData }: { data: AccountData; email: string; onData: (next: AccountData) => void }) {
  const profile = data.profile;
  const [firstName, setFirstName] = useState(profile.firstName ?? "");
  const [lastName, setLastName] = useState(profile.lastName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [occupation, setOccupation] = useState(profile.occupation ?? "");
  const [country, setCountry] = useState(profile.country ?? "");
  const [address, setAddress] = useState(profile.address ?? "");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setNote("");
    const result = await saveContact({
      data: {
        firstName,
        lastName,
        phone,
        occupation,
        country,
        address,
        monthlyIncome: profile.monthlyIncome || undefined,
      },
    });
    setPending(false);
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    onData({
      ...data,
      profile: {
        ...profile,
        firstName,
        lastName,
        name: `${firstName} ${lastName}`.trim(),
        phone,
        occupation,
        country,
        address,
      },
    });
    setNote("Saved.");
  }

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Personal Information</h2>
      <p className="mt-3 text-sm text-muted">Email stays {email}. It is not changed from this form.</p>
      <form className="mt-6 grid max-w-lg gap-4" onSubmit={(event) => void save(event)}>
        <Field label="First name">
          <input className={controlClass} value={firstName} onChange={(event) => setFirstName(event.target.value)} required />
        </Field>
        <Field label="Last name">
          <input className={controlClass} value={lastName} onChange={(event) => setLastName(event.target.value)} required />
        </Field>
        <Field label="Phone">
          <input className={controlClass} value={phone} onChange={(event) => setPhone(event.target.value)} required />
        </Field>
        <Field label="Occupation">
          <input className={controlClass} value={occupation} onChange={(event) => setOccupation(event.target.value)} required />
        </Field>
        <Field label="Country">
          <input className={controlClass} value={country} onChange={(event) => setCountry(event.target.value)} />
        </Field>
        <Field label="City and address">
          <input className={controlClass} value={address} onChange={(event) => setAddress(event.target.value)} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save"}
        </Button>
        {note ? <p className="text-sm">{note}</p> : null}
      </form>
    </section>
  );
}

function Address({ data, onData }: { data: AccountData; onData: (next: AccountData) => void }) {
  const profile = data.profile;
  const [country, setCountry] = useState(profile.country ?? "");
  const [address, setAddress] = useState(profile.address ?? "");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!profile.firstName || !profile.lastName || !profile.phone || !profile.occupation) {
      setNote("Add your name, phone and occupation under Personal Information first.");
      return;
    }
    setPending(true);
    setNote("");
    const result = await saveContact({
      data: {
        firstName: profile.firstName,
        lastName: profile.lastName,
        phone: profile.phone,
        occupation: profile.occupation,
        country,
        address,
        monthlyIncome: profile.monthlyIncome || undefined,
      },
    });
    setPending(false);
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    onData({ ...data, profile: { ...profile, country, address } });
    setNote("Saved.");
  }

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Address Book</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        One primary address is kept on the account. A delivery address for a won piece is entered on that order’s payment page.
      </p>
      <form className="mt-6 grid max-w-lg gap-4" onSubmit={(event) => void save(event)}>
        <Field label="Country">
          <input className={controlClass} value={country} onChange={(event) => setCountry(event.target.value)} />
        </Field>
        <Field label="City and address">
          <input className={controlClass} value={address} onChange={(event) => setAddress(event.target.value)} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save address"}
        </Button>
        {note ? <p className="text-sm">{note}</p> : null}
      </form>
    </section>
  );
}

function Verification({ profile }: { profile: MyProfile }) {
  const canBid = profile.accountStatus === "approved" && profile.emailVerified && !profile.suspended && profile.kyc !== "rejected";
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Verification</h2>
      <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
        <li className="flex items-center justify-between gap-3 py-3">
          <span>Account review</span>
          <StatusMark status={profile.accountStatus} suspended={profile.suspended} />
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <span>Identity</span>
          <Mark>{kycLabel(profile.kyc)}</Mark>
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <span>Documents</span>
          <Mark>{profile.kyc === "none" || !profile.kyc ? "Not submitted" : kycLabel(profile.kyc)}</Mark>
        </li>
        <li className="flex items-center justify-between gap-3 py-3">
          <span>Bidding</span>
          <Mark>{canBid ? "Allowed" : "Not allowed"}</Mark>
        </li>
      </ul>
      <p className="mt-4 max-w-xl text-sm leading-6 text-muted">
        {profile.suspended
          ? "Suspended accounts cannot bid."
          : profile.accountStatus !== "approved"
            ? "Bidding stays closed until the house approves the account."
            : !profile.emailVerified
              ? "Confirm the email before bidding."
              : "No extra restriction is on this account."}
      </p>
      {profile.role !== "admin" && !profile.emailVerified ? <ConfirmEmailPanel /> : null}
    </section>
  );
}

function Messages({ email }: { email: string }) {
  const [rows, setRows] = useState<{ id: string; body: string; reply: string | null }[]>([]);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let stop = false;
    const load = () => {
      void mySupport({ data: { clientKey: visitorKey() } })
        .then((next) => {
          if (!stop) setRows(next);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (body.length < 2) return;
    setNote("");
    const result = await postSupport({ data: { clientKey: visitorKey(), email, body } });
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    setDraft("");
    setRows((current) => [...current, { id: `local-${current.length}`, body, reply: null }]);
  }

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Messages</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">Messages from this browser to the house. Other members’ conversations are not shown.</p>
      <ul className="mt-6 max-h-80 space-y-3 overflow-auto text-sm">
        {rows.map((row) => (
          <li key={row.id}>
            <p>{row.body}</p>
            {row.reply ? <p className="mt-1 text-muted">House: {row.reply}</p> : null}
          </li>
        ))}
      </ul>
      {rows.length === 0 ? <p className="mt-4 text-sm text-muted">No messages yet.</p> : null}
      <form className="mt-4 grid max-w-lg gap-3" onSubmit={(event) => void send(event)}>
        <Field label="Message">
          <textarea className={controlClass} rows={3} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} />
        </Field>
        <Button type="submit">Send</Button>
        {note ? <p className="text-sm text-wine">{note}</p> : null}
      </form>
    </section>
  );
}

function Notices() {
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Notifications</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        These letters are sent by the house. This page does not store a separate on or off switch.
      </p>
      <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
        <li className="py-3">A letter after each new sign-in.</li>
        <li className="py-3">A letter when a higher bid replaces yours is not sent yet. The bid page shows Outbid.</li>
        <li className="py-3">A letter when you win, and when a payment is due, settled, or released.</li>
      </ul>
    </section>
  );
}

function Preferences() {
  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Preferences</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Language, currency and display are the house defaults: English and US dollars. Separate preferences are not stored yet, so nothing here can be switched.
      </p>
    </section>
  );
}

function Thumb({ src }: { src: string | null }) {
  if (!src) return <span className="h-16 w-14 shrink-0 bg-ivory" />;
  return <img src={src} alt="" className="h-16 w-14 shrink-0 bg-ivory object-contain object-center" />;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border-line px-4 py-4 odd:border-r sm:border-r sm:last:border-r-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-2 font-display text-3xl tabular-nums">{String(value).padStart(2, "0")}</dd>
    </div>
  );
}

function Mark({ children }: { children: string }) {
  return <span className="inline-flex min-h-8 items-center border border-line px-3 text-xs tracking-wide">{children}</span>;
}

function StatusMark({ status, suspended }: { status: MyProfile["accountStatus"]; suspended: boolean }) {
  const label = suspended ? "Suspended" : status === "approved" ? "Approved" : status === "rejected" ? "Rejected" : "Pending Review";
  const alert = status === "rejected" || suspended;
  return <span className={`inline-flex min-h-8 items-center border px-3 text-xs tracking-wide ${alert ? "border-wine text-wine" : "border-line"}`}>{label}</span>;
}

function kycLabel(kyc: string): string {
  if (kyc === "verified") return "Approved";
  if (kyc === "rejected") return "Rejected";
  if (kyc === "pending") return "Pending Review";
  return "Not submitted";
}

function standing(bid: AccountData["bids"][number], won: Set<string>): string {
  if (won.has(bid.lot.id)) return "Won";
  if (bid.lot.archived) return "Lost";
  if (bid.lot.phase === "live" || bid.lot.phase === "upcoming") return bid.leading ? "Leading" : "Outbid";
  return "Lost";
}

function timeLeft(endsAt: string): string {
  const ms = new Date(endsAt).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "Closed";
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m left`;
}

function orderLabel(item: Purchase): string {
  if (item.forfeitedAt) return "Released";
  if (item.fulfillment === "delivered") return "Delivered";
  if (item.fulfillment === "shipping") return "Shipped";
  if (item.fulfillment === "packing") return "Preparing";
  if (item.paidAt || item.fulfillment === "paid") return "Paid";
  return "Unpaid";
}
