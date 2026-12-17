import { useState } from "react";
import { Button } from "@/components/ui";
import { resendVerification } from "@/lib/maison/api";

/** Shown until the mailbox link has been used. Bidding stays closed. */
export function ConfirmEmailPanel() {
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function resend() {
    setPending(true);
    setNote("");
    try {
      const result = await resendVerification();
      setNote(
        result.ok
          ? "A new confirmation email is on its way. The link expires in 24 hours and works once."
          : result.error,
      );
    } catch {
      setNote("The house could not send the email just now. Try again in a minute.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-6 border border-line bg-paper p-4">
      <p className="text-sm leading-6">
        Confirm your email before you bid. The link was sent when you registered. It expires in 24 hours, works once, and a new one can be sent every two minutes.
      </p>
      <Button type="button" className="mt-3" disabled={pending} onClick={() => void resend()}>
        {pending ? "Sending" : "Send the link again"}
      </Button>
      {note ? (
        <p className="mt-2 text-xs text-muted" role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}
