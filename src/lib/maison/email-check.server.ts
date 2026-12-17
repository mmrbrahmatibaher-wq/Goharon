/**
 * Sign-up check: the address must be shaped like an email, and the domain must
 * actually accept mail (MX, or an A record when the domain has no MX).
 * A DNS timeout does not block a real person. A domain that does not exist does.
 */
import { Resolver } from "node:dns/promises";

const resolver = new Resolver();

const DISPOSABLE = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "sharklasers.com",
]);

export function emailShape(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (v.length < 6 || v.length > 254 || /\s/.test(v) || v.includes("..")) return false;
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(v);
}

function timeout<T>(ms: number): Promise<T> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), ms);
  });
}

export async function emailCanReceive(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = email.trim().toLowerCase();
  if (!emailShape(v)) return { ok: false, error: "Enter a valid email address." };
  const domain = v.slice(v.lastIndexOf("@") + 1);
  if (
    DISPOSABLE.has(domain) ||
    domain.endsWith(".invalid") ||
    domain.endsWith(".test") ||
    domain.endsWith(".example") ||
    domain.endsWith(".localhost")
  ) {
    return { ok: false, error: "That email domain does not receive mail. Use a real address." };
  }
  try {
    const mx = await Promise.race([resolver.resolveMx(domain), timeout<never>(2500)]);
    const raw = mx.map((row) => row.exchange.replace(/\.$/, "").toLowerCase());
    if (raw.length === 0 || raw.some((host) => host === "" || host === ".")) {
      return { ok: false, error: "That email domain does not receive mail. Use a real address." };
    }
    return { ok: true };
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "ETIMEOUT" || code === "ESERVFAIL" || code === "EAGAIN" || code === "ETIME") {
      return { ok: true };
    }
    if (code !== "ENOTFOUND" && code !== "ENODATA" && code !== "EFORMERR") {
      return { ok: true };
    }
  }
  try {
    const v4 = await Promise.race([resolver.resolve4(domain), timeout<string[]>(2000)]);
    if (v4.length > 0) return { ok: true };
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "ETIMEOUT" || code === "ESERVFAIL" || code === "EAGAIN") return { ok: true };
  }
  return { ok: false, error: "That email domain does not receive mail. Use a real address." };
}
