export function visitorKey(): string {
  const key = "goharon-visitor";
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-z0-9-]{8,80}$/i.test(existing)) return existing;
    const next = crypto.randomUUID();
    localStorage.setItem(key, next);
    return next;
  } catch {
    return "anonymous-visitor";
  }
}
