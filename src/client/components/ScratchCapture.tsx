import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { diffMarkdownOp } from "../../shared/markdown-ops";
import * as api from "../lib/api";
import { invalidateBacklinks, writeCachedNote } from "../lib/note-cache";
import { noteQuery } from "../lib/queries";
import {
  findScratchNote,
  renderScratchNoteTemplate,
  scratchFolder,
  scratchTitle,
  shouldResetScratchNote,
} from "../lib/scratch-notes";
import type { Note, NoteMeta } from "../types";

const heading = renderScratchNoteTemplate();
type Draft = { base: Note | undefined; text: string; prefix: string; reset: boolean };

async function saveScratch({ base, text, prefix, reset }: Draft) {
  if (!base) {
    // Two newly opened tabs may both have seen an empty workspace.
    const create = async () => {
      const existing = findScratchNote(await api.fetchNotes());
      if (existing) throw new api.NoteOpsConflictError(await api.fetchNote(existing.id), []);
      return api.createNote({
        title: scratchTitle(),
        content: heading + text,
        folder: scratchFolder(),
      });
    };
    return navigator.locks ? navigator.locks.request("inkling-create-scratch", create) : create();
  }
  const op = diffMarkdownOp(base.content, prefix + text);
  if (!op && !reset) return base;
  // Identical text still needs a revision-checked write to advance yesterday's timestamp.
  const result = await api.applyNoteOps(base.id, {
    clientId: crypto.randomUUID(),
    clientSeq: 1,
    baseRevision: base.revision,
    ops: [op ?? { start: 0, deleteCount: 0, insert: "" }],
  });
  return result.note;
}

export function ScratchCapture({ notes, now }: { notes: NoteMeta[]; now: Date }) {
  const qc = useQueryClient();
  const meta = findScratchNote(notes);
  const query = useQuery({ ...noteQuery(meta?.id ?? ""), refetchOnWindowFocus: "always" });
  const note = query.data;
  const [draft, setDraft] = useState<Draft>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<"conflict" | "failed">();
  const reset = !!note && shouldResetScratchNote(note.updated_at, now);
  // Only restore a prefix we hid from the editable text.
  const prefix = !note || reset || note.content.startsWith(heading) ? heading : "";
  const value = !note || reset ? "" : note.content.slice(prefix.length);

  useBlocker({
    enableBeforeUnload: !!draft,
    shouldBlockFn: () => !!draft && !window.confirm("Scratch has unsaved changes. Leave anyway?"),
  });

  useEffect(() => {
    if (!draft || saving || failure) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        const saved = await saveScratch(draft);
        writeCachedNote(qc, saved);
        invalidateBacklinks(qc);
        // Keystrokes during the request belong to the next revision.
        setDraft((current) =>
          current && current !== draft ? { ...current, base: saved, reset: false } : undefined,
        );
      } catch (error) {
        if (error instanceof api.NoteOpsConflictError) {
          writeCachedNote(qc, error.note);
          setFailure("conflict");
        } else setFailure("failed");
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [draft, saving, failure, qc]);

  if (meta && query.isError && !note && !draft)
    return <button onClick={() => void query.refetch()}>Couldn’t load Scratch. Retry</button>;
  return (
    <section className="rounded-2xl border border-border bg-surface-secondary/50 p-5 shadow-sm focus-within:border-accent">
      <textarea
        aria-label="Scratch note"
        className="block min-h-32 w-full resize-y bg-transparent text-base leading-relaxed outline-none placeholder:text-text-muted"
        placeholder={meta && !note ? "Loading Scratch…" : "What’s on your mind?"}
        disabled={!!meta && !note && !draft}
        value={draft?.text ?? value}
        onChange={(event) => {
          const text = event.target.value;
          setDraft((current) =>
            current ? { ...current, text } : { text, base: note, prefix, reset },
          );
        }}
      />
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-text-muted">
        <span>Scratch · Resets daily</span>
        <span role="status">
          {failure === "conflict" ? (
            <>
              Scratch changed elsewhere. Copy your draft before{" "}
              <button
                className="underline"
                onClick={() => {
                  setDraft(undefined);
                  setFailure(undefined);
                }}
              >
                discarding it
              </button>
              .
            </>
          ) : failure ? (
            <>
              Save failed.{" "}
              <button className="underline" onClick={() => setFailure(undefined)}>
                Retry
              </button>
            </>
          ) : saving ? (
            "Saving…"
          ) : draft ? (
            "Unsaved"
          ) : note && value ? (
            "Saved"
          ) : (
            ""
          )}
        </span>
      </div>
    </section>
  );
}
