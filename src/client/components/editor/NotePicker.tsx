import { useContext, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getSelection,
  $createParagraphNode,
  $getRoot,
  $isRangeSelection,
  $getNodeByKey,
  $setSelection,
  type RangeSelection,
} from "lexical";
import { $toggleLink, $isLinkNode } from "@lexical/link";
import { notesQuery, queryKeys } from "../../lib/queries";
import { invalidateNotes, writeCachedNote } from "../../lib/note-cache";
import { applyNoteOps, fetchNote, createNote } from "../../lib/api";
import { emitToast } from "../../context/UIContext";
import { EditorActions } from "./EditorActions";
import { $createWikiLinkNode } from "../WikiLinkNode";
import { safeLink } from "../../lib/safe-link";

export function NotePicker({
  linkKey,
  selection,
  url,
  move,
  close,
}: {
  linkKey?: string;
  selection?: RangeSelection;
  url?: string;
  move?: (id: string) => void;
  close: () => void;
}) {
  const [editor] = useLexicalComposerContext();
  const { noteId } = useContext(EditorActions);
  const { data = [] } = useQuery(notesQuery());
  const [value, setValue] = useState(url ?? "");
  const [active, setActive] = useState(0);
  const matches = data
    .filter((n) => n.id !== noteId && n.title.toLowerCase().includes(value.trim().toLowerCase()))
    .slice(0, 7);
  const link = move ? null : safeLink(value);
  function choose(note?: (typeof data)[number]) {
    if (move) {
      if (note) move(note.id);
      return;
    }
    if (!note && !link) return;
    close();
    editor.update(() => {
      if (linkKey) {
        const existing = $getNodeByKey(linkKey);
        if (!$isLinkNode(existing)) return;
        if (link) existing.setURL(link);
        else if (note) existing.replace($createWikiLinkNode(note.id, note.title));
        return;
      }
      if (!selection) return;
      $setSelection(selection.clone());
      if (note) {
        if (url) $toggleLink(null);
        const s = $getSelection();
        if ($isRangeSelection(s)) s.insertNodes([$createWikiLinkNode(note.id, note.title)]);
      } else if (link) $toggleLink(link);
    });
  }
  return (
    <div className="ink-note-picker w-72 max-w-full">
      <input
        autoFocus
        className="w-full border-b border-border px-2 py-2 outline-none"
        aria-label={move ? "Move to note" : "Link destination"}
        placeholder={move ? "Move to note…" : "Paste a URL or search notes…"}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            choose(link ? undefined : matches[active]);
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) =>
              Math.max(0, Math.min(matches.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))),
            );
          }
        }}
      />
      {link ? (
        <button onClick={() => choose()}>Apply link</button>
      ) : (
        <>
          <div className="px-2 py-1 text-xs text-text-muted">
            {matches.length
              ? value
                ? "Notes"
                : "Recent notes"
              : move
                ? "No matching notes"
                : "Search notes or enter a full URL"}
          </div>
          {matches.map((note, i) => (
            <button key={note.id} data-active={i === active} onClick={() => choose(note)}>
              <span className="truncate">{note.title || "Untitled"}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

// Save first. If edits or navigation race the request, leave both copies in place.
export function useTransfer() {
  const [editor] = useLexicalComposerContext();
  const qc = useQueryClient();
  return async (content: string, source: RangeSelection | string, destination?: string) => {
    if (!content.trim()) {
      emitToast({ message: "Select some content first." });
      return;
    }
    const root = editor.getRootElement();
    let changed = false;
    const stop = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) changed = true;
    });
    try {
      const note = destination
        ? await appendNote(destination, content)
        : await createNote({
            content,
            // Keep markup in the body only. Markdown in a wiki link's title can
            // split the link into separate text nodes when the source reopens.
            title:
              typeof source === "string"
                ? undefined
                : editor.read(() => source.getTextContent().trim().split("\n", 1)[0].slice(0, 100)),
          });
      writeCachedNote(qc, note);
      invalidateNotes(qc);
      void qc.invalidateQueries({ queryKey: queryKeys.versions(note.id) });
      if (changed || !root?.isConnected || editor.getRootElement() !== root) {
        emitToast({ message: "Copied to " + note.title + ". The source changed, so it was kept." });
        return;
      }
      editor.update(() => {
        if (typeof source === "string") {
          const node = $getNodeByKey(source);
          if ($getRoot().getChildrenSize() === 1)
            node?.replace($createParagraphNode()).selectStart();
          else node?.remove();
        } else {
          const s = source.clone();
          $setSelection(s);
          s.insertNodes([$createWikiLinkNode(note.id, note.title)]);
        }
      });
      emitToast({ message: (destination ? "Moved to " : "Created ") + note.title });
    } catch {
      emitToast({ message: "Couldn’t confirm the save. Original content kept." });
    } finally {
      stop();
    }
  };
}

async function appendNote(id: string, content: string) {
  const target = await fetchNote(id);
  const result = await applyNoteOps(id, {
    baseRevision: target.revision,
    clientId: crypto.randomUUID(),
    clientSeq: 1,
    ops: [
      {
        start: target.content.length,
        deleteCount: 0,
        insert: (target.content ? "\n\n" : "") + content,
      },
    ],
  });
  if (!result.applied) throw new Error("Append failed");
  return result.note;
}
