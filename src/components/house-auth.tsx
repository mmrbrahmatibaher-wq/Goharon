import { useEffect, useRef, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth/client";
import { saveContact, warmHouse } from "@/lib/maison/api";
import { documentKindFor, documentLabel, RESIDENCES } from "@/lib/maison/countries";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { DocumentCapture } from "@/components/document-capture";

const BEARER_KEY = "grok-auth.bearer-token";
const RECAPTCHA_SITE_KEY = "6LdrZ0guAAAAAOeIDv4tUzm8LnFwPJvRp8f8ov5W";
const DRAFT_KEY = "goharon.signup.draft";
const FACE_KEY = "goharon.face.result";
const DOC_KEY = "goharon.doc.result";

type Mode = "in" | "up";
type Field = "" | "form" | "name" | "phone" | "occupation" | "address" | "card" | "email" | "password" | "robot" | "postal" | "document" | "country" | "face";
type Grecaptcha = {
  ready: (cb: () => void) => void;
  render: (el: HTMLElement, opts: Record<string, unknown>) => number;
  getResponse: (widgetId?: number) => string;
  reset: (widgetId?: number) => void;
};

function validEmail(value: string) {
  const v = value.trim().toLowerCase();
  if (v.length < 6 || v.length > 254 || /\s/.test(v) || v.includes("..")) return false;
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(v);
}

function isLivePreviewHost() {
  return typeof window !== "undefined" && window.location.hostname.endsWith(".grok-sandbox.com");
}

function clearBearer() {
  try {
    sessionStorage.removeItem(BEARER_KEY);
  } catch {
    /* storage blocked */
  }
}

function fieldError(status: number, body: { message?: string; code?: string }, mode: Mode): { field: Field; message: string } {
  const code = String(body.code ?? "").toUpperCase();
  const message = String(body.message ?? "").trim();
  if (status === 429 || code.includes("TOO_MANY") || /too many/i.test(message)) {
    return { field: "form", message: "Too many attempts. Wait a few minutes, then press the button again. The email and password were not the problem." };
  }
  if (code === "INVALID_EMAIL" || /invalid email address|enter a valid email/i.test(message)) {
    return { field: "email", message: "Email: this address is not valid. Use a full address like name@example.com." };
  }
  if (code === "USER_ALREADY_EXISTS" || /already exists|already registered/i.test(message)) {
    return { field: "email", message: "Email: an account with this address already exists. Switch to Already registered and sign in." };
  }
  if (code === "PASSWORD_TOO_SHORT" || /password is too short|password too short/i.test(message)) {
    return { field: "password", message: "Password: it is too short. Use at least 8 characters." };
  }
  if (code === "INVALID_PASSWORD" || /invalid password/i.test(message)) {
    return { field: "password", message: "Password: it was not accepted. Use at least 8 characters." };
  }
  if (code === "USER_NOT_FOUND" || /user not found/i.test(message)) {
    return { field: "email", message: "Email: no account uses this address. Create an account, or check the spelling." };
  }
  if (code === "INVALID_EMAIL_OR_PASSWORD" || /invalid email or password/i.test(message)) {
    return { field: "password", message: "Email or password: they do not match. Check the spelling of the email and retype the password." };
  }
  if (/robot/i.test(message)) return { field: "robot", message: "Verification: tick I'm not a robot, then submit again." };
  if (/does not receive|could not confirm/i.test(message)) return { field: "email", message: `Email: ${message}` };
  if (message) return { field: "form", message };
  return {
    field: "form",
    message: mode === "up" ? "The account could not be created. Check the email and the password (at least 8 characters)." : "Sign-in failed. Check the email and the password.",
  };
}

export function HouseAuthForm({
  redirectTo,
  initialMode = "in",
  presetEmail = "",
}: {
  redirectTo: string;
  initialMode?: Mode;
  presetEmail?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [occupation, setOccupation] = useState("");
  const [income, setIncome] = useState("");
  const [country, setCountry] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentCaptureId, setDocumentCaptureId] = useState("");
  const [faceCaptureId, setFaceCaptureId] = useState("");
  const [faceHuman, setFaceHuman] = useState<number | null>(null);
  const [faceAge, setFaceAge] = useState<number | null>(null);
  const [showDoc, setShowDoc] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [address, setAddress] = useState("");
  const [card, setCard] = useState("");
  const [email, setEmail] = useState(presetEmail);
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState("");
  const [field, setField] = useState<Field>("");
  const [pending, setPending] = useState(false);
  const [trap, setTrap] = useState("");
  const [review, setReview] = useState<"" | "sent" | "pending" | "rejected">("");
  const opened = useRef(Date.now());
  const tokenRef = useRef("");
  const widgetRef = useRef<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  function fail(next: Field, message: string) {
    setField(next);
    setError(message);
  }

  function readCaptcha(): string {
    const api = (window as Window & { grecaptcha?: Grecaptcha }).grecaptcha;
    const live = widgetRef.current != null && api?.getResponse ? String(api.getResponse(widgetRef.current) || "") : "";
    const token = (live || tokenRef.current).trim();
    if (token) tokenRef.current = token;
    return token;
  }

  function resetCaptcha() {
    tokenRef.current = "";
    const api = (window as Window & { grecaptcha?: Grecaptcha }).grecaptcha;
    if (widgetRef.current != null) api?.reset(widgetRef.current);
  }

  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null") as Record<string, string> | null;
      if (draft && initialMode === "up") {
        if (draft.firstName) setFirstName(draft.firstName);
        if (draft.lastName) setLastName(draft.lastName);
        if (draft.phone) setPhone(draft.phone);
        if (draft.occupation) setOccupation(draft.occupation);
        if (draft.income) setIncome(draft.income);
        if (draft.country) setCountry(draft.country);
        if (draft.postalCode) setPostalCode(draft.postalCode);
        if (draft.documentNumber) setDocumentNumber(draft.documentNumber);
        if (draft.address) setAddress(draft.address);
        if (draft.email) setEmail(draft.email);
      }
      const face = JSON.parse(sessionStorage.getItem(FACE_KEY) || "null") as { id?: string; human?: number; age?: number } | null;
      if (face?.id && typeof face.human === "number" && face.human >= 0.85 && typeof face.age === "number" && face.age >= 18) {
        setFaceCaptureId(face.id);
        setFaceHuman(face.human);
        setFaceAge(face.age);
      }
      const doc = JSON.parse(sessionStorage.getItem(DOC_KEY) || "null") as { id?: string } | null;
      if (doc?.id) setDocumentCaptureId(doc.id);
    } catch {
      /* storage blocked */
    }
    setHydrated(true);
  }, [initialMode]);

  useEffect(() => {
    if (!hydrated || mode !== "up") return;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ firstName, lastName, phone, occupation, income, country, postalCode, documentNumber, address, email }),
      );
    } catch {
      /* storage blocked */
    }
  }, [hydrated, mode, firstName, lastName, phone, occupation, income, country, postalCode, documentNumber, address, email]);

  useEffect(() => {
    if (review) return;
    let dead = false;
    let timer = 0;
    const paint = () => {
      const grecaptcha = (window as Window & { grecaptcha?: Grecaptcha }).grecaptcha;
      if (dead || !grecaptcha || !boxRef.current || boxRef.current.childElementCount > 0) return;
      grecaptcha.ready(() => {
        if (dead || !boxRef.current || boxRef.current.childElementCount > 0) return;
        widgetRef.current = grecaptcha.render(boxRef.current, {
          sitekey: RECAPTCHA_SITE_KEY,
          callback: (token: string) => {
            tokenRef.current = token;
            setField((current) => (current === "robot" ? "" : current));
            setError((current) => (current.startsWith("Verification") ? "" : current));
          },
          "expired-callback": () => {
            tokenRef.current = "";
            setField("robot");
            setError("Verification: the box expired. Tick I'm not a robot again.");
          },
          "error-callback": () => {
            tokenRef.current = "";
            setField("robot");
            setError("Verification: Google reCAPTCHA could not start. Refresh the page and tick it again.");
          },
        });
      });
    };
    const existing = (window as Window & { grecaptcha?: Grecaptcha }).grecaptcha;
    if (existing) paint();
    else {
      let script = document.querySelector<HTMLScriptElement>("script[data-goharon-recaptcha]");
      if (!script) {
        script = document.createElement("script");
        script.src = "https://www.google.com/recaptcha/api.js?render=explicit";
        script.async = true;
        script.dataset.goharonRecaptcha = "1";
        script.onerror = () => {
          setField("robot");
          setError("Verification: Google reCAPTCHA could not load. Refresh the page.");
        };
        document.head.appendChild(script);
      }
      script.addEventListener("load", paint);
      timer = window.setInterval(() => {
        if ((window as Window & { grecaptcha?: Grecaptcha }).grecaptcha) {
          window.clearInterval(timer);
          paint();
        }
      }, 150);
    }
    return () => {
      dead = true;
      if (timer) window.clearInterval(timer);
      tokenRef.current = "";
      widgetRef.current = null;
      if (boxRef.current) boxRef.current.replaceChildren();
    };
  }, [review, mode]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    fail("", "");
    if (mode === "up") {
      if (firstName.trim().length < 2 || lastName.trim().length < 2) {
        fail("name", "Name: enter both your first name and your last name, at least 2 letters each.");
        return;
      }
      if (phone.trim().length < 6) {
        fail("phone", "Phone: enter a phone number the house can use.");
        return;
      }
      if (occupation.trim().length < 2) {
        fail("occupation", "Occupation: enter what you do.");
        return;
      }
      if (address.trim().length < 8) {
        fail("address", "Home address: enter the full address, at least 8 characters.");
        return;
      }
      if (!country) {
        fail("country", "Country: choose your country of residence.");
        return;
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,11}$/.test(postalCode.trim())) {
        fail("postal", "Postal code: enter the postal code for that address.");
        return;
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9 -]{4,23}$/.test(documentNumber.trim())) {
        fail("document", "Identity document: enter the number printed on it.");
        return;
      }
      if (!documentCaptureId) {
        fail("document", "Photograph the identity card or passport before you create the account.");
        return;
      }
      if (!faceCaptureId) {
        fail("face", "Finish the three face scans before you create the account.");
        return;
      }
      const cardDigits = card.replace(/\D/g, "");
      if (cardDigits && (cardDigits.length < 12 || cardDigits.length > 19)) {
        fail("card", "Bank card: enter the full number, or leave the field empty. Only the last four digits are kept.");
        return;
      }
    }
    const normalizedRaw = email.trim().toLowerCase();
    const normalized =
      mode === "in" && (normalizedRaw === "goharon" || normalizedRaw === "goharon.team")
        ? "goharon.team@gmail.com"
        : normalizedRaw;
    if (!validEmail(normalized)) {
      fail("email", "Email: this address is not valid. Use a full address like name@example.com.");
      return;
    }
    if (password.trim().length < 8) {
      fail("password", "Password: it is too short. Use at least 8 characters.");
      return;
    }
    if (trap.trim()) {
      fail("form", "The house could not confirm this request.");
      return;
    }
    if (!readCaptcha()) {
      fail("robot", "Verification: tick I'm not a robot before you submit.");
      return;
    }
    if (Date.now() - opened.current < 800) {
      fail("form", "The form was sent too quickly. Wait a moment, then try again.");
      return;
    }
    setPending(true);
    await warmHouse().catch(() => undefined);
    const turnstile = readCaptcha();
    clearBearer();
    try {
      await authClient.signOut();
    } catch {
      /* a preview session may already be gone */
    }
    clearBearer();
    const endpoint = mode === "up" ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email";
    const payload =
      mode === "up"
        ? { email: normalized, password, name: `${firstName.trim()} ${lastName.trim()}` }
        : { email: normalized, password };
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goharon-human": "1",
          ...(turnstile ? { "x-goharon-recaptcha": turnstile } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ ...payload, recaptchaToken: turnstile }),
      });
    } catch {
      setPending(false);
      fail("form", "The house could not be reached. Check your connection and try again.");
      return;
    }
    if (!response.ok) {
      setPending(false);
      let body: { message?: string; code?: string } = {};
      try {
        body = (await response.json()) as { message?: string; code?: string };
      } catch {
        body = {};
      }
      const detail = String(body.message ?? "");
      if (/under review/i.test(detail)) {
        setReview("pending");
        return;
      }
      if (/did not approve/i.test(detail)) {
        setReview("rejected");
        return;
      }
      const problem = fieldError(response.status, body, mode);
      if (problem.field === "robot") resetCaptcha();
      const already = mode === "up" && (String(body.code ?? "").toUpperCase() === "USER_ALREADY_EXISTS" || /already exists|already registered/i.test(detail));
      if (already) {
        const session = await authClient.getSession().catch(() => null);
        const sessionEmail = String(session?.data?.user?.email ?? "").trim().toLowerCase();
        if (sessionEmail !== normalized) {
          fail(problem.field, problem.message);
          return;
        }
        setPending(true);
      } else {
        fail(problem.field, problem.message);
        return;
      }
    }
    if (isLivePreviewHost()) {
      const token = response.headers.get("set-auth-token") || "";
      try {
        if (token) sessionStorage.setItem(BEARER_KEY, token);
      } catch {
        /* storage blocked: cookie path still applies where available */
      }
    } else {
      clearBearer();
    }
    await authClient.getSession().catch(() => undefined);
    if (mode === "up") {
      const saved = await saveContact({
        data: {
          firstName,
          lastName,
          phone,
          occupation,
          monthlyIncome: income,
          address,
          cardLast4: card.replace(/\D/g, "").slice(-4),
          countryCode: country,
          postalCode: postalCode.trim(),
          documentNumber: documentNumber.trim(),
          faceCaptureId,
          documentCaptureId,
          requireIdentity: true,
        },
      });
      if (!saved.ok) {
        setPending(false);
        const where = /phone/i.test(saved.error)
          ? "phone"
          : /postal/i.test(saved.error)
            ? "postal"
            : /face check/i.test(saved.error)
              ? "face"
              : /document|passport|identity/i.test(saved.error)
              ? "document"
              : /country/i.test(saved.error)
                ? "country"
                : /address/i.test(saved.error)
                  ? "address"
                  : /name/i.test(saved.error)
                    ? "name"
                    : "form";
        fail(where, saved.error);
        return;
      }
      try {
        await authClient.signOut();
      } catch {
        /* the review screen does not keep a session */
      }
      clearBearer();
      try {
        sessionStorage.removeItem(DRAFT_KEY);
        sessionStorage.removeItem(FACE_KEY);
        sessionStorage.removeItem(DOC_KEY);
      } catch {
        /* storage blocked */
      }
      setPending(false);
      setReview("sent");
      return;
    }
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    const next = redirectTo.startsWith("/") ? redirectTo : `/${redirectTo}`;
    window.location.assign(`${prefix}${next}`);
  }

  const hint = (name: Field) => (field === name && error ? <p className="mt-1 text-left text-sm text-wine">{error}</p> : null);

  return (
    <div>
      {review ? (
        <div className="mx-auto max-w-xl bg-[#f4f4f4] px-8 py-16 text-center text-sm leading-7">
          <p className="font-display text-3xl italic">Goharon</p>
          <h2 className="mt-6 text-sm font-semibold uppercase tracking-[0.16em]">
            {review === "sent" ? "Your request is in" : review === "pending" ? "Under review" : "Account not approved"}
          </h2>
          <p className="mt-4">
            {review === "sent"
              ? "We are reviewing your information and will email you. You cannot sign in until the house approves the account."
              : review === "pending"
                ? "Your information is under review. We will email you the result."
                : "The house did not approve this account."}
          </p>
          <button type="button" className="mt-8 bg-black px-8 py-3 text-[11px] uppercase tracking-[0.18em] text-white" onClick={() => setReview("")}>
            Back
          </button>
        </div>
      ) : (
        <>
          <div className="mb-10 flex items-center justify-center gap-10 text-[13px] font-semibold uppercase tracking-[0.12em]">
            <button type="button" className={mode === "in" ? "border-b border-black pb-1" : "text-neutral-500"} onClick={() => setMode("in")}>
              Already registered?
            </button>
            <button type="button" className={mode === "up" ? "border-b border-black pb-1" : "text-neutral-500"} onClick={() => setMode("up")}>
              Create your account
            </button>
          </div>
          <form className="auth-sheet mx-auto max-w-xl bg-[#f4f4f4] px-6 py-14 text-center sm:px-16" onSubmit={submit}>
            <p className="text-sm">
              {mode === "in"
                ? "If you are already registered with Goharon, login here:"
                : "Create your account. The house reviews it before you can sign in."}
            </p>
            <p className="mt-8 text-right text-[11px] text-neutral-500">Required field*</p>
            <div className="mt-6 grid gap-5 text-left">
              {mode === "up" ? (
                <>
                  <Line label="First name*" invalid={field === "name"}>
                    <input className={lineClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoComplete="given-name" aria-invalid={field === "name"} />
                  </Line>
                  <Line label="Last name*" invalid={field === "name"}>
                    <input className={lineClass} value={lastName} onChange={(e) => setLastName(e.target.value)} required autoComplete="family-name" aria-invalid={field === "name"} />
                  </Line>
                  {hint("name")}
                  <Line label="Phone*" invalid={field === "phone"}>
                    <input className={lineClass} value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel" inputMode="tel" aria-invalid={field === "phone"} />
                  </Line>
                  {hint("phone")}
                  <Line label="Occupation*" invalid={field === "occupation"}>
                    <input className={lineClass} value={occupation} onChange={(e) => setOccupation(e.target.value)} required autoComplete="organization-title" aria-invalid={field === "occupation"} />
                  </Line>
                  {hint("occupation")}
                  <Line label="Home address*" invalid={field === "address"}>
                    <input className={lineClass} value={address} onChange={(e) => setAddress(e.target.value)} required autoComplete="street-address" aria-invalid={field === "address"} />
                  </Line>
                  {hint("address")}
                  <Line label="Postal code*" invalid={field === "postal"}>
                    <input className={lineClass} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} required autoComplete="postal-code" aria-invalid={field === "postal"} />
                  </Line>
                  {hint("postal")}
                  <Line label="Country of residence*" invalid={field === "country"}>
                    <select
                      className={lineClass}
                      value={country}
                      required
                      autoComplete="country"
                      aria-invalid={field === "country"}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (country && next && documentKindFor(country) !== documentKindFor(next)) {
                          setDocumentNumber("");
                          setDocumentCaptureId("");
                          try {
                            sessionStorage.removeItem(DOC_KEY);
                          } catch {
                            /* storage blocked */
                          }
                        }
                        setCountry(next);
                      }}
                    >
                      <option value="">Select a country</option>
                      {RESIDENCES.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.flag} {item.name}
                        </option>
                      ))}
                    </select>
                  </Line>
                  {hint("country")}
                  <Line label={country ? documentLabel(country) : "Identity document number*"} invalid={field === "document"}>
                    <input
                      className={lineClass}
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      required
                      autoComplete="off"
                      aria-invalid={field === "document"}
                    />
                  </Line>
                  {hint("document")}
                  {country ? (
                    <p className="text-[11px] leading-5 text-neutral-500">
                      {documentKindFor(country) === "id_card"
                        ? "European countries use the national identity card number."
                        : "Countries outside Europe use the passport number."}
                    </p>
                  ) : null}
                  {country ? (
                    <div className={`border p-4 text-left ${field === "face" || field === "document" ? "border-wine" : "border-neutral-300"}`}>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-500">
                        {documentKindFor(country) === "id_card" ? "Identity card photograph*" : "Passport photograph*"}
                      </p>
                      <p className="mt-2 text-sm leading-6 text-neutral-600">
                        {documentCaptureId
                          ? "Photograph saved. It will be sent with this request."
                          : documentKindFor(country) === "id_card"
                            ? "Photograph the identity card. The frame is the card's size."
                            : "Photograph the passport photo page. The frame is the page's size."}
                      </p>
                      <button type="button" className="mt-3 border border-black px-4 py-2 text-[11px] uppercase tracking-[0.16em]" onClick={() => setShowDoc(true)}>
                        {documentCaptureId ? "Photograph again" : "Photograph the document"}
                      </button>
                      <p className="mt-5 text-[11px] uppercase tracking-[0.14em] text-neutral-500">Face check*</p>
                      <p className="mt-2 text-sm leading-6 text-neutral-600">
                        {faceCaptureId
                          ? `Accepted. About ${Math.round(faceAge ?? 0)} years, ${Math.round((faceHuman ?? 0) * 100)}% live person.`
                          : "Three scans — right side, front, then left side. Accepted only above 85% live person and 18 or older."}
                      </p>
                      <button
                        type="button"
                        className="mt-3 border border-black px-4 py-2 text-[11px] uppercase tracking-[0.16em]"
                        onClick={() => {
                          const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
                          window.location.assign(`${prefix}/verify-face`);
                        }}
                      >
                        {faceCaptureId ? "Run the face check again" : "Start face check"}
                      </button>
                    </div>
                  ) : null}
                  {hint("face")}
                  <Line label="Monthly income (USD)">
                    <input className={lineClass} value={income} onChange={(e) => setIncome(e.target.value)} inputMode="decimal" autoComplete="off" />
                  </Line>
                  <Line label="Bank card" invalid={field === "card"}>
                    <input className={lineClass} value={card} onChange={(e) => setCard(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="•••• •••• •••• 1234" aria-invalid={field === "card"} />
                  </Line>
                  {hint("card")}
                  <p className="text-[11px] leading-5 text-neutral-500">Optional. Only the last four digits are kept. The full number is never stored.</p>
                </>
              ) : null}
              <Line label="Email address*" invalid={field === "email"}>
                <input
                  className={lineClass}
                  type={mode === "up" ? "email" : "text"}
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  aria-invalid={field === "email"}
                />
              </Line>
              {hint("email")}
              <Line
                label="Password*"
                invalid={field === "password"}
                right={
                  <button type="button" className="text-[11px] text-neutral-600 underline" onClick={() => setReveal((value) => !value)}>
                    {reveal ? "Hide" : "Show"}
                  </button>
                }
              >
                <input
                  className={lineClass}
                  type={reveal ? "text" : "password"}
                  autoComplete={mode === "up" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  aria-invalid={field === "password"}
                />
              </Line>
              {hint("password")}
            </div>
            {mode === "in" ? (
              <p className="mt-6 text-left text-[12px]">
                <a className="underline" href="/forgot">Forgot your password?</a>
              </p>
            ) : null}
            <p className="mt-3 text-left text-[12px]">
              Read the <a className="underline" href="/guide">privacy notes</a> for further information.
            </p>
            <p className="mt-6 text-left text-xs uppercase tracking-[0.14em] text-neutral-500">I'm not a robot</p>
            <div ref={boxRef} className="mt-2 flex min-h-[70px] w-[300px] max-w-full justify-center" />
            {hint("robot")}
            <input className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(e) => setTrap(e.target.value)} />
            {field === "form" && error ? <p className="mt-4 text-left text-sm text-wine">{error}</p> : null}
            <button type="submit" disabled={pending} className="mt-8 bg-black px-10 py-3 text-[11px] uppercase tracking-[0.2em] text-white disabled:opacity-50">
              {pending ? "Please wait" : mode === "up" ? "Create" : "Login"}
            </button>
          </form>
        </>
      )}
      {showDoc && country && mode === "up" ? (
        <div className="fixed inset-0 z-50 overflow-auto bg-black">
          <DocumentCapture
            kind={documentKindFor(country)}
            email={email}
            onClose={() => setShowDoc(false)}
            onDone={(id) => {
              setDocumentCaptureId(id);
              try {
                sessionStorage.setItem(DOC_KEY, JSON.stringify({ id }));
              } catch {
                /* storage blocked */
              }
              setShowDoc(false);
              if (field === "document") fail("", "");
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

const lineClass = "w-full border-b border-neutral-400 bg-transparent py-1.5 text-sm outline-none";

function Line({ label, right, children, invalid }: { label: string; right?: ReactNode; children: ReactNode; invalid?: boolean }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-neutral-500">
        {label}
        {right}
      </span>
      <span className={invalid ? "block border-b border-wine" : "block"}>{children}</span>
    </label>
  );
}
