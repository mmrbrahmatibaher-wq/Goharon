/** Google reCAPTCHA v2 for https://goharon.grok.me. Server only. Never imported by the browser. */
const HOUSE_RECAPTCHA_SECRET = "6LdrZ0guAAAAAOnjjsGk-dZBF27Bt4vLAvD_GMkA";
const SECRET = process.env.RECAPTCHA_SECRET_KEY?.trim() || HOUSE_RECAPTCHA_SECRET;

export async function verifyTurnstile(token: string | null, _remoteIp?: string | null): Promise<boolean> {
  if (!SECRET || !token || token.length < 20 || token.length > 4096) return false;
  const body = new URLSearchParams({ secret: SECRET, response: token });
  try {
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data.success) {
      console.error(JSON.stringify({ event: "recaptcha.rejected", codes: data["error-codes"] ?? [] }));
    }
    return Boolean(data.success);
  } catch {
    return false;
  }
}
