import { useState, useMemo } from "react";
import {
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Files,
  Folder,
  LayoutGrid,
  Maximize2,
  Menu,
  Ellipsis,
  Moon,
  PanelLeft,
  Pin,
  Search,
  SquarePen,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { Menu as Actions } from "@base-ui/react/menu";
import { SidebarContextMenu } from "./Sidebar";
import { renderFolderIcon } from "../lib/folder-icons";
import type { FolderMetadata, NoteMeta } from "../types";
import { useUI, getDefaultSidebarOpen } from "../context/UIContext";

export type Collection = { kind: "all" | "pinned" } | { kind: "folder" | "tag"; value: string };
export function inCollection(n: NoteMeta, c: Collection) {
  switch (c.kind) {
    case "all":
      return true;
    case "pinned":
      return !!n.pinned;
    case "folder":
      return n.folder === c.value || !!n.folder?.startsWith(c.value + "/");
    case "tag":
      try {
        const tags: unknown = JSON.parse(n.tags);
        return Array.isArray(tags) && tags.includes(c.value);
      } catch {
        return false;
      }
  }
}
type Action = { label: string; onSelect: () => void; destructive?: boolean };
type LibraryProps = {
  notes: NoteMeta[];
  collection: Collection;
  choose: (c: Collection) => void;
  folders: string[];
  tags: string[];
  metadata: Record<string, FolderMetadata>;
  customize: (folder: string) => void;
  remove: (folder: string) => void;
  grid: () => void;
  daily: () => void;
  scratch: () => void;
  trash: () => void;
};
export function Library({
  notes,
  collection,
  choose,
  folders,
  tags,
  metadata,
  customize,
  remove,
  grid,
  daily,
  scratch,
  trash,
}: LibraryProps) {
  const ui = useUI();
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const note of notes) {
      if (!note.folder) continue;
      let path = "";
      for (const part of note.folder.split("/")) {
        path = path ? path + "/" + part : part;
        result.set(path, (result.get(path) ?? 0) + 1);
      }
    }
    return result;
  }, [notes]);
  return (
    <nav className="library flex-1 overflow-y-auto px-3 pb-6">
      <button
        onClick={() => {
          ui.setSidebarOpen(getDefaultSidebarOpen());
          ui.setPaletteOpen(true);
        }}
      >
        <Search />
        Search
      </button>
      <button aria-pressed={collection.kind === "all"} onClick={() => choose({ kind: "all" })}>
        <Files />
        All notes<small>{notes.length}</small>
      </button>
      <button
        aria-pressed={collection.kind === "pinned"}
        onClick={() => choose({ kind: "pinned" })}
      >
        <Pin />
        Pinned<small>{notes.filter((n) => n.pinned).length}</small>
      </button>
      <button onClick={daily}>
        <CalendarDays />
        Daily notes
      </button>
      <button onClick={scratch}>
        <Eraser />
        Scratch
      </button>
      <button onClick={grid}>
        <LayoutGrid />
        Grid view
      </button>
      <button onClick={trash}>
        <Trash2 />
        Trash
      </button>
      {folders.length > 0 && <h2>Folders</h2>}
      {folders.map((f, i) => (
        <SidebarContextMenu
          key={f}
          trigger={
            <button
              aria-pressed={collection.kind === "folder" && collection.value === f}
              onClick={() => choose({ kind: "folder", value: f })}
            >
              <span
                style={{ color: ["#7197cf", "#b18adb", "#519f82", "#d79554", "#d77780"][i % 5] }}
              >
                {renderFolderIcon(metadata[f], false, 16)}
              </span>
              <span className="truncate">{f}</span>
              <small>{counts.get(f)}</small>
            </button>
          }
          items={[
            { label: "Customize icon", onSelect: () => customize(f) },
            { label: "Delete folder", onSelect: () => remove(f), destructive: true },
          ]}
        />
      ))}
      {tags.length > 0 && <h2>Tags</h2>}
      {tags.map((t) => (
        <button
          key={t}
          aria-pressed={collection.kind === "tag" && collection.value === t}
          onClick={() => choose({ kind: "tag", value: t })}
        >
          <span className="mx-1 size-2 shrink-0 rounded-full bg-accent/65" />
          <span className="truncate">{t}</span>
        </button>
      ))}
    </nav>
  );
}
function group(date: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const time = Date.parse(date);
  if (time >= today.getTime()) return "Today";
  today.setDate(today.getDate() - 1);
  return time >= today.getTime() ? "Yesterday" : "Earlier";
}
const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const calendar = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
type ListProps = {
  notes: NoteMeta[];
  collection: Collection;
  active: string | null;
  select: (id: string) => void;
  create: () => void;
  actions: (n: NoteMeta) => Action[];
  resize: (value: number) => void;
  width: number;
  loading: boolean;
  error: boolean;
};
export function NoteList({
  notes,
  collection,
  active,
  select,
  create,
  actions,
  resize,
  width,
  loading,
  error,
}: ListProps) {
  const ui = useUI();
  const [query, filter] = useState("");
  const [alpha, sort] = useState(false);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter(
        (n) =>
          inCollection(n, collection) &&
          (!q || [n.title, n.preview, n.folder, n.tags].join(" ").toLowerCase().includes(q)),
      )
      .sort((a, b) =>
        alpha
          ? a.title.localeCompare(b.title)
          : Date.parse(b.updated_at) - Date.parse(a.updated_at),
      );
  }, [notes, collection, alpha, query]);
  if (ui.focusMode) return null;
  const title =
    collection.kind === "all"
      ? "All notes"
      : collection.kind === "pinned"
        ? "Pinned"
        : "value" in collection
          ? collection.value
          : "";
  return (
    <aside
      aria-label="Note list"
      className={`note-list relative min-h-0 flex-col border-border lg:border-r ${active ? "hidden lg:flex" : "flex"}`}
    >
      <header className="workspace-bar">
        <button
          className="grid lg:hidden"
          aria-label="Navigation"
          onClick={() => ui.setSidebarOpen(true)}
        >
          <Menu />
        </button>
        {!ui.sidebarOpen && (
          <button
            className="hidden lg:grid"
            aria-label="Open sidebar"
            onClick={() => ui.setSidebarOpen(true)}
          >
            <PanelLeft />
          </button>
        )}
        <h1 className="truncate text-base font-semibold">{title}</h1>
        <small className="mr-auto rounded bg-surface-tertiary px-1.5 text-text-muted">
          {rows.length}
        </small>
        <button
          title={alpha ? "Sort by date" : "Sort by title"}
          aria-pressed={alpha}
          onClick={() => sort(!alpha)}
        >
          <ArrowUpDown />
        </button>
        <button title="New note" onClick={create}>
          <SquarePen />
        </button>
      </header>
      <div className="mx-4 flex items-center gap-2 rounded-lg border border-border bg-surface px-3 text-text-muted focus-within:border-accent">
        <Search size={15} />
        <input
          className="h-11 min-w-0 flex-1 text-text outline-none lg:h-9 lg:text-sm"
          aria-label="Filter notes"
          placeholder="Filter notes…"
          value={query}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") filter("");
            if (e.key === "Enter" && rows[0]) select(rows[0].id);
          }}
        />
        {query && (
          <button aria-label="Clear filter" onClick={() => filter("")}>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="mt-3 flex-1 overflow-y-auto px-3 pb-8" key={query}>
        {!rows.length && (
          <p role="status" className="p-5 text-center text-sm text-text-muted">
            {loading
              ? "Loading…"
              : error
                ? "Could not load notes"
                : query
                  ? "No matching notes"
                  : "No notes here yet"}
          </p>
        )}
        {rows.map((n, i) => {
          const day = group(n.updated_at);
          return (
            <div key={n.id}>
              {!alpha && (!i || day !== group(rows[i - 1].updated_at)) && <h2>{day}</h2>}
              <SidebarContextMenu
                items={actions(n)}
                trigger={
                  <button
                    className="note-row"
                    aria-current={active === n.id ? "page" : undefined}
                    onClick={() => select(n.id)}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                      e.preventDefault();
                      const items = e.currentTarget
                        .closest("aside")
                        ?.querySelectorAll<HTMLButtonElement>(".note-row");
                      items?.[i + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
                    }}
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      {!!n.pinned && <Pin size={13} className="shrink-0 text-accent" />}
                      <span className="truncate">{n.title || "Untitled"}</span>
                    </span>
                    <span className="block truncate text-[13px] text-text-secondary">
                      {n.preview ||
                        (n.word_count
                          ? `${n.word_count} ${n.word_count === 1 ? "word" : "words"}`
                          : "Empty note")}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-text-muted">
                      <Folder size={13} />
                      <span className="truncate">{n.folder || "Unfiled"}</span>
                      <time className="ml-auto shrink-0">
                        {(day === "Earlier" ? calendar : clock).format(new Date(n.updated_at))}
                      </time>
                    </span>
                  </button>
                }
              />
            </div>
          );
        })}
      </div>
      <button
        role="separator"
        aria-label="Resize note list"
        aria-orientation="vertical"
        aria-valuemin={240}
        aria-valuemax={380}
        aria-valuenow={width}
        className="absolute inset-y-0 -right-1 z-10 hidden w-2 touch-none cursor-col-resize hover:bg-accent/20 lg:block"
        onDoubleClick={() => resize(304)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resize(width - 16);
          if (e.key === "ArrowRight") resize(width + 16);
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            resize(e.clientX - e.currentTarget.parentElement!.getBoundingClientRect().left);
        }}
      />
    </aside>
  );
}
export function NoteBar({
  note,
  back,
  actions,
  dark,
  toggle,
}: {
  note: NoteMeta;
  back: () => void;
  actions: Action[];
  dark: boolean;
  toggle: () => void;
}) {
  const ui = useUI();
  return (
    <header className="workspace-bar border-b border-border text-sm text-text-muted">
      <button className="grid lg:hidden" aria-label="Back to notes" onClick={back}>
        <ChevronLeft />
      </button>
      <span className="hidden max-w-1/3 items-center gap-2 sm:flex">
        <Folder />
        <span className="truncate">{note.folder || "Unfiled"}</span>
        <ChevronRight />
      </span>
      <span className="mr-auto truncate text-text-secondary">{note.title || "Untitled"}</span>
      <button title={dark ? "Light mode" : "Dark mode"} onClick={toggle}>
        {dark ? <Sun /> : <Moon />}
      </button>
      <button title="Focus mode" className="hidden lg:grid" onClick={() => ui.setFocusMode(true)}>
        <Maximize2 />
      </button>
      <Actions.Root>
        <Actions.Trigger aria-label="Note actions">
          <Ellipsis />
        </Actions.Trigger>
        <Actions.Portal>
          <Actions.Positioner className="z-50" align="end">
            <Actions.Popup className="rounded-xl border border-border bg-surface p-1 text-sm shadow-xl">
              {actions.map((a) => (
                <Actions.Item
                  className={`cursor-pointer rounded-md px-4 py-2.5 outline-none data-highlighted:bg-surface-hover ${a.destructive ? "text-red-500" : "text-text"}`}
                  key={a.label}
                  onClick={a.onSelect}
                >
                  {a.label}
                </Actions.Item>
              ))}
            </Actions.Popup>
          </Actions.Positioner>
        </Actions.Portal>
      </Actions.Root>
    </header>
  );
}
