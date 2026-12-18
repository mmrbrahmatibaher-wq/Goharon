import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Menu, Search, User, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CATEGORIES } from "@/lib/maison/catalog";
import { getHouseLook, listLots, noteVisit } from "@/lib/maison/api";
import { visitorKey } from "@/lib/maison/visitor";
import { auctionSearch, jewelrySearch } from "@/lib/maison/search";
import type { LotCard } from "@/lib/maison/types";
import { Concierge } from "@/components/concierge";
import { useHouseProfile } from "@/lib/maison/use-profile";

type JewelTab = "rare" | "all" | "rings" | "bracelets" | "necklaces" | "earrings";

const JEWEL_TABS: { id: JewelTab; label: string }[] = [
  { id: "rare", label: "The Rare Stones" },
  { id: "all", label: "All collections" },
  { id: "rings", label: "Rings" },
  { id: "bracelets", label: "Bracelets" },
  { id: "necklaces", label: "Necklaces" },
  { id: "earrings", label: "Earrings" },
];

const MENU_CATS = ["rings", "bracelets", "necklaces", "earrings", "brooches", "watches"] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const home = path === "/";
  const [theme, setTheme] = useState("classic");
  // Mail is sent by the outbox worker (cron / admin), never by page views (QA SEC-05, MAIL-02, MAIL-06).
  useEffect(() => {
    let cancel = false;
    getHouseLook()
      .then((look) => {
        if (!cancel) setTheme(look.theme);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);
  useEffect(() => {
    void noteVisit({ data: { category: "site", visitor: visitorKey() } }).catch(() => undefined);
  }, []);
  const facePage = /\/(verify-face|capture-face)$/.test(path);
  const page =
    theme === "noir" ? "bg-[#141414] text-[#f7f4ee]" : theme === "festal" ? "bg-[#f4ead8] text-ink" : "bg-white text-ink";
  return (
    <div className={`min-h-screen ${page}`}>
      <Header />
      <main className={home ? "" : facePage ? "pt-14" : "pt-14 sm:pt-28 xl:pt-36"}>{children}</main>
      {facePage ? null : <Footer />}
      {facePage ? null : <Concierge />}
      {theme === "christmas" ? <Snow /> : null}
    </div>
  );
}

function Header() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const home = path === "/";
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState(false);
  const [query, setQuery] = useState("");
  const [hover, setHover] = useState(false);
  const [panel, setPanel] = useState<null | "jewel" | "watches">(null);
  const [jewelTab, setJewelTab] = useState<JewelTab>("all");
  const [preview, setPreview] = useState<LotCard[]>([]);
  const [pastHero, setPastHero] = useState(false);
  const { user } = useHouseProfile();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > window.innerHeight * 0.72);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    setPanel(null);
  }, [path]);

  useEffect(() => {
    if (!panel) return;
    let cancel = false;
    const query =
      panel === "watches"
        ? { category: "watches" }
        : jewelTab === "rare"
          ? { tier: "high" }
          : jewelTab === "all"
            ? {}
            : { category: jewelTab };
    listLots({ data: query })
      .then((rows) => {
        if (cancel) return;
        const next = rows.filter((lot) => (panel === "watches" ? lot.category === "watches" : lot.category !== "watches"));
        setPreview(next.slice(0, 4));
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [panel, jewelTab]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    setFind(false);
    setOpen(false);
    setPanel(null);
    void navigate({ to: "/jewelry", search: jewelrySearch({ q }) });
  }

  const solid = !home || hover || pastHero || open || find || panel !== null;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
        solid ? "border-b border-black/10 bg-white text-ink" : "border-b border-transparent bg-transparent text-white"
      }`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false);
        setPanel(null);
      }}
    >
      <div className="relative mx-auto max-w-[1600px] px-3 sm:px-6">
        <div className="relative flex h-14 items-center justify-center sm:h-[5.25rem]">
          <div className="absolute left-0 flex items-center">
            <button
              type="button"
              className="grid size-9 place-items-center xl:hidden"
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X className="size-4" strokeWidth={1} /> : <Menu className="size-4" strokeWidth={1} />}
            </button>
            <button
              type="button"
              aria-label="Search jewelry"
              aria-expanded={find}
              className="grid size-9 place-items-center sm:hidden"
              onClick={() => setFind((value) => !value)}
            >
              <Search className="size-4" strokeWidth={1.25} />
            </button>
          </div>
          <Link to="/" className="shrink-0 px-16 sm:px-0" onClick={() => setOpen(false)}>
            <img
              src="/goharon-logo.png"
              alt="Goharon"
              className={`h-[1.15rem] w-auto max-w-[6.25rem] object-contain sm:h-11 sm:max-w-none ${solid ? "" : "brightness-0 invert"}`}
            />
          </Link>
          <div className="absolute right-0 flex items-center">
            <button
              type="button"
              aria-label="Search jewelry"
              aria-expanded={find}
              className="hidden size-11 place-items-center sm:grid"
              onClick={() => setFind((value) => !value)}
            >
              <Search className="size-5" strokeWidth={1.25} />
            </button>
            <Link
              to={user ? "/account" : "/login"}
              search={user ? undefined : { redirect: "/account", mode: "in" }}
              aria-label="Account"
              className="grid size-9 place-items-center sm:size-11"
            >
              <User className="size-4 sm:size-5" strokeWidth={1.25} />
            </Link>
          </div>
        </div>
        {find ? (
          <div className="border-t border-black/10 bg-white px-6 py-12 text-ink">
            <div className="relative mx-auto max-w-3xl">
              <button
                type="button"
                className="absolute right-0 top-0 text-xl leading-none"
                aria-label="Close search"
                onClick={() => setFind(false)}
              >
                ×
              </button>
              <p className="text-center font-display text-5xl italic">Goharon</p>
              <form className="mx-auto mt-10 flex max-w-lg items-end gap-3" onSubmit={submitSearch}>
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search products"
                  aria-label="Search products"
                  className="min-w-0 flex-1 border-b border-black/50 bg-transparent pb-2 text-sm outline-none"
                />
                <button type="submit" className="bg-black px-5 py-3 text-[11px] uppercase tracking-[0.16em] text-white">
                  Search
                </button>
              </form>
            </div>
          </div>
        ) : null}
        <nav className="hidden items-center justify-center gap-8 pb-4 xl:flex">
          <Link
            to="/jewelry"
            search={jewelrySearch({ tier: "high" })}
            className={`text-[11px] uppercase tracking-[0.18em] ${panel === "jewel" && jewelTab === "rare" ? "border-b border-current pb-1" : ""}`}
            onMouseEnter={() => {
              setPanel("jewel");
              setJewelTab("rare");
            }}
          >
            High jewelry
          </Link>
          <Link
            to="/jewelry"
            search={jewelrySearch()}
            className={`text-[11px] uppercase tracking-[0.18em] ${panel === "jewel" && jewelTab !== "rare" ? "border-b border-current pb-1" : ""}`}
            onMouseEnter={() => {
              setPanel("jewel");
              setJewelTab("all");
            }}
          >
            Jewelry
          </Link>
          <Link
            to="/jewelry/$category"
            params={{ category: "watches" }}
            search={jewelrySearch()}
            className={`text-[11px] uppercase tracking-[0.18em] ${panel === "watches" ? "border-b border-current pb-1" : ""}`}
            onMouseEnter={() => setPanel("watches")}
          >
            Watches
          </Link>
          <Link to="/guide" className="text-[11px] uppercase tracking-[0.18em]" onMouseEnter={() => setPanel(null)}>
            The house
          </Link>
        </nav>
      </div>
      {panel ? (
        <div className="hidden border-t border-black/10 bg-white px-8 pb-10 pt-7 text-ink xl:block">
          <div className="mx-auto max-w-[1100px]">
            {panel === "jewel" ? (
              <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
                {JEWEL_TABS.map((tab) =>
                  tab.id === "rare" || tab.id === "all" ? (
                    <Link
                      key={tab.id}
                      to="/jewelry"
                      search={jewelrySearch(tab.id === "rare" ? { tier: "high" } : {})}
                      className={`text-[11px] uppercase tracking-[0.16em] ${jewelTab === tab.id ? "border-b border-ink" : "text-ink/70"}`}
                      onMouseEnter={() => setJewelTab(tab.id)}
                      onClick={() => setPanel(null)}
                    >
                      {tab.label}
                    </Link>
                  ) : (
                    <Link
                      key={tab.id}
                      to="/jewelry/$category"
                      params={{ category: tab.id }}
                      search={jewelrySearch()}
                      className={`text-[11px] uppercase tracking-[0.16em] ${jewelTab === tab.id ? "border-b border-ink" : "text-ink/70"}`}
                      onMouseEnter={() => setJewelTab(tab.id)}
                      onClick={() => setPanel(null)}
                    >
                      {tab.label}
                    </Link>
                  ),
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center gap-8">
                <Link
                  to="/jewelry/$category"
                  params={{ category: "watches" }}
                  search={jewelrySearch()}
                  className="border-b border-ink text-[11px] uppercase tracking-[0.16em]"
                  onClick={() => setPanel(null)}
                >
                  All watches
                </Link>
                <Link
                  to="/jewelry/$category"
                  params={{ category: "watches" }}
                  search={jewelrySearch({ tier: "high" })}
                  className="text-[11px] uppercase tracking-[0.16em] text-ink/70"
                  onClick={() => setPanel(null)}
                >
                  Exceptional watches
                </Link>
              </div>
            )}
            <div className="mt-8 grid grid-cols-4 gap-6">
              {preview.map((lot) => (
                <Link
                  key={lot.id}
                  to="/lots/$slug"
                  params={{ slug: lot.slug }}
                  className="text-center"
                  onClick={() => setPanel(null)}
                >
                  <span className="relative block aspect-square w-full overflow-hidden bg-[#f3f2ec]">
                    <img src={lot.image} alt="" className="absolute inset-0 h-full w-full object-contain object-center p-2" />
                  </span>
                  <p className="mt-3 text-[11px] uppercase tracking-[0.14em]">{lot.title}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {typeof document !== "undefined" ? <MaisonMenu open={open} onClose={() => setOpen(false)} signedIn={Boolean(user)} /> : null}
    </header>
  );
}

function MaisonMenu({ open, onClose, signedIn }: { open: boolean; onClose: () => void; signedIn: boolean }) {
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setPresent(true);
      const frame = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setPresent(false), 300);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (!present || typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`fixed inset-0 z-[80] flex flex-col bg-white text-ink transition-transform duration-300 ease-out ${shown ? "menu-in translate-x-0" : "-translate-x-full"}`}
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[72px] items-center justify-between border-b border-black/10 px-3">
        <button type="button" className="grid size-11 place-items-center" aria-label="Close menu" onClick={onClose}>
          <X className="size-6" strokeWidth={1} />
        </button>
        <img src="/goharon-logo.png" alt="Goharon" className="h-9 w-auto" />
        <span className="size-11" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-8 pb-24">
        <nav className="flex flex-col">
          <Link to="/jewelry" search={jewelrySearch({ tier: "high" })} className="border-b border-black/10 py-4 font-display text-[2rem] leading-none" onClick={onClose}>
            High jewelry
          </Link>
          <Link to="/jewelry" search={jewelrySearch()} className="border-b border-black/10 py-4 font-display text-[2rem] leading-none" onClick={onClose}>
            Jewelry
          </Link>
          <Link to="/jewelry/$category" params={{ category: "watches" }} search={jewelrySearch()} className="border-b border-black/10 py-4 font-display text-[2rem] leading-none" onClick={onClose}>
            Watches
          </Link>
          <Link to="/guide" className="border-b border-black/10 py-4 font-display text-[2rem] leading-none" onClick={onClose}>
            The house
          </Link>
          <Link
            to={signedIn ? "/account" : "/login"}
            search={signedIn ? undefined : { redirect: "/account", mode: "up" }}
            className="border-b border-black/10 py-4 font-display text-[2rem] leading-none"
            onClick={onClose}
          >
            Account
          </Link>
        </nav>
        <p className="mt-10 text-[11px] uppercase tracking-[0.28em] text-muted">Jewelry</p>
        <ul className="mt-4 grid gap-3">
          {JEWEL_TABS.map((tab) => (
            <li key={tab.id}>
              {tab.id === "rare" || tab.id === "all" ? (
                <Link to="/jewelry" search={jewelrySearch(tab.id === "rare" ? { tier: "high" } : {})} className="text-sm uppercase tracking-[0.14em]" onClick={onClose}>
                  {tab.label}
                </Link>
              ) : (
                <Link to="/jewelry/$category" params={{ category: tab.id }} search={jewelrySearch()} className="text-sm uppercase tracking-[0.14em]" onClick={onClose}>
                  {tab.label}
                </Link>
              )}
            </li>
          ))}
          {CATEGORIES.filter((item) => (MENU_CATS as readonly string[]).includes(item.id) && item.id === "brooches").map((item) => (
            <li key={item.id}>
              <Link to="/jewelry/$category" params={{ category: item.id }} search={jewelrySearch()} className="text-sm uppercase tracking-[0.14em]" onClick={onClose}>
                {item.en}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

function Footer() {
  return (
    <footer className="border-t border-black/10 bg-white text-ink">
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-[13px] uppercase tracking-[0.28em]">Subscribe to our newsletter</p>
        <form
          className="mx-auto mt-8 flex max-w-md"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            form.reset();
          }}
        >
          <input
            type="email"
            required
            placeholder="Email"
            aria-label="Email"
            className="min-h-12 flex-1 border-b border-ink bg-transparent px-2 text-sm outline-none"
          />
          <button type="submit" className="min-h-12 bg-ink px-5 text-[11px] uppercase tracking-[0.18em] text-white">
            Subscribe
          </button>
        </form>
      </div>
      <div className="mx-auto grid max-w-6xl gap-10 border-t border-black/10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.14em]">Customer care</p>
          <ul className="mt-6 space-y-3 text-[12px] uppercase tracking-[0.08em]">
            <li><Link to="/guide">How bidding works</Link></li>
            <li><Link to="/account">Your account</Link></li>
            <li><Link to="/auctions" search={auctionSearch({ phase: "live" })}>Live auctions</Link></li>
            <li><Link to="/guide">Conditions of sale</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.14em]">The house</p>
          <ul className="mt-6 space-y-3 text-[12px] uppercase tracking-[0.08em]">
            <li><Link to="/jewelry" search={jewelrySearch({ tier: "high" })}>The Rare Stones</Link></li>
            <li><Link to="/jewelry/$category" params={{ category: "rings" }} search={jewelrySearch()}>Rings</Link></li>
            <li><Link to="/jewelry/$category" params={{ category: "watches" }} search={jewelrySearch()}>Watches</Link></li>
            <li><Link to="/auctions" search={auctionSearch({ phase: "live" })}>Live auctions</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.14em]">Legal</p>
          <ul className="mt-6 space-y-3 text-[12px] uppercase tracking-[0.08em]">
            <li><Link to="/guide">Terms of use</Link></li>
            <li><Link to="/guide">Privacy</Link></li>
            <li><Link to="/guide">Conditions of sale</Link></li>
          </ul>
        </div>
        <div>
          <img src="/goharon-logo.png" alt="Goharon" className="h-8 w-auto" />
          <a href="mailto:goharon.team@gmail.com?subject=Goharon" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4">
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
              <rect x="3" y="5" width="18" height="14" rx="1.5" />
              <path d="M4 7l8 6 8-6" />
            </svg>
            goharon.team@gmail.com
          </a>
          <p className="mt-5 max-w-xs text-sm leading-6 text-muted">
            Gold, diamonds, and collectible jewels, offered by timed auction. This preview does not take payment.
          </p>
        </div>
      </div>
    </footer>
  );
}

function Snow() {
  const flakes = Array.from({ length: 64 }, (_, index) => index);
  return (
    <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" aria-hidden>
      {flakes.map((index) => {
        const size = index % 7 === 0 ? 8 : index % 3 === 0 ? 5 : 3;
        return (
          <span
            key={index}
            className="snowflake"
            style={{
              left: `${(index * 13.7) % 100}%`,
              animationDelay: `-${(index * 0.83) % 16}s`,
              animationDuration: `${8 + (index % 9)}s`,
              opacity: 0.4 + (index % 5) * 0.12,
              width: size,
              height: size,
              filter: index % 6 === 0 ? "blur(0.6px)" : undefined,
              ["--drift" as string]: `${(index % 2 === 0 ? 1 : -1) * (10 + (index % 18))}px`,
            }}
          />
        );
      })}
    </div>
  );
}
