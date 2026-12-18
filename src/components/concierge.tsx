import { Link } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { useEffect, useState } from "react";
import { mySupport, postSupport } from "@/lib/maison/api";
import { jewelrySearch } from "@/lib/maison/search";
import { visitorKey } from "@/lib/maison/visitor";

const ANSWERS: { q: string; a: string }[] = [
  { q: "How do I place a bid?", a: "Open a lot, sign in with an approved account, and enter a bid at or above the next minimum. The house records it on the server." },
  { q: "When do I pay?", a: "If you win, you have 48 hours. Checkout is a sandbox in this preview and does not charge a bank." },
  { q: "Is the piece authentic?", a: "Each lot states whether the house has examined documents. A reference image is not a photograph of the piece for sale." },
  { q: "How do I track a won lot?", a: "Open your account. A won lot stays there with its payment window." },
];

export function Concierge() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [thread, setThread] = useState<{ from: "you" | "house"; text: string }[]>([]);
  const [feedback, setFeedback] = useState(false);
  const [compact, setCompact] = useState(false);
  const full = open && compact;

  useEffect(() => {
    const query = window.matchMedia("(max-width: 800px)");
    const sync = () => setCompact(query.matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!full) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [full]);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    const pull = () => {
      void mySupport({ data: { clientKey: visitorKey() } })
        .then((rows) => {
          if (stop) return;
          const next: { from: "you" | "house"; text: string }[] = [];
          for (const row of rows) {
            next.push({ from: "you", text: row.body });
            if (row.reply) next.push({ from: "house", text: row.reply });
          }
          if (next.length) setThread(next);
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [open]);

  function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const known = ANSWERS.find((item) => item.q.toLowerCase() === trimmed.toLowerCase());
    setThread((prev) => [
      ...prev,
      { from: "you", text: trimmed },
      { from: "house", text: known ? known.a : "Sent to the house. A reply appears here." },
    ]);
    setDraft("");
    void postSupport({ data: { clientKey: visitorKey(), email: "", body: trimmed } }).catch(() => undefined);
  }

  return (
    <div
      className={full ? "fixed inset-0 z-[90] flex h-[100dvh] w-full flex-col bg-white" : "fixed bottom-5 right-4 z-[70] flex flex-col items-end gap-3 sm:right-6"}
      style={
        full
          ? { position: "fixed", top: 0, right: 0, bottom: 0, left: 0, zIndex: 90, display: "flex", flexDirection: "column", width: "100%", height: "100dvh", background: "#fff" }
          : undefined
      }
    >
      {open ? (
        <section
          className={
            full
              ? "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-white text-ink"
              : "flex max-h-[min(32rem,calc(100svh-6.5rem))] w-[min(100vw-2rem,20.5rem)] flex-col overflow-hidden border border-black/10 bg-white text-ink shadow-[0_12px_40px_rgba(0,0,0,0.12)]"
          }
          aria-label="House assistance"
        >
          <div className={`flex items-center justify-between px-4 ${full ? "pt-[max(1rem,env(safe-area-inset-top))]" : "pt-4"}`}>
            <p className="font-display text-2xl italic leading-none">Goharon</p>
            <button type="button" className="grid size-8 place-items-center text-lg leading-none" aria-label="Close assistance" onClick={() => setOpen(false)}>
              ⌄
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
            <p className="mt-3 text-[11px] leading-5 text-neutral-500">
              Messages stay on this page. For how the house handles information, see the{" "}
              <Link to="/guide" className="underline">guide</Link>.
            </p>
            <p className="mt-3 text-[13px] leading-5">The house is here to help. Choose one of the options below.</p>
            <div className="mt-3 grid gap-2">
              <a className={pill} href="mailto:goharon.team@gmail.com">Email us</a>
              <a className={pill} href="mailto:goharon.team@gmail.com?subject=Appointment">Book an appointment</a>
              <Link to="/jewelry" search={jewelrySearch()} className={pill}>Find a jewel</Link>
              <Link to="/account" className={pill}>Track your lot</Link>
              <button type="button" className={pill} onClick={() => setFeedback((value) => !value)}>Site feedback</button>
            </div>
            {feedback ? (
              <form
                className="mt-3 flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  ask(draft);
                  setFeedback(false);
                }}
              >
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Tell the house what to improve"
                  className="min-h-16 min-w-0 flex-1 border border-black/15 p-2 text-sm outline-none"
                />
                <button type="submit" className="grid size-10 shrink-0 place-items-center" aria-label="Send">
                  <Send className="size-4" strokeWidth={1.5} />
                </button>
              </form>
            ) : null}
            <p className="mt-4 text-[11px] uppercase tracking-[0.16em] text-neutral-500">Often asked</p>
            <div className="mt-2 grid gap-1">
              {ANSWERS.map((item) => (
                <button key={item.q} type="button" className="text-left text-[13px] underline underline-offset-2" onClick={() => ask(item.q)}>
                  {item.q}
                </button>
              ))}
            </div>
            {thread.length ? (
              <ul className={`mt-3 space-y-2 overflow-y-auto text-[13px] leading-5 ${full ? "" : "max-h-28"}`}>
                {thread.map((item, index) => (
                  <li key={`${item.from}-${index}`} className={item.from === "you" ? "text-right text-neutral-600" : ""}>
                    {item.text}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <form
            className={`flex items-center gap-2 border-t border-black/10 px-4 py-2.5 ${full ? "pb-[max(0.625rem,env(safe-area-inset-bottom))]" : ""}`}
            onSubmit={(event) => {
              event.preventDefault();
              ask(draft);
            }}
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Type a question"
              aria-label="Type a question"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
            />
            <button type="submit" className="grid size-10 shrink-0 place-items-center" aria-label="Send">
              <Send className="size-4" strokeWidth={1.5} />
            </button>
          </form>
        </section>
      ) : null}
      <button
        type="button"
        aria-label={open ? "Close assistance" : "Open assistance"}
        aria-expanded={open}
        className={`grid size-14 place-items-center rounded-full bg-[#c8102e] text-white shadow-lg ${full ? "hidden" : ""}`}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" className="size-7" aria-hidden fill="currentColor">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8A2.5 2.5 0 0 1 17.5 16H9l-4.2 3.2A.8.8 0 0 1 3.5 18.6V5.5Z" />
        </svg>
      </button>
    </div>
  );
}

const pill = "block rounded-full border border-black/10 bg-[#f6f6f6] px-4 py-2.5 text-center text-[13px]";
