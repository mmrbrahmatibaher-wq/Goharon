import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { listSupport, replySupport } from "@/lib/maison/api";
import { useHouseProfile } from "@/lib/maison/use-profile";

type Note = Awaited<ReturnType<typeof listSupport>>[number];

export const Route = createFileRoute("/admin/messages")({
  component: MessagesPage,
});

function MessagesPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  function load() {
    return listSupport()
      .then(setNotes)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Messages could not be read"));
  }

  useEffect(() => {
    if (profile?.role !== "admin") return;
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [profile?.role]);

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") return <Shell><p className="px-4 py-20 text-center">Only the house desk can answer.</p></Shell>;

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link to="/admin" className="text-sm text-muted">Back to the desk</Link>
        <h1 className="mt-3 text-4xl font-medium">Messages</h1>
        <AdminNav />
        <p className="mt-3 text-sm text-muted">New notes from the red seal appear here. A reply shows in that visitor’s window.</p>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <ul className="mt-8 grid gap-4">
          {notes.map((note) => (
            <li key={note.id} className="border border-line p-4 text-sm">
              <p className="text-xs text-muted">{note.email || "No email"} · {new Date(note.created_at).toLocaleString()}</p>
              <p className="mt-2">{note.body}</p>
              {note.reply ? <p className="mt-3 border-t border-line pt-3">{note.reply}</p> : (
                <form
                  className="mt-3 grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const reply = drafts[note.id] ?? "";
                    void replySupport({ data: { id: note.id, reply } }).then((result) => {
                      if (!result.ok) setError(result.error);
                      else void load();
                    });
                  }}
                >
                  <textarea
                    className="min-h-20 border border-line p-2"
                    value={drafts[note.id] ?? ""}
                    onChange={(event) => setDrafts((prev) => ({ ...prev, [note.id]: event.target.value }))}
                    placeholder="Reply"
                  />
                  <button type="submit" className="w-fit bg-black px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-white">Send reply</button>
                </form>
              )}
            </li>
          ))}
          {notes.length === 0 ? <li className="text-sm text-muted">No messages yet.</li> : null}
        </ul>
      </div>
    </Shell>
  );
}
