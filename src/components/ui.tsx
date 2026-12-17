import type { ButtonHTMLAttributes, ReactNode } from "react";

const tones = {
  ink: "bg-ink text-ivory hover:bg-ink-soft",
  ghost: "border border-line bg-transparent text-ink hover:border-gold",
  gold: "bg-gold text-ink hover:bg-gold-soft",
  ivory: "bg-ivory text-ink hover:bg-paper",
} as const;

export function Button({
  tone = "ink",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof tones }) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center px-5 text-sm font-medium transition-colors duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
    />
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  );
}

export const controlClass =
  "min-h-11 w-full border border-line bg-paper px-3 text-base text-ink outline-none transition-colors duration-200 focus-visible:border-gold sm:text-sm";
