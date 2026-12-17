export function LetterFlight({ phase, lines }: { phase: "fold" | "seal" | "fly"; lines: string[] }) {
  return (
    <div className="letter-flight" role="status" aria-live="polite">
      <p className="sr-only">Sending</p>
      <div className={`letter-pack ${phase}`}>
        <div className="letter-paper">
          <p className="font-display text-2xl italic">Goharon</p>
          {lines.filter(Boolean).map((line) => (
            <p key={line} className="mt-2 truncate text-sm">{line}</p>
          ))}
        </div>
        <div className="letter-envelope">
          <div className="letter-flap" />
          <img src="/goharon-seal.png" alt="" className="letter-seal" />
        </div>
      </div>
    </div>
  );
}
