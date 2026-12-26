import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
  useLocation,
} from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Library, NoteList, NoteBar, inCollection, type Collection } from "../components/Workspace";
import { Sidebar } from "../components/Sidebar";
import { FocusOverlay } from "../components/FocusOverlay";
import type { PaletteAction } from "../components/CommandPalette";
import {
  PanelLeftOpen,
  FilePlus,
  Copy,
  Settings,
  Home,
  Upload,
  Trash2,
  Pin,
  History,
  FolderInput,
  Type,
  Code,
  Columns2,
  Maximize,
  PanelLeftClose,
  CalendarDays,
  CalendarRange,
  Eraser,
} from "lucide-react";
import { useNotes } from "../hooks/useNotes";
import { useUser } from "../hooks/useUser";
import { useTheme } from "../hooks/useTheme";
import { useSettings } from "../hooks/useSettings";
import { useDailyNote } from "../hooks/useDailyNote";
import { useScratchNote } from "../hooks/useScratchNote";
import { useFolderMetadata } from "../hooks/useFolderMetadata";
import { applyAccent } from "../lib/accent-colors";
import { dailyFolder } from "../lib/daily-notes";
import { scratchFolder } from "../lib/scratch-notes";
import {
  defaultSidebarWidth,
  getDefaultSidebarOpen,
  maxSidebarWidth,
  minSidebarWidth,
  useUI,
} from "../context/UIContext";
import { authClient, signOut } from "../lib/auth-client";
import { RouteError } from "../components/LoadStates";
import { folderMetadataQuery, notesQuery } from "../lib/queries";
import { preloadEditorMode } from "../lib/editor-loaders";

const CommandPalette = lazy(() =>
  import("../components/CommandPalette").then((module) => ({ default: module.CommandPalette })),
);
const MoveToFolderModal = lazy(() =>
  import("../components/MoveToFolderModal").then((module) => ({
    default: module.MoveToFolderModal,
  })),
);
const FolderIconPickerModal = lazy(() =>
  import("../components/FolderIconPickerModal").then((module) => ({
    default: module.FolderIconPickerModal,
  })),
);

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const session = await authClient.getSession();
    if (!session.data?.user) {
      throw redirect({
        to: "/login",
        search: { mode: "signin" as const, redirect: location.pathname },
      });
    }
    void context.queryClient.prefetchQuery(notesQuery());
    void context.queryClient.prefetchQuery(folderMetadataQuery());
  },
  component: AppLayout,
  errorComponent: RouteError,
});

function AppLayout() {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const isStart = pathname === "/start" || pathname === "/start/";
  const ui = useUI();
  const {
    notes,
    loading: notesLoading,
    error: notesError,
    create,
    remove,
    restore,
    pin,
    move,
  } = useNotes();
  const { folders: folderMetadata, setIcon: setFolderIcon } = useFolderMetadata();
  const user = useUser();
  const { settings, update } = useSettings();
  const theme = useTheme(settings.theme);
  const { openDailyNote } = useDailyNote();
  const { openScratchNote } = useScratchNote();
  const [iconFolderPath, setIconFolderPath] = useState<string | null>(null);
  const [folderModalNoteId, setFolderModalNoteId] = useState<string | null>(null);

  // Apply accent
  useEffect(() => {
    applyAccent(settings.accent, theme);
  }, [settings.accent, theme]);

  // Cmd+Shift+D — open today's daily note
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        openDailyNote();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [openDailyNote]);

  // Cmd+Shift+X — open scratch note
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "x") {
        e.preventDefault();
        openScratchNote();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [openScratchNote]);

  // Derive active note from URL
  const activeNoteId = useMemo(() => {
    const m = pathname.match(/^\/notes\/([^/]+)$/);
    return m ? m[1] : null;
  }, [pathname]);

  useEffect(() => {
    if (isStart) return;
    if (activeNoteId) {
      preloadEditorMode(settings.defaultMode);
      return;
    }

    const preload = () => preloadEditorMode(settings.defaultMode);
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(preload, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = globalThis.setTimeout(preload, 500);
    return () => globalThis.clearTimeout(id);
  }, [activeNoteId, settings.defaultMode, isStart]);

  const [collection, setCollection] = useState<Collection>({ kind: "all" });
  const [listWidth, setListWidth] = useState(304);
  const [grid, setGrid] = useState(false);
  // Returning via Back should always restore the list, even after opening a grid card.
  useEffect(() => {
    if (activeNoteId) setGrid(false);
  }, [activeNoteId]);
  const workspace = !!activeNoteId || (pathname === "/" && !grid);
  const hasEditorStatusline = activeNoteId !== null && !ui.focusMode;

  const activeNote = useMemo(
    () => (activeNoteId ? (notes.find((n) => n.id === activeNoteId) ?? null) : null),
    [activeNoteId, notes],
  );

  // Tag/folder filtering — local UI state for sidebar
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      try {
        for (const t of JSON.parse(n.tags) as string[]) set.add(t);
      } catch {}
    }
    return [...set].sort();
  }, [notes]);

  const allFolders = useMemo(() => {
    const systemFolders = new Set([dailyFolder(settings), scratchFolder()]);
    const set = new Set<string>();
    for (const n of notes) {
      if (n.folder && !systemFolders.has(n.folder)) set.add(n.folder);
    }
    return [...set].sort();
  }, [notes, settings]);

  const folderMetadataByPath = useMemo(
    () => Object.fromEntries(folderMetadata.map((folder) => [folder.path, folder])),
    [folderMetadata],
  );

  const handleDeleteNote = async (id: string) => {
    const title = notes.find((n) => n.id === id)?.title || "Note";
    if (activeNoteId === id) await navigate({ to: "/" });
    await remove(id);
    ui.showToast({
      message: `"${title}" moved to Trash`,
      action: {
        label: "Undo",
        onClick: async () => {
          await restore(id);
          navigate({ to: "/notes/$id", params: { id } });
        },
      },
    });
  };

  const handleDeleteFolder = async (path: string) => {
    const folderNotes = notes.filter(
      (note) => note.folder === path || note.folder?.startsWith(`${path}/`),
    );
    if (folderNotes.length === 0) return;

    if (activeNoteId && folderNotes.some((note) => note.id === activeNoteId)) {
      await navigate({ to: "/" });
    }

    for (const note of folderNotes) {
      await remove(note.id);
    }

    ui.showToast({
      message: `"${path}" moved to Trash`,
      action: {
        label: "Undo",
        onClick: async () => {
          for (const note of folderNotes) {
            await restore(note.id);
          }
        },
      },
    });
  };

  const handleCreateNote = async () => {
    const note = await create();
    if (workspace && collection.kind === "folder") await move(note.id, collection.value);
    else setCollection({ kind: "all" });
    navigate({ to: "/notes/$id", params: { id: note.id } });
    closeSidebarOnNonDesktop();
  };

  const handleCreateWithTitle = async (title: string) => {
    const note = await create({ title, content: `# ${title}\n\n` });
    navigate({ to: "/notes/$id", params: { id: note.id } });
    closeSidebarOnNonDesktop();
  };

  const handleDuplicateNote = async (id = activeNote?.id) => {
    if (!id) return;
    const sourceNote = notes.find((n) => n.id === id);
    if (!sourceNote) return;
    const title = sourceNote.title || "Untitled";
    const full = await fetch(`/api/notes/${id}`).then(
      (r) => r.json() as Promise<{ note: { content: string } }>,
    );
    const note = await create({ title: `${title} (copy)`, content: full.note.content });
    navigate({ to: "/notes/$id", params: { id: note.id } });
    ui.showToast({ message: `Duplicated "${title}"` });
  };

  const handleMoveToFolder = async (folder: string | null) => {
    const noteId = folderModalNoteId ?? activeNote?.id;
    if (!noteId) return;
    await move(noteId, folder);
    ui.showToast({ message: folder ? `Moved to "${folder}"` : "Removed from folder" });
    setFolderModalNoteId(null);
  };

  const openMoveToFolder = (id = activeNote?.id) => {
    if (!id) return;
    setFolderModalNoteId(id);
    ui.setFolderModalOpen(true);
  };

  const openVersionHistory = (id: string) => {
    navigate({ to: "/notes/$id/versions", params: { id } });
    closeSidebarOnNonDesktop();
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleImportFiles = async (files: FileList | File[]) => {
    let lastNote = null;
    let imported = 0;
    for (const file of Array.from(files)) {
      if (
        !file.name.endsWith(".md") &&
        !file.name.endsWith(".markdown") &&
        !file.name.endsWith(".txt")
      )
        continue;
      const content = await file.text();
      const title = file.name.replace(/\.(md|markdown|txt)$/, "");
      lastNote = await create({ title, content });
      imported++;
    }
    if (lastNote) {
      navigate({ to: "/notes/$id", params: { id: lastNote.id } });
      ui.showToast({
        message: `Imported ${imported} ${imported === 1 ? "note" : "notes"}`,
      });
    } else {
      ui.showToast({ message: "No supported files selected" });
    }
  };

  const isPinned = activeNote ? !!activeNote.pinned : false;

  const closeSidebarOnNonDesktop = () => {
    if (!getDefaultSidebarOpen()) {
      ui.setSidebarOpen(false);
    }
  };

  const selectNote = (id: string) => {
    preloadEditorMode(settings.defaultMode);
    navigate({ to: "/notes/$id", params: { id } });
    closeSidebarOnNonDesktop();
  };

  const warmEditor = () => preloadEditorMode(settings.defaultMode);

  const goHome = () => {
    navigate({ to: "/" });
    closeSidebarOnNonDesktop();
  };

  const choose = (next: Collection) => {
    setGrid(false);
    setCollection(next);
    const first = notes.find((n) => inCollection(n, next));
    if (getDefaultSidebarOpen() && first) selectNote(first.id);
    else goHome();
  };
  const noteActions = (n: (typeof notes)[number]) => [
    { label: n.pinned ? "Unpin" : "Pin", onSelect: () => pin(n.id, !n.pinned) },
    { label: "Move to folder", onSelect: () => openMoveToFolder(n.id) },
    { label: "View versions", onSelect: () => openVersionHistory(n.id) },
    { label: "Duplicate", onSelect: () => handleDuplicateNote(n.id) },
    { label: "Move to trash", onSelect: () => handleDeleteNote(n.id), destructive: true },
  ];
  const goTrash = () => {
    navigate({ to: "/trash" });
    closeSidebarOnNonDesktop();
  };

  const goDailyNotes = () => {
    navigate({ to: "/daily" });
    closeSidebarOnNonDesktop();
  };

  const handleOpenDailyDate = async (date?: Date) => {
    await openDailyNote(date);
    closeSidebarOnNonDesktop();
  };

  const handleOpenScratchNote = async () => {
    await openScratchNote();
    closeSidebarOnNonDesktop();
  };

  const openSettings = () => {
    navigate({ to: "/settings/workspace" });
    closeSidebarOnNonDesktop();
  };

  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/login";
  };

  // Mode switcher state lives here so the palette can switch modes from any route
  // (we'll use a custom event the note route listens for)
  const setEditorMode = (mode: "richtext" | "markdown" | "split") => {
    document.dispatchEvent(new CustomEvent("editor-mode", { detail: mode }));
  };
  const clearDoneTasksAction = () => {
    document.dispatchEvent(new CustomEvent("clear-done-tasks"));
  };

  const paletteActions: PaletteAction[] = [
    {
      id: "start-page",
      label: "Browser start page",
      icon: <Home size={15} />,
      category: "action",
      onSelect: () => navigate({ to: "/start" }),
    },
    {
      id: "new-note",
      label: "New note",
      icon: <FilePlus size={15} />,
      category: "action",
      onSelect: handleCreateNote,
    },
    {
      id: "daily-note",
      label: "Open today's daily note",
      icon: <CalendarDays size={15} />,
      category: "action",
      onSelect: openDailyNote,
    },
    {
      id: "daily-notes",
      label: "Browse daily notes",
      icon: <CalendarRange size={15} />,
      category: "action",
      onSelect: () => navigate({ to: "/daily" }),
    },
    {
      id: "scratch-note",
      label: "Open scratch note",
      icon: <Eraser size={15} />,
      category: "action",
      onSelect: openScratchNote,
    },
    {
      id: "duplicate-note",
      label: "Duplicate note",
      icon: <Copy size={15} />,
      category: "action",
      onSelect: handleDuplicateNote,
    },
    ...(activeNote
      ? [
          {
            id: "toggle-pin",
            label: isPinned ? "Unpin note" : "Pin note",
            icon: <Pin size={15} />,
            category: "action" as const,
            onSelect: () => pin(activeNote.id, !isPinned),
          },
          {
            id: "move-to-folder",
            label: "Move to folder",
            icon: <FolderInput size={15} />,
            category: "action" as const,
            onSelect: () => openMoveToFolder(activeNote.id),
          },
          {
            id: "version-history",
            label: "Version history",
            icon: <History size={15} />,
            category: "action" as const,
            onSelect: () => openVersionHistory(activeNote.id),
          },
          {
            id: "delete-note",
            label: "Delete note",
            icon: <Trash2 size={15} />,
            category: "action" as const,
            onSelect: () => handleDeleteNote(activeNote.id),
          },
          {
            id: "clear-done",
            label: "Clear done tasks",
            icon: <Trash2 size={15} />,
            category: "action" as const,
            onSelect: clearDoneTasksAction,
          },
        ]
      : []),
    {
      id: "import-md",
      label: "Import markdown",
      icon: <Upload size={15} />,
      category: "action",
      onSelect: () => fileInputRef.current?.click(),
    },
    {
      id: "go-home",
      label: "Go home",
      icon: <Home size={15} />,
      category: "action",
      onSelect: () => navigate({ to: "/" }),
    },
    {
      id: "mode-richtext",
      label: "Rich text mode",
      icon: <Type size={15} />,
      category: "action",
      onSelect: () => setEditorMode("richtext"),
    },
    {
      id: "mode-markdown",
      label: "Markdown mode",
      icon: <Code size={15} />,
      category: "action",
      onSelect: () => setEditorMode("markdown"),
    },
    {
      id: "mode-split",
      label: "Split view",
      icon: <Columns2 size={15} />,
      category: "action",
      onSelect: () => setEditorMode("split"),
    },
    {
      id: "focus-mode",
      label: "Focus mode",
      icon: <Maximize size={15} />,
      category: "action",
      onSelect: () => {
        if (activeNoteId) ui.setFocusMode(true);
        else if (notes.length) selectNote(notes[0].id);
      },
    },
    {
      id: "toggle-sidebar",
      label: "Toggle sidebar",
      icon: <PanelLeftClose size={15} />,
      category: "action",
      onSelect: () => ui.setSidebarOpen((o) => !o),
    },
    {
      id: "trash",
      label: "Trash",
      icon: <Trash2 size={15} />,
      category: "action",
      onSelect: () => navigate({ to: "/trash" }),
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings size={15} />,
      category: "action",
      onSelect: openSettings,
    },
  ];

  return (
    <div
      className="workspace-shell flex h-full min-w-0 overflow-hidden"
      style={
        {
          "--list-width": workspace && !ui.focusMode ? `min(${listWidth}px, 28vw)` : "0px",
        } as React.CSSProperties
      }
    >
      {!isStart && (
        <>
          {ui.sidebarOpen && !ui.focusMode && (
            <button
              type="button"
              aria-label="Close sidebar"
              className="fixed inset-0 z-20 bg-surface-overlay lg:hidden"
              onClick={() => ui.setSidebarOpen(false)}
            />
          )}
          <div
            className={`flex h-full transition-opacity duration-200 ${ui.focusMode ? "opacity-0 pointer-events-none w-0 overflow-hidden" : "opacity-100"}`}
          >
            <Sidebar
              navigation={
                workspace ? (
                  <Library
                    collection={collection}
                    notes={notes}
                    choose={choose}
                    folders={allFolders}
                    tags={allTags}
                    metadata={folderMetadataByPath}
                    customize={setIconFolderPath}
                    remove={handleDeleteFolder}
                    grid={() => {
                      setGrid(true);
                      goHome();
                    }}
                    daily={goDailyNotes}
                    scratch={handleOpenScratchNote}
                    trash={goTrash}
                  />
                ) : undefined
              }
              notes={notes}
              loading={notesLoading}
              activeNoteId={activeNoteId}
              onSelectNote={selectNote}
              onWarmEditor={warmEditor}
              onCreateNote={handleCreateNote}
              onDeleteNote={handleDeleteNote}
              onCollapse={() => ui.setSidebarOpen(false)}
              onHome={() => choose({ kind: "all" })}
              onOpenDailyDate={handleOpenDailyDate}
              onOpenDailyNotes={goDailyNotes}
              onOpenScratchNote={handleOpenScratchNote}
              onOpenSettings={openSettings}
              onOpenTrash={goTrash}
              onSignOut={handleSignOut}
              onTogglePin={(id) => {
                const note = notes.find((n) => n.id === id);
                if (note) pin(id, !note.pinned);
              }}
              onMoveNote={openMoveToFolder}
              onViewVersions={openVersionHistory}
              onDuplicateNote={handleDuplicateNote}
              userName={user?.name ?? null}
              userEmail={user?.email ?? null}
              open={ui.sidebarOpen && !ui.focusMode}
              saveStatus={ui.saveStatus}
              allTags={allTags}
              selectedTag={null}
              onSelectTag={(tag) => choose(tag ? { kind: "tag", value: tag } : { kind: "all" })}
              folderMetadata={folderMetadataByPath}
              onCustomizeFolder={setIconFolderPath}
              onDeleteFolder={handleDeleteFolder}
              dailyNoteFolder={dailyFolder(settings)}
              width={ui.sidebarWidth}
              defaultWidth={defaultSidebarWidth}
              minWidth={minSidebarWidth}
              maxWidth={maxSidebarWidth}
              onResize={ui.setSidebarWidth}
            />
          </div>
        </>
      )}
      {workspace && (
        <NoteList
          key={JSON.stringify(collection)}
          notes={notes}
          collection={collection}
          active={activeNoteId}
          select={selectNote}
          create={handleCreateNote}
          actions={noteActions}
          width={listWidth}
          resize={(v) => setListWidth(Math.min(380, Math.max(240, Math.round(v))))}
          loading={notesLoading}
          error={!!notesError}
        />
      )}
      <div
        className={`min-w-0 flex-1 flex-col ${workspace && !activeNoteId && !ui.focusMode ? "hidden lg:flex" : "flex"}`}
      >
        {activeNote && !ui.focusMode && (
          <NoteBar
            note={activeNote}
            back={() => {
              setGrid(false);
              goHome();
            }}
            actions={noteActions(activeNote)}
            dark={theme === "dark"}
            toggle={() => update({ theme: theme === "dark" ? "light" : "dark" })}
          />
        )}
        <main
          key={activeNoteId}
          className={`relative flex min-w-0 flex-1 justify-center overflow-y-auto bg-surface ${hasEditorStatusline ? "mb-[calc(3rem+env(safe-area-inset-bottom))]" : ""}`}
        >
          <div
            className={`transition-opacity duration-200 ${ui.focusMode ? "opacity-0 pointer-events-none" : "opacity-100"}`}
          >
            {!isStart && !workspace && !ui.sidebarOpen && (
              <button
                onClick={() => ui.setSidebarOpen(true)}
                title="Open sidebar"
                className="fixed top-3 left-3 z-10 flex size-9 items-center justify-center rounded-md bg-surface-secondary/80 text-text-muted shadow-sm ring-1 ring-border backdrop-blur-sm transition-colors hover:bg-surface-hover hover:text-text-secondary lg:size-8 lg:bg-transparent lg:shadow-none lg:ring-0"
              >
                <PanelLeftOpen size={16} />
              </button>
            )}
          </div>

          {!isStart && ui.focusMode && <FocusOverlay onExit={() => ui.setFocusMode(false)} />}

          {workspace && !activeNoteId && notes.length > 0 ? (
            <div className="m-auto flex flex-col items-center gap-4 text-text-secondary">
              <p>Select a note to start writing</p>
              <button
                className="rounded-lg bg-surface-secondary px-4 py-2 text-sm hover:bg-surface-hover"
                onClick={handleCreateNote}
              >
                New note
              </button>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>

      {ui.paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={ui.paletteOpen}
            onClose={() => ui.setPaletteOpen(false)}
            notes={notes}
            actions={paletteActions}
            onSelectNote={selectNote}
            onCreateWithTitle={handleCreateWithTitle}
          />
        </Suspense>
      )}

      {ui.folderModalOpen && (
        <Suspense fallback={null}>
          <MoveToFolderModal
            open={ui.folderModalOpen}
            onClose={() => {
              ui.setFolderModalOpen(false);
              setFolderModalNoteId(null);
            }}
            onSelect={handleMoveToFolder}
            currentFolder={
              notes.find((note) => note.id === (folderModalNoteId ?? activeNote?.id))?.folder ??
              null
            }
            allFolders={allFolders}
          />
        </Suspense>
      )}
      {iconFolderPath !== null && (
        <Suspense fallback={null}>
          <FolderIconPickerModal
            open={iconFolderPath !== null}
            folderPath={iconFolderPath}
            current={iconFolderPath ? folderMetadataByPath[iconFolderPath] : undefined}
            onClose={() => setIconFolderPath(null)}
            onSave={async (icon) => {
              if (!iconFolderPath) return;
              await setFolderIcon(iconFolderPath, icon);
              setIconFolderPath(null);
            }}
          />
        </Suspense>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleImportFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
