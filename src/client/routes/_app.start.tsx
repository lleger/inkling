import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Eye, FilePlus, Pin, Search, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { useUI } from "../context/UIContext";
import { useNotes } from "../hooks/useNotes";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { isScratchNote } from "../lib/scratch-notes";
import { InklingWordmark } from "../components/Brand";
import { ScratchCapture } from "../components/ScratchCapture";
import type { NoteMeta } from "../types";

export const Route = createFileRoute("/_app/start")({ component: StartPage });

function StartPage() {
  useDocumentTitle("Start");
  const navigate = useNavigate();
  const ui = useUI();
  const { notes, loading, isLoadingError, refetch, create } = useNotes();
  const [hidden, setHidden] = useState(
    () => localStorage.getItem("inkling.start.private") === "true",
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const available = notes.filter((n) => !isScratchNote(n));
  const pinned = available.filter((n) => n.pinned).slice(0, 4);
  const recent = available
    .filter((n) => !pinned.includes(n))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .slice(0, 5);
  const action =
    "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-surface-hover";
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-12 text-text sm:px-8">
      <header className="flex items-center justify-between py-5 text-sm">
        <Link to="/" aria-label="Inkling home" className="inline-flex">
          <InklingWordmark size={22} />
        </Link>
        <Link
          to="/settings/workspace"
          aria-label="Workspace settings"
          className="rounded-lg p-2 text-text-muted hover:bg-surface-hover"
        >
          <Settings size={17} />
        </Link>
      </header>
      <h1 className="mb-7 mt-[7vh] text-center text-3xl font-semibold tracking-tight sm:text-4xl">
        {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
      </h1>
      {hidden ? (
        <button
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border py-16 text-sm text-text-secondary hover:bg-surface-hover"
          onClick={() => setHidden(false)}
        >
          <Eye size={16} />
          Reveal notes
        </button>
      ) : isLoadingError ? (
        <button onClick={() => void refetch()}>Couldn’t load notes. Retry</button>
      ) : loading ? (
        <p role="status">Loading notes…</p>
      ) : (
        <ScratchCapture notes={notes} now={now} />
      )}
      <nav className="mt-4 flex flex-wrap justify-center gap-1 text-text-secondary sm:gap-4">
        <Link to="/today" preload={false} className={action}>
          <CalendarDays size={16} />
          Today’s note
        </Link>
        <button
          className={action}
          onClick={async () => {
            try {
              const note = await create();
              await navigate({ to: "/notes/$id", params: { id: note.id } });
            } catch {
              ui.showToast({ message: "Couldn’t create a note." });
            }
          }}
        >
          <FilePlus size={16} />
          New note
        </button>
        <button className={action} onClick={() => ui.setPaletteOpen(true)}>
          <Search size={16} />
          Search
        </button>
      </nav>
      {!hidden && !isLoadingError && (
        <>
          <NoteLinks title="Pinned" notes={pinned} />
          <NoteLinks title="Recent" notes={recent} />
        </>
      )}
    </div>
  );
}
function NoteLinks({ title, notes }: { title: string; notes: NoteMeta[] }) {
  if (!notes.length) return null;
  return (
    <section className="mt-9">
      <h2 className="mb-2 text-xs font-medium uppercase tracking-widest text-text-muted">
        {title}
      </h2>
      {notes.map((note) => (
        <Link
          key={note.id}
          to="/notes/$id"
          params={{ id: note.id }}
          className="-mx-3 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-surface-hover"
        >
          {note.pinned ? <Pin size={14} className="shrink-0 text-accent" /> : null}
          <span className="flex-1 truncate">{note.title || "Untitled"}</span>
          <time className="text-xs text-text-muted" dateTime={note.updated_at}>
            {new Date(note.updated_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
          </time>
        </Link>
      ))}
    </section>
  );
}
