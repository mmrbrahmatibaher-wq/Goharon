import { usd } from "@/lib/maison/format";

const STEPS = [
  {
    n: "01",
    title: "The house lists the lot",
    body: "Only an administrator creates a lot: department, specifications, photographs, opening bid, minimum increment, and sale window.",
  },
  {
    n: "02",
    title: "Review and publish",
    body: "A draft stays private. Once published, a lot is Upcoming until the start time, then Live.",
  },
  {
    n: "03",
    title: "Bidders sign in",
    body: "A bid is accepted only from a real account. A suspended account cannot bid.",
  },
  {
    n: "04",
    title: "Place a bid",
    body: "One database statement checks the amount, that the sale is live, and the minimum increment together. A bid that is too low is never written.",
  },
  {
    n: "05",
    title: "The sale closes",
    body: "When time runs out, the highest valid bid is the provisional winner, unless a reserve was set and not met. A bid in the final two minutes extends the close by two minutes.",
  },
  {
    n: "06",
    title: "Settlement",
    body: "The winner can record that they are ready to settle. This preview does not take payment, calculate final tax, or ship the piece.",
  },
];

export function GuideBody({ embedded = false }: { embedded?: boolean }) {
  const Title = embedded ? "h2" : "h1";
  return (
    <div className="mx-auto max-w-3xl px-4 py-14">
      <p className="font-display text-sm tracking-widest text-gold-ink" dir="ltr">
        The sale
      </p>
      <Title className="mt-3 text-3xl font-medium md:text-5xl">How a Goharon sale works</Title>
      <p className="mt-4 text-muted">
        Departments follow the kind of object. Karat, weight, stone, brand, and price are filters, not separate shelves. That keeps the room orderly as the catalogue grows.
      </p>
      <ol className="mt-12 space-y-8">
        {STEPS.map((step) => (
          <li key={step.n} className="grid grid-cols-[auto_1fr] gap-4 border-t border-line pt-6">
            <span className="font-display text-2xl text-gold-ink" dir="ltr">
              {step.n}
            </span>
            <div>
              <h2 className="text-xl font-medium">{step.title}</h2>
              <p className="mt-2 text-sm text-ink-soft">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="mt-14 border border-line bg-paper p-6">
        <h2 className="text-xl font-medium">What is accepted</h2>
        <p className="mt-3 text-sm text-muted">
          A ring opens at {usd(100_000)} with a minimum raise of {usd(5_000)}.
        </p>
        <ul className="mt-4 space-y-2 text-sm">
          <li>The first bid of {usd(100_000)} is accepted.</li>
          <li>The next bid must be at least {usd(105_000)}.</li>
          <li>A bid of {usd(102_000)} is refused. The raise is not enough.</li>
          <li>At the close, the highest valid bid is reviewed.</li>
          <li>If the reserve is {usd(120_000)} and the last bid is {usd(115_000)}, the lot is unsold.</li>
        </ul>
      </section>
      <section className="mt-8 text-sm text-muted">
        <p>
          The buyer's premium is calculated on the hammer price. Tax and insured shipping are added on an invoice in a live operation. Do not publish an administrator password, and change it before any real use.
        </p>
      </section>
    </div>
  );
}
